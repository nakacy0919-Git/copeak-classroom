import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fetchGradebookRows} from '../js/gradebook-rows.mjs';
function client({rpcResult, tables={}}={}){
 const calls=[];return {calls,sb:{rpc:async(name,args)=>{calls.push({name,args});return rpcResult;},from(table){
 const call={table,filters:{}};calls.push(call);const q={select(v){call.fields=v;return q},in(k,v){call.filters[k]=v;return q},order(){return q},range(lo,hi){call.range=[lo,hi];return Promise.resolve({data:(tables[table]||[]).slice(lo,hi+1)})}};return q;
 }}};
}
const row={assignment_id:'a',student_id:'s'};
test('one RPC preserves submissions, manual overrides and historic passes',async()=>{
 const result={submissions:[{...row,id:'r',accuracy:100}],manualScores:[{...row,score:92}],preservedPasses:[row]};
 const {sb,calls}=client({rpcResult:{data:{status:'ok',classId:'c',...result}}});
 assert.deepEqual(await fetchGradebookRows(sb,'c',['a'],['s'],{enabled:true}),result);
 assert.equal(calls.length,1);assert.equal(calls[0].name,'teacher_gradebook_rows_v1');
});
test('missing RPC and overflow use fully paginated, class-scoped legacy queries',async()=>{
 for(const rpcResult of [{error:{code:'PGRST202'}},{data:{status:'fallback'}}]){
  const submissions=Array.from({length:1001},(_,i)=>({...row,id:String(i)}));
  const manual_scores=Array.from({length:501},(_,i)=>({...row,score:i}));
  const assignment_preserved_passes=Array.from({length:501},()=>({...row}));
  const {sb,calls}=client({rpcResult,tables:{submissions,manual_scores,assignment_preserved_passes}});
  const x=await fetchGradebookRows(sb,'c',['a'],['s'],{enabled:true});
  assert.deepEqual(x,{submissions,manualScores:manual_scores,preservedPasses:assignment_preserved_passes});
  assert.equal(calls.filter(c=>c.table==='submissions').length,3);
  assert.equal(calls.filter(c=>c.table==='manual_scores').length,2);
  assert.ok(calls.filter(c=>c.table).every(c=>c.filters.student_id[0]==='s'));
 }
});
test('permission errors never trigger legacy bypass, and mismatched rows are rejected',async()=>{
 const a=client({rpcResult:{error:{code:'42501',message:'denied'}}});
 await assert.rejects(fetchGradebookRows(a.sb,'c',['a'],['s'],{enabled:true}),e=>e.code==='42501');
 assert.equal(a.calls.length,1);
 const b=client({rpcResult:{data:{status:'ok',classId:'c',submissions:[{...row,student_id:'other'}],manualScores:[],preservedPasses:[]}}});
 await assert.rejects(fetchGradebookRows(b.sb,'c',['a'],['s'],{enabled:true}),/scope mismatch/);
 const c=client();
 assert.deepEqual(await fetchGradebookRows(c.sb,'c',[],['s'],{enabled:true}),{submissions:[],manualScores:[],preservedPasses:[]});
 assert.equal(c.calls.length,0);
});
test('SQL is invoker-only and enforces approved class teacher, membership, cross-post scope and size bounds',()=>{
 const sql=readFileSync(new URL('../sql/performance/teacher_gradebook_rows_v1.sql',import.meta.url),'utf8');
 assert.match(sql,/security invoker/i);assert.doesNotMatch(sql,/security definer/i);
 assert.match(sql,/is_teacher_of_class\(p_class_id\)/);assert.match(sql,/m\.class_id=p_class_id/);
 assert.match(sql,/ac\.class_id=p_class_id/);assert.match(sql,/from public,anon/);
 assert.match(sql,/count\(\*\) from attempts\)>4000/);assert.match(sql,/octet_length\(result::text\)>2000000/);
});
