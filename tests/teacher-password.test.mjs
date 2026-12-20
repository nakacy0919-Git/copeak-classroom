import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePassword,verifiedTeacher,recoverTeacher,changeTeacherPassword} from '../js/password-logic.mjs';
import {readFileSync} from 'node:fs';
function mock({role='teacher',id='teacher1',loginId=id,session=true,loginError=null}={}) {
  const calls=[];
  const user={id,email:'teacher@example.test'};
  const client={auth:{
    getUser:async()=>({data:{user}}),
    setSession:async args=>{calls.push(['setSession',args]);return {data:{session:session?{}:null}};},
    verifyOtp:async args=>{calls.push(['verifyOtp',args]);return {data:{session:session?{}:null}};},
    signInWithPassword:async args=>{calls.push(['login',args]);return {data:{user:{id:loginId}},error:loginError};},
    updateUser:async args=>{calls.push(['update',args]);return {data:{user}};}
  },from:()=>({select:()=>({eq:()=>({single:async()=>({data:{role,teacher_status:'approved'}})})})})};
  return {client,calls,user};
}
test('password validation rejects mismatch, short passwords and reuse',()=>{
  assert.ok(validatePassword('short','short'));
  assert.ok(validatePassword('long-password','other-password'));
  assert.ok(validatePassword('long-password','long-password','long-password'));
  assert.equal(validatePassword('long-password','long-password'),'');
});
test('recovery verifies token session and teacher identity',async()=>{
  const {client,calls,user}=mock();
  assert.equal((await recoverTeacher(client,{type:'recovery',accessToken:'a',refreshToken:'r'})).user.id,user.id);
  assert.deepEqual(calls,[['setSession',{access_token:'a',refresh_token:'r'}]]);
});
test('recovery supports explicit recovery OTP token',async()=>{
  const {client,calls}=mock();
  await recoverTeacher(client,{type:'recovery',tokenHash:'hash'});
  assert.deepEqual(calls,[['verifyOtp',{type:'recovery',token_hash:'hash'}]]);
});
test('invalid sessions and non-teachers cannot reset',async()=>{
  await assert.rejects(recoverTeacher(mock({session:false}).client,{type:'recovery',accessToken:'a',refreshToken:'r'}));
  await assert.rejects(recoverTeacher(mock().client,{type:'signup',accessToken:'a',refreshToken:'r'}));
  await assert.rejects(verifiedTeacher(mock({role:'student'}).client));
});
test('change reauthenticates the current teacher before updating',async()=>{
  const {client,calls,user}=mock();
  await changeTeacherPassword(client,{user},'previous','new-password');
  assert.deepEqual(calls,[['login',{email:user.email,password:'previous'}],['update',{password:'new-password'}]]);
});
test('wrong password or different identity never changes password',async()=>{
  for(const options of [{loginError:new Error('invalid')},{loginId:'other'},{role:'student'}]){
    const {client,calls,user}=mock(options);
    await assert.rejects(changeTeacherPassword(client,{user},'previous','new-password'));
    assert.equal(calls.some(c=>c[0]==='update'),false);
  }
});
test('UI wiring isolates recovery sessions and exposes teacher-only entry points',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
  assert.match(read('index.html'),/teacherForgotPassword/);
  assert.match(read('index.html'),/location.replace\(target.href\)/);
  assert.match(read('teacher.html'),/teacher-password.html\?mode=change/);
  assert.match(read('teacher-pending.html'),/teacher-password.html\?mode=change/);
  assert.match(read('js/teacher-password.mjs'),/persistSession:false,autoRefreshToken:false,detectSessionInUrl:false/);
  assert.match(read('js/teacher-password.mjs'),/resetPasswordForEmail/);
  assert.match(read('teacher-password.html'),/history.replaceState/);
});
