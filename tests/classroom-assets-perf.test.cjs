const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const {groups,buildGroup} = require('../scripts/build-classroom-assets.cjs');
const root = path.resolve(__dirname,'..');
function fixture(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'classroom-assets-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  for(const file of new Set(groups.flatMap(g=>[g.page,...g.sources]))) {
    const dst=path.join(dir,file);
    fs.mkdirSync(path.dirname(dst),{recursive:true});
    fs.copyFileSync(path.join(root,file),dst);
  }
  return dir;
}
test('bundles preserve exact stylesheet content and order, without changing other HTML',t=>{
  const dir=fixture(t);
  for(const group of groups){
    const original=fs.readFileSync(path.join(dir,group.page),'utf8');
    const result=buildGroup(group,dir);
    const expected=group.sources.map(source=>'/* '+source+' */\n'+fs.readFileSync(path.join(root,source),'utf8')+'\n').join('\n');
    assert.equal(result.css,expected);
    assert.equal(fs.readFileSync(path.join(dir,'assets/classroom-bundles',result.filename),'utf8'),expected);
    const hash=crypto.createHash('sha256').update(expected).digest('hex').slice(0,20);
    assert.equal(result.filename,group.name+'.'+hash+'.css');
    let restored=fs.readFileSync(path.join(dir,group.page),'utf8');
    let expectedHTML=original.replace(result.links[0],'<link rel="stylesheet" href="assets/classroom-bundles/'+result.filename+'">');
    for(const link of result.links.slice(1))expectedHTML=expectedHTML.replace(link,'');
    assert.equal(restored,expectedHTML);
  }
});
test('content change produces a distinct immutable bundle name',t=>{
  const dir=fixture(t),g=groups[0];
  const initial=buildGroup(g,dir).filename;
  fs.copyFileSync(path.join(root,g.page),path.join(dir,g.page));
  fs.appendFileSync(path.join(dir,g.sources[0]),'\n/* revision */\n');
  assert.notEqual(buildGroup(g,dir).filename,initial);
});
test('rejects relative CSS resources and nonadjacent stylesheet links',t=>{
  const dir=fixture(t),g=groups[0];
  const file=path.join(dir,g.sources[0]);
  fs.appendFileSync(file,'\n.x { background: url(./test.png); }\n');
  assert.throws(()=>buildGroup(g,dir),/requires review/);
  fs.copyFileSync(path.join(root,g.sources[0]),file);
  const htmlPath=path.join(dir,g.page);
  let html=fs.readFileSync(htmlPath,'utf8');
  html=html.replace('<link rel="stylesheet" href="student-input.css','<style>.x{color:red}</style>\n<link rel="stylesheet" href="student-input.css');
  fs.writeFileSync(htmlPath,html);
  assert.throws(()=>buildGroup(g,dir),/Nonadjacent/);
});
test('cache rules never target authenticated APIs and only bundle paths are immutable',()=>{
  const config=require('../vercel.json');
  for(const rule of config.headers){
    const cache=rule.headers.find(h=>h.key.toLowerCase()==='cache-control');
    if(!cache)continue;
    assert.ok(!rule.source.startsWith('/api'));
    assert.notEqual(rule.source,'/(.*)');
    if(cache.value.includes('immutable')) assert.ok(rule.source.startsWith('/assets/classroom-bundles/'));
  }
});

const modules=require('../scripts/build-classroom-modules.cjs');
test('student module entry rewrite preserves all script positions and classic scripts',()=>{
  const original=fs.readFileSync(path.join(root,'student.html'),'utf8');
  const mapping=Object.fromEntries(modules.entries.map((e,i)=>[e,'assets/classroom-bundles/student-entry-test-'+i+'.js']));
  const updated=modules.rewriteEntries(original,mapping);
  for(const [entry,bundle] of Object.entries(mapping)) {
    assert.ok(updated.includes('src="'+bundle+'"'));
    assert.ok(!updated.includes('src="'+entry));
  }
  const restore=updated.replace(/src="assets\/classroom-bundles\/student-entry-test-(\d+)\.js"/g,(_,i)=>{
    const src=modules.entries[Number(i)];
    return original.match(new RegExp('src="'+src.replace('.','\\.')+'(?:\\?[^"]*)?"'))[0];
  });
  assert.equal(restore,original);
});
test('module graph rejects multiple copies of auth and non-HTTPS external modules',()=>{
  const outputs=Object.fromEntries(modules.entries.map((entry,i)=>['assets/classroom-bundles/student-entry-test-'+i+'.js',{entryPoint:entry,inputs:{[entry]:{}},imports:[]}]));
  const chunk='assets/classroom-bundles/student-chunk-TEST.js';
  outputs[chunk]={inputs:{'js/supabase.js':{}},imports:[{external:true,path:'https://cdn.example/sdk.js'}]};
  const inputs=Object.fromEntries([...modules.entries,'js/supabase.js','js/dependency.js'].map(x=>[x,{}]));
  assert.equal(modules.verifyGraph({inputs,outputs}).outputs,4);
  const first=Object.keys(outputs)[0];
  outputs[first].inputs['js/supabase.js']={};
  assert.throws(()=>modules.verifyGraph({inputs,outputs}),/exactly one/);
  delete outputs[first].inputs['js/supabase.js'];
  outputs[chunk].imports.push({external:true,path:'./missing.js'});
  assert.throws(()=>modules.verifyGraph({inputs,outputs}),/Unexpected external/);
});

test('snapshot is opt-in and preserves the legacy fallback',async()=>{
  const {fetchClassroomSnapshot}=await import('../js/classroom-snapshot.mjs');
  let calls=0;
  const client={rpc:async name=>{calls++;assert.equal(name,'get_my_classroom_snapshot_v1');return {data:{status:'fallback'}};}};
  assert.equal(await fetchClassroomSnapshot(client,'u',false),null);
  assert.equal(calls,0);
  assert.equal(await fetchClassroomSnapshot(client,'u',true),null);
  assert.equal(calls,1);
  assert.equal(await fetchClassroomSnapshot({rpc:async()=>({error:{code:'PGRST202'}})},'u',true),null);
  await assert.rejects(fetchClassroomSnapshot({rpc:async()=>({error:{code:'42501',message:'denied'}})},'u',true),e=>e.code==='42501'&&e.message==='denied');
});
test('snapshot preserves full attempt history, score overrides and frozen passes; rejects cross-user rows',async()=>{
  const {fetchClassroomSnapshot}=await import('../js/classroom-snapshot.mjs');
  const data={status:'ok',class:{id:'c'},assignments:[{id:'a'}],submissions:[{student_id:'u',accuracy:100},{student_id:'u',accuracy:60}],manualScores:[{student_id:'u',score:95}],preservedPasses:[{student_id:'u',assignment_id:'a'}]};
  const client={rpc:async()=>({data})};
  assert.deepEqual(await fetchClassroomSnapshot(client,'u',true),data);
  await assert.rejects(fetchClassroomSnapshot(client,'different',true),/identity mismatch/);
  await assert.rejects(fetchClassroomSnapshot({rpc:async()=>({data:{status:'ok'}})},'u',true),/Invalid/);
});
test('staged snapshot SQL keeps invoker RLS, own-user filters and history overflow fallback',()=>{
  const sql=fs.readFileSync(path.join(root,'sql/performance/get_my_classroom_snapshot_v1.sql'),'utf8');
  assert.match(sql,/security invoker/i);
  assert.doesNotMatch(sql,/security definer/i);
  assert.match(sql,/revoke all on function .* from public, anon/i);
  assert.match(sql,/grant execute on function .* to authenticated/i);
  assert.match(sql,/s\.student_id = \(select auth\.uid\(\)\)/);
  assert.match(sql,/order by s\.submitted_at, s\.id limit 1001/);
  assert.match(sql,/\(select count\(\*\) from attempts\)>1000/);
  assert.match(sql,/from memberships\) <> 1/);
});

test('clean URLs and html URLs use the same isolated student/teacher role',async()=>{
  const {classroomPageRole}=await import('../js/student-session.mjs');
  for(const url of ['/student','/student.html','/student/'])assert.equal(classroomPageRole(url),'student');
  for(const url of ['/teacher','/teacher.html','/teacher/'])assert.equal(classroomPageRole(url),'teacher');
  for(const url of ['/','/index.html','/notstudent','/teacher-pending.html'])assert.equal(classroomPageRole(url),null);
});
test('saved login uses one server user check and one joined RLS query, never an anonymous signup',async()=>{
  const {validateSavedStudent}=await import('../js/student-session.mjs');
  let calls=[];
  const client={
    auth:{getSession:async()=>({data:{session:{}}}),getUser:async()=>{calls.push('user');return {data:{user:{id:'u'}}};}},
    from:table=>{calls.push(table);return {select:fields=>{assert.match(fields,/profiles!class_members_student_id_fkey/);return {eq:(k,v)=>{assert.equal(k,'student_id');assert.equal(v,'u');return {limit:async()=>({data:[{student_id:'u',class_id:'c',profiles:{role:'student',display_name:'Student'}}]})};}};}};}
  };
  assert.equal((await validateSavedStudent(client)).status,'valid');
  assert.deepEqual(calls,['user','class_members']);
  assert.equal((await validateSavedStudent(client)).status,'valid');
  assert.deepEqual(calls,['user','class_members','user','class_members']);
});
test('saved login rejects mismatched memberships, missing sessions and transient errors safely',async()=>{
  const {validateSavedStudent}=await import('../js/student-session.mjs');
  const base={auth:{getSession:async()=>({data:{session:{}}}),getUser:async()=>({data:{user:{id:'u'}}})}};
  const make=rows=>({...base,from:()=>({select:()=>({eq:()=>({limit:async()=>({data:rows})})})})});
  assert.equal((await validateSavedStudent(make([]))).status,'invalid');
  assert.equal((await validateSavedStudent(make([{student_id:'other',profiles:{role:'student'}}]))).status,'invalid');
  assert.equal((await validateSavedStudent(make([{student_id:'u',profiles:{role:'teacher'}}]))).status,'invalid');
  assert.equal((await validateSavedStudent({auth:{...base.auth,getSession:async()=>({data:{session:null}})}})).status,'missing');
  assert.equal((await validateSavedStudent({auth:{...base.auth,getUser:async()=>({error:{status:503}})}})).status,'unavailable');
  assert.equal((await validateSavedStudent({auth:{...base.auth,getUser:async()=>({error:{status:401}})}})).status,'invalid');
});


test('teacher module rewrite preserves script positions and classic scripts',()=>{
  const original=fs.readFileSync(path.join(root,'teacher.html'),'utf8');
  const mapping=Object.fromEntries(modules.teacherEntries.map((e,i)=>[e,'assets/classroom-bundles/teacher-entry-test-'+i+'.js']));
  const updated=modules.rewriteEntries(original,mapping,modules.teacherEntries);
  const restore=updated.replace(/src="assets\/classroom-bundles\/teacher-entry-test-(\d+)\.js"/g,(_,i)=>{
    const src=modules.teacherEntries[Number(i)];
    return original.match(new RegExp('src="'+src.replace('.','\\.')+'(?:\\?[^"]*)?"'))[0];
  });
  assert.equal(restore,original);
  assert.equal(modules.teacherEntries.length,9);
  assert.ok(!original.includes('src="https://cdn.jsdelivr.net/npm/tesseract.js'));
});
test('teacher OCR is single-flight, lazy and retryable',async()=>{
  const {createTeacherOcrLoader}=await import('../js/teacher-lazy-ocr.mjs');
  const win={}, scripts=[];
  const doc={createElement:()=>({remove(){this.removed=true;}}),head:{appendChild:s=>scripts.push(s)}};
  const load=createTeacherOcrLoader({win,doc});
  assert.equal(scripts.length,0);
  const first=load(), second=load();
  assert.equal(first,second);assert.equal(scripts.length,1);
  scripts[0].onerror();await assert.rejects(first,/OCR/);assert.equal(scripts[0].removed,true);
  const third=load();assert.equal(scripts.length,2);
  win.Tesseract={createWorker(){}};scripts[1].onload();
  assert.equal(await third,win.Tesseract);assert.equal(await load(),win.Tesseract);
  assert.equal(scripts.length,2);
});
