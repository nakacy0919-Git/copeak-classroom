import test from 'node:test';
import assert from 'node:assert/strict';
import {assessTraffic} from '../scripts/traffic-review.mjs';
import {createVocabularyRefreshGate} from '../js/vocadash-student-refresh.mjs';
test('classroom peak is a review signal, never a block or assertion of abuse',()=>{
 const x=assessTraffic({windowMinutes:5,baseline:[100,120,130],current:{requests:5700,successfulJoins:40,authenticatedUsers:100}});
 assert.equal(x.level,'review');assert.ok(x.signs.includes('legitimate-classroom-activity-present'));assert.equal(x.automaticBlocking,false);
});
test('unknown evidence and incomplete baseline remain unknown; budgets warn independently',()=>{
 const x=assessTraffic({windowMinutes:5,current:{requests:100},monthlyLimits:{edgeRequests:1000},monthToDate:{edgeRequests:850}});
 assert.equal(x.baselineMedian,null);assert.equal(x.budget[0].level,'warning');assert.equal(x.level,'review');
 assert.equal(assessTraffic({windowMinutes:5,current:{requests:100}}).level,'insufficient-data');
 assert.throws(()=>assessTraffic({windowMinutes:5,current:{requests:1,rejectedRequests:2}}));
});
test('passive and manual read retries respect failure cooldown, then recover',async()=>{
 let time=0,n=0,ok=false,job=null,online=true,reason;
 const gate=createVocabularyRefreshGate({run:async()=>{n++;return ok},now:()=>time,random:()=>0,online:()=>online,onDeferred:r=>{reason=r},later:(fn,ms)=>{job={fn,ms};return 1},cancel:()=>{job=null}});
 await gate.request();assert.equal(n,1);assert.equal(job.ms,30000);
 time=1000;for(let i=0;i<40;i++)await gate.request(true);assert.equal(n,1);assert.equal(reason,'backoff');
 time=30000;job.fn();await gate.request();assert.equal(n,2);assert.equal(job.ms,60000);
 online=false;gate.disconnect();assert.equal(job,null);await gate.request(true);assert.equal(n,2);assert.equal(reason,'offline');
 online=true;time=90000;ok=true;gate.reconnect();await gate.request();assert.equal(n,3);
 await gate.request(true);assert.equal(n,4);
});
