import test from 'node:test';
import assert from 'node:assert/strict';
import {createStudentDeltaCache} from '../js/picspeak-student-delta.mjs';
const a='00000000-0000-4000-8000-000000000001', b='00000000-0000-4000-8000-000000000002', r='00000000-0000-4000-8000-000000000003';
const entry=(type,id,fields={},hash='1'.repeat(32))=>({key:type+':'+id,hash,row:{id,...fields}});
test('initial snapshot and empty response preserve all history and order',()=>{
  const cache=createStudentDeltaCache();
  const data=cache.apply({changed:[entry('a',b,{due_at:'2027-01-02T00:00:00Z'}),entry('a',a,{due_at:'2027-01-01T00:00:00Z'}),entry('r',r,{assignment_id:a,score_percent:95})],removed:[]});
  assert.deepEqual(data.assignments.map(x=>x.id),[a,b]);
  const unchanged=cache.apply({changed:[],removed:[]});
  assert.equal(unchanged.changed,false);
  assert.deepEqual(unchanged.attempts,data.attempts);
  assert.equal(cache.size(),3);
});
test('changed assignment replaces the row; removed assignment disappears',()=>{
  const cache=createStudentDeltaCache();
  cache.apply({changed:[entry('a',a,{title:'old'}),entry('a',b)],removed:[]});
  const data=cache.apply({changed:[entry('a',a,{title:'new'},'2'.repeat(32))],removed:['a:'+b]});
  assert.deepEqual(data.assignments.map(x=>x.title),['new']);
  assert.deepEqual(cache.manifest(),{['a:'+a]:'2'.repeat(32)});
});
test('account change clears all previously authorized rows',()=>{
  const cache=createStudentDeltaCache();
  cache.apply({changed:[entry('r',r)],removed:[]});
  cache.clear();
  assert.deepEqual(cache.manifest(),{});
  assert.deepEqual(cache.apply({changed:[],removed:[]}).attempts,[]);
});
test('malformed delta cannot partially alter cache',()=>{
  const cache=createStudentDeltaCache();
  cache.apply({changed:[entry('a',a)],removed:[]});
  assert.throws(()=>cache.apply({changed:[{key:'r:bad',hash:'invalid',row:{}}],removed:['a:'+a]}));
  assert.equal(cache.size(),1);
});

test('reading delta keeps manual score and preserved pass independently of attempts',()=>{
  const cache=createStudentDeltaCache({reading:true});
  const data=cache.apply({changed:[entry('a',a,{week_no:2}),
    entry('r',r,{assignment_id:a,submitted_at:'2026-12-15T00:00:00Z',accuracy:90}),
    {key:'m:'+a,hash:'3'.repeat(32),row:{assignment_id:a,score:99}},
    {key:'p:'+a,hash:'4'.repeat(32),row:{assignment_id:a}}],removed:[]});
  assert.equal(data.manualScores[0].score,99);
  assert.equal(data.preservedPasses.length,1);
  assert.equal(data.submissions[0].accuracy,90);
  const changed=cache.apply({changed:[],removed:['m:'+a]});
  assert.equal(changed.manualScores.length,0);
  assert.equal(changed.preservedPasses.length,1);
  assert.equal(changed.submissions.length,1);
});
test('reading delta sorts submissions chronologically regardless of response order',()=>{
  const cache=createStudentDeltaCache({reading:true});
  const data=cache.apply({changed:[entry('r',b,{submitted_at:'2026-12-15T00:00:00Z'}),
    entry('r',a,{submitted_at:'2026-12-14T00:00:00Z'})],removed:[]});
  assert.deepEqual(data.submissions.map(x=>x.id),[a,b]);
});
