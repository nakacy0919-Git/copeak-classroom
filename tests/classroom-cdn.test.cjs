const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {packageAssets,validatedOrigin,rewriteHtml,verifyRemote}=require('../scripts/classroom-cdn.cjs');
const prefix='assets/classroom-bundles/';
const origin='https://1234abcd.classroom-assets.pages.dev';
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cdn-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 fs.mkdirSync(path.join(dir,prefix),{recursive:true});
 const js='student-entry-student-ABCDEFGH.js',chunk='student-chunk-IJKLMNOP.js',css='teacher-head.0123456789abcdef0123.css';
 fs.writeFileSync(path.join(dir,prefix,js),'import "./'+chunk+'";');
 fs.writeFileSync(path.join(dir,prefix,chunk),'export const a=1;');
 fs.writeFileSync(path.join(dir,prefix,css),'body{color:black}');
 fs.writeFileSync(path.join(dir,'student.html'),'<script src="'+prefix+js+'"></script><script src="js/config.js"></script>');
 fs.writeFileSync(path.join(dir,'teacher.html'),'<link href="'+prefix+css+'">');
 fs.mkdirSync(path.join(dir,'api'));fs.writeFileSync(path.join(dir,'api','private.js'),'never export');
 fs.writeFileSync(path.join(dir,'.env'),'never export');
 return dir;
}
test('Pages publishes exclusively hashed bundles and public metadata, never APIs or credentials',t=>{
 const dir=fixture(t),out=path.join(dir,'dist-pages'),files=packageAssets(dir,out);
 assert.equal(files.length,3);
 assert.deepEqual(fs.readdirSync(out).sort(),['404.html','_headers','assets','index.html','manifest.json']);
 assert.equal(fs.existsSync(path.join(out,'api')),false);
 assert.equal(fs.existsSync(path.join(out,'.env')),false);
 assert.equal(fs.existsSync(path.join(out,'student.html')),false);
 const m=JSON.parse(fs.readFileSync(path.join(out,'manifest.json')));
 assert.equal(m.assets.length,3);assert.ok(m.assets.every(a=>/^[0-9a-f]{64}$/.test(a.sha256)));
 assert.match(fs.readFileSync(path.join(out,'_headers'),'utf8'),/Access-Control-Allow-Origin: \*/);
});
test('rejects unexpected or missing bundles before export',t=>{
 const dir=fixture(t);
 fs.writeFileSync(path.join(dir,prefix,'private.txt'),'no');
 assert.throws(()=>packageAssets(dir,path.join(dir,'out')),/Unexpected CDN asset/);
 fs.unlinkSync(path.join(dir,prefix,'private.txt'));
 fs.unlinkSync(path.join(dir,prefix,'student-chunk-IJKLMNOP.js'));
 assert.throws(()=>packageAssets(dir,path.join(dir,'out')),/Missing shared chunk/);
});
test('immutable Pages origin only; preserves document and API origin and script positions',t=>{
 const dir=fixture(t),files=packageAssets(dir,path.join(dir,'out'));
 assert.equal(validatedOrigin(origin),origin);
 for(const bad of ['http://1234abcd.classroom-assets.pages.dev','https://classroom-assets.pages.dev','https://1234abcd.classroom-assets.pages.dev.evil.com','https://1234abcd.classroom-assets.pages.dev/path','https://user:pass@1234abcd.classroom-assets.pages.dev'])assert.throws(()=>validatedOrigin(bad));
 const html=fs.readFileSync(path.join(dir,'student.html'),'utf8');
 const rewritten=rewriteHtml(html,origin,files);
 assert.equal(rewritten,html.replace('src="'+prefix,'src="'+origin+'/'+prefix));
 assert.match(rewritten,/src="js\/config.js"/);
});
test('all remote files must have correct MIME, cache, CORS and digest before offloading',async t=>{
 const dir=fixture(t),files=packageAssets(dir,path.join(dir,'out'));
 function mock(bad){
  return async url=>{
   const f=files.find(f=>url.endsWith('/'+f.name));
   return new Response(bad==='bytes'?'bad':f.bytes,{status:bad==='missing'?404:200,headers:{'content-type':bad==='mime'?'text/html':f.name.endsWith('.css')?'text/css':'application/javascript','cache-control':'public, max-age=31536000, immutable','access-control-allow-origin':bad==='cors'?'https://wrong.example':'*'}});
  };
 }
 await verifyRemote(origin,files,mock());
 for(const bad of ['bytes','missing','mime','cors'])await assert.rejects(verifyRemote(origin,files,mock(bad)));
});
