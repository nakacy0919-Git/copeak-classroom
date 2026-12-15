import test from 'node:test';
import assert from 'node:assert/strict';
import {getSessionBoundVerifiedUser,createExclusiveLoginAction,prepareFreshStudentLogin} from '../js/auth-efficiency.mjs';
import {readFileSync} from 'node:fs';

function authMock(){
 let event,requests=[],calls=0;
 const client={auth:{onAuthStateChange(cb){event=cb;},getUser(){calls++;return new Promise(resolve=>requests.push(resolve));}}};
 return {client,requests,emit:(name,id)=>event(name,id?{user:{id}}:null),calls:()=>calls};
}
test('concurrent checks share only the in-flight verified identity, never the resolved user',async()=>{
 const a=authMock();const x=getSessionBoundVerifiedUser(a.client),y=getSessionBoundVerifiedUser(a.client);
 assert.equal(x,y);await Promise.resolve();assert.equal(a.calls(),1);
 a.emit('INITIAL_SESSION','u');a.requests[0]({data:{user:{id:'u'}}});assert.equal((await x).data.user.id,'u');
 const z=getSessionBoundVerifiedUser(a.client);await Promise.resolve();assert.equal(a.calls(),2);a.requests[1]({data:{user:{id:'u'}}});await z;
});
test('account changes invalidate old in-flight verification; independent clients are isolated',async()=>{
 const a=authMock(),b=authMock();
 const x=getSessionBoundVerifiedUser(a.client);await Promise.resolve();a.emit('INITIAL_SESSION','old');
 a.emit('SIGNED_OUT',null);a.emit('SIGNED_IN','new');
 const y=getSessionBoundVerifiedUser(a.client),z=getSessionBoundVerifiedUser(b.client);await Promise.resolve();
 a.requests[0]({data:{user:{id:'old'}}});assert.equal((await x).data.user,null);
 a.requests[1]({data:{user:{id:'new'}}});b.requests[0]({data:{user:{id:'teacher'}}});
 assert.equal((await y).data.user.id,'new');assert.equal((await z).data.user.id,'teacher');
});
test('login, remembered continuation and account switching cannot overlap',async()=>{
 let unblock,calls=0;const lock=createExclusiveLoginAction();
 const first=lock(async()=>{calls++;await new Promise(r=>unblock=r)});
 const second=lock(async()=>{calls++});
 const running=first();await second();await first();assert.equal(calls,1);unblock();await running;await second();assert.equal(calls,2);
});
test('empty session avoids logout, existing session logs out before changing storage',async()=>{
 for(const session of [null,{user:{id:'u'}}]){
  const calls=[];const sb={auth:{getSession:async()=>{calls.push('get');return {data:{session}}},signOut:async()=>{calls.push('logout');return {error:null}}}};
  await prepareFreshStudentLogin(sb,{clearStorage:()=>calls.push('clear'),setRemember:v=>calls.push(v),remember:false});
  assert.deepEqual(calls,session?['get','logout','clear',false]:['get','clear',false]);
 }
});
test('auth failures do not change preferences or allow new login',async()=>{
 const sb={auth:{getSession:async()=>({data:{session:{}}}),signOut:async()=>({error:new Error('network failure')})}};
 await assert.rejects(prepareFreshStudentLogin(sb,{clearStorage:()=>assert.fail('must not clear'),setRemember:()=>assert.fail('must not change'),remember:true}),/network failure/);
});
test('integration preserves fresh anonymous login, PIN verification, and independent teacher session',()=>{
 const s=readFileSync(new URL('../js/auth.js',import.meta.url),'utf8');
 assert.match(s,/signInAnonymously/);assert.match(s,/'join_class_with_roster'/);assert.match(s,/p_pin:\s+pin/);
 assert.equal((s.match(/studentLoginAction\(async/g)||[]).length,3);
 assert.match(s,/await prepareFreshStudentLogin/);
});
