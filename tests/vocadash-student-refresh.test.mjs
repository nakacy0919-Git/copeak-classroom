import test from 'node:test';
import assert from 'node:assert/strict';
import {readStudentVocabulary,createVocabularyRefreshGate} from '../js/vocadash-student-refresh.mjs';
import {readFileSync} from 'node:fs';
function mock(responses){
 const calls=[];return {calls,sb:{from(table){const call={table};calls.push(call);const q={select(v){call.select=v;return q;},eq(k,v){call.eq=[k,v];return q;},order(k,v){call.order=[k,v];return q;},limit(v){call.limit=v;return q;},in(k,v){call.in=[k,v];return q;},then(resolve,reject){return Promise.resolve(responses.shift()).then(resolve,reject);}};return q;}}};
}
test('joined read keeps empty-progress assignments and own progress in one request',async()=>{
 const {sb,calls}=mock([{data:[{id:'a',progress:[]},{id:'b',progress:[{assignment_id:'b',student_id:'u',completed_rounds:2}]}]}]);
 const result=await readStudentVocabulary(sb,'u','id');
 assert.deepEqual(result,{assignments:[{id:'a'},{id:'b'}],rows:[{assignment_id:'b',completed_rounds:2}]});
 assert.equal(calls.length,1);assert.deepEqual(calls[0].eq,['progress.student_id','u']);assert.equal(calls[0].limit,200);
});
test('schema fallback preserves old behavior but permission errors and cross-user progress fail closed',async()=>{
 const a=mock([{error:{code:'PGRST200'}},{data:[{id:'a'}]},{data:[{assignment_id:'a'}]}]);
 assert.deepEqual(await readStudentVocabulary(a.sb,'u','id'),{assignments:[{id:'a'}],rows:[{assignment_id:'a'}]});
 assert.equal(a.calls.length,3);assert.deepEqual(a.calls[2].eq,['student_id','u']);
 const b=mock([{error:{code:'42501',message:'denied'}}]);
 await assert.rejects(readStudentVocabulary(b.sb,'u','id'),/denied/);assert.equal(b.calls.length,1);
 const c=mock([{data:[{id:'a',progress:[{assignment_id:'a',student_id:'other'}]}]}]);
 await assert.rejects(readStudentVocabulary(c.sb,'u','id'),/identity mismatch/);
});
test('focus storms coalesce with a trailing refresh, manual refresh bypasses cooldown',async()=>{
 let time=0,n=0,job=null,visible=true;
 const g=createVocabularyRefreshGate({run:async()=>{n++},now:()=>time,visible:()=>visible,later:(fn,ms)=>{job={fn,ms};return 1},cancel:()=>{job=null}});
 await g.request();assert.equal(n,1);
 time=5000;for(let i=0;i<40;i++)await g.request();assert.equal(n,1);assert.equal(job.ms,25000);
 time=30000;job.fn();await g.request();assert.equal(n,2);
 await g.request(true);assert.equal(n,3);
 visible=false;time=60000;await g.request();assert.equal(n,3);
});
test('save or account switch invalidates in-flight data; forced requests are queued',async()=>{
 let resolves=[],guards=[],runs=0;
 const g=createVocabularyRefreshGate({run:current=>{runs++;guards.push(current);return new Promise(r=>resolves.push(r))}});
 const first=g.request();await Promise.resolve();assert.equal(guards[0](),true);
 g.invalidate();assert.equal(guards[0](),false);
 void g.request(true);resolves[0]();await first;await Promise.resolve();assert.equal(runs,2);assert.equal(guards[1](),true);resolves[1]();
});
test('integration preserves save RPC, immediate row rendering, teacher refresh and auth isolation',()=>{
 const s=readFileSync(new URL('../js/vocadash-assignments.js',import.meta.url),'utf8');
 assert.match(s,/rpc\('vocadash_save_progress_accuracy'/);assert.match(s,/rpc\('vocadash_save_progress'/);
 assert.match(s,/studentGate\?\.invalidate\(\);status\.textContent='VocaDashの進捗を保存しました。';renderStudentRow/);
 assert.match(s,/if\(!isCurrent\(\)\|\|/);assert.match(s,/studentGate\.invalidate\(\);content\.replaceChildren\(\);user=null/);
 assert.match(s,/try\{await teacher\(\);\}/);
});
