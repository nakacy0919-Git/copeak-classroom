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
