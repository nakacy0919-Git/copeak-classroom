import test from 'node:test';
import assert from 'node:assert/strict';
import {createVocabularyRefreshGate} from '../js/vocadash-student-refresh.mjs';
import traffic from '../scripts/traffic-review.cjs';
test('failed read backs off and repeated manual clicks cannot amplify outage',async()=>{
 let now=0,calls=0,timer=null,ok=false,online=true;
 const gate=createVocabularyRefreshGate({run:async()=>{calls++;return ok;},now:()=>now,random:()=>0,online:()=>online,later:(fn,ms)=>{timer={fn,ms};return 1;},cancel:()=>{timer=null;}});
 await gate.request(true);assert.equal(calls,1);assert.equal(timer.ms,10000);
 for(let i=0;i<100;i++)await gate.request(true);
 assert.equal(calls,1);assert.equal(timer.ms,10000);
 now=10000;await gate.request(true);assert.equal(calls,2);assert.equal(timer.ms,20000);
 now=30000;ok=true;await gate.request(true);assert.equal(calls,3);
 await gate.request(true);assert.equal(calls,4);
 online=false;await gate.request(true);assert.equal(calls,4);
 online=true;gate.reconnect();assert.equal(timer.ms,1000);
 now+=1000;timer.fn();await Promise.resolve();assert.equal(calls,4); // normal refresh interval still applies
 gate.disconnect();assert.equal(timer,null);
});
test('account change invalidates failure cooldown without retaining old result',async()=>{
 let calls=0,now=0;const gate=createVocabularyRefreshGate({run:async()=>{calls++;return false;},now:()=>now,random:()=>0,later:()=>1,cancel:()=>{}});
 await gate.request(true);await gate.request(true);assert.equal(calls,1);
 gate.invalidate();await gate.request(true);assert.equal(calls,2);
});
test('traffic review flags volume spikes, not shared networks or tiny ratios',()=>{
 const {assessTraffic}=traffic;
 const x=assessTraffic({minutes:5,current:{edgeRequests:5700,functionInvocations:3},baseline:{edgeRequests:800,functionInvocations:0}});
 assert.equal(x.severity,'urgent');assert.equal(x.findings[1].severity,'normal');assert.match(x.action,/never block/);
 assert.equal(assessTraffic({minutes:5,current:{edgeRequests:1000},baseline:{edgeRequests:0}}).severity,'review');
 assert.throws(()=>assessTraffic({minutes:5,baselineMinutes:60,current:{},baseline:{}}),/equal-duration/);
 assert.throws(()=>assessTraffic({minutes:5,current:{edgeRequests:-1},baseline:{edgeRequests:0}}),/Invalid/);
});
