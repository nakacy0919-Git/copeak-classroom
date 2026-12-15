import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const {createSyncLaunchManager}=await import('data:text/javascript;base64,'+Buffer.from(readFileSync(new URL('../js/direct-sync-launch.js',import.meta.url))).toString('base64'));
test('duplicate verified result notifications trigger exactly one refresh',async()=>{
  let calls=0;
  const popup={closed:false,postMessage(){}};
  const m=createSyncLaunchManager({client:{rpc:async()=>({data:{assignmentId:'assignment',studentId:'student'}})},studentId:'student',copeakOrigin:'https://example.com',onSynced:async()=>{calls++;await new Promise(r=>setTimeout(r,5));}});
  await m.register(popup,'assignment','nonce');
  const event={origin:'https://example.com',source:popup,data:{type:'copeak-classroom-direct-synced',nonce:'nonce',assignmentId:'assignment',resultId:'a12be454-630b-4000-8000-000000000001'}};
  await Promise.all([m.receive(event),m.receive(event)]);
  await m.receive(event);assert.equal(calls,1);
  assert.equal(await m.receive({...event,origin:'https://other.example'}),false);
});
test('failed refresh can be retried',async()=>{
  let calls=0;const popup={closed:false,postMessage(){}};
  const m=createSyncLaunchManager({client:{rpc:async()=>({data:{assignmentId:'assignment',studentId:'student'}})},studentId:'student',copeakOrigin:'https://example.com',onSynced:async()=>{if(++calls===1)throw Error('offline');}});
  await m.register(popup,'assignment','nonce');
  const event={origin:'https://example.com',source:popup,data:{type:'copeak-classroom-direct-synced',nonce:'nonce',assignmentId:'assignment',resultId:'a12be454-630b-4000-8000-000000000001'}};
  await assert.rejects(m.receive(event));await m.receive(event);assert.equal(calls,2);
});