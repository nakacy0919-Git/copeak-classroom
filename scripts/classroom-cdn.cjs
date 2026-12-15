// Static-only CDN mirror. Never publish the repository, API handlers, or user data.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const prefix='assets/classroom-bundles/';
const allowed=/^(?:(?:student-extras|teacher-head|teacher-tail)\.[0-9a-f]{20}\.css|(?:student|teacher)-(?:entry-[a-z-]+|chunk)-[A-Z0-9]{8}\.js)$/;
const headers='/assets/classroom-bundles/*\n  Access-Control-Allow-Origin: *\n  Cross-Origin-Resource-Policy: cross-origin\n  Cache-Control: public, max-age=31536000, immutable\n  X-Content-Type-Options: nosniff\n/manifest.json\n  Cache-Control: no-store\n  Access-Control-Allow-Origin: *\n';
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
function collect(base=root){
 const dir=path.join(base,prefix),files=[];
 for(const name of fs.readdirSync(dir).sort()){
  if(!allowed.test(name))throw Error('Unexpected CDN asset: '+name);
  const file=path.join(dir,name);
  if(!fs.lstatSync(file).isFile()||fs.lstatSync(file).isSymbolicLink())throw Error('Invalid CDN asset');
  const bytes=fs.readFileSync(file);
  if(bytes.length===0||bytes.length>25*1024*1024)throw Error('Invalid asset size: '+name);
  files.push({name,bytes,sha256:digest(bytes)});
 }
 const names=new Set(files.map(f=>f.name));
 for(const page of ['student.html','teacher.html']){
  const html=fs.readFileSync(path.join(base,page),'utf8');
  const refs=[...html.matchAll(/(?:src|href)="assets\/classroom-bundles\/([^"]+)"/g)].map(m=>m[1]);
  if(!refs.length||refs.some(n=>!names.has(n)))throw Error('Missing page bundle: '+page);
 }
 // esbuild emits relative imports between hashed chunks. Every chunk is copied.
 for(const f of files.filter(f=>f.name.endsWith('.js'))){
  for(const m of f.bytes.toString('utf8').matchAll(/(?:from\s*|import\s*(?:\(\s*)?)["']\.\/((?:student|teacher)-(?:entry-[a-z-]+|chunk)-[A-Z0-9]{8}\.js)["']/g)){
   if(!names.has(m[1]))throw Error('Missing shared chunk: '+m[1]);
  }
 }
 return files;
}
function packageAssets(base=root,out=path.join(root,'dist-pages')){
 if(fs.existsSync(out))throw Error('Output must be a new directory: '+out);
 const files=collect(base);
 fs.mkdirSync(path.join(out,prefix),{recursive:true});
 for(const f of files)fs.writeFileSync(path.join(out,prefix,f.name),f.bytes);
 fs.writeFileSync(path.join(out,'_headers'),headers);
 fs.writeFileSync(path.join(out,'index.html'),'<!doctype html><meta charset="utf-8"><title>Classroom static assets</title><p>Copeak Classroom public static assets only.</p>');
 fs.writeFileSync(path.join(out,'404.html'),'<!doctype html><meta charset="utf-8"><title>Not found</title><p>Not found.</p>');
 fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify({version:1,assets:files.map(f=>({path:prefix+f.name,sha256:f.sha256,bytes:f.bytes.length}))},null,2)+'\n');
 console.log('Classroom Pages static mirror: '+files.length+' assets, '+files.reduce((n,f)=>n+f.bytes.length,0)+' bytes');
 return files;
}
function validatedOrigin(value){
 const u=new URL(value);
 // Use an immutable Pages deployment hostname, not the mutable production or branch alias.
 if(u.protocol!=='https:'||! /^[a-f0-9]{8,64}\.[a-z0-9-]+\.pages\.dev$/.test(u.hostname)||u.port||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Expected immutable Cloudflare Pages deployment URL');
 return u.origin;
}
function rewriteHtml(html,origin,files){
 const names=new Set(files.map(f=>f.name));
 return html.replace(/((?:src|href)=")assets\/classroom-bundles\/([^"]+)(")/g,(_,before,name,after)=>{
  if(!names.has(name))throw Error('Unknown CDN asset');
  return before+origin+'/'+prefix+name+after;
 });
}
async function verifyRemote(origin,files,request=fetch){
 for(const f of files){
  const res=await request(origin+'/'+prefix+f.name,{redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!res.ok)throw Error('CDN HTTP '+res.status+': '+f.name);
  const mime=res.headers.get('content-type')||'';
  const cache=res.headers.get('cache-control')||'';
  if(res.headers.get('access-control-allow-origin')!=='*'||!cache.includes('immutable')||!cache.includes('max-age=31536000')||!(f.name.endsWith('.css')?/^text\/css\b/i:/^(?:text|application)\/(?:javascript|ecmascript)\b/i).test(mime))throw Error('CDN headers not verified: '+f.name);
  if(digest(Buffer.from(await res.arrayBuffer()))!==f.sha256)throw Error('CDN integrity mismatch: '+f.name);
 }
}
async function verifyBuild(base=root){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'classroom-pages-'));
 try{
  const files=packageAssets(base,path.join(temp,'dist'));
  if(!process.env.CLASSROOM_ASSET_ORIGIN){console.log('CDN offload disabled: same-origin Vercel assets retained');return;}
  const origin=validatedOrigin(process.env.CLASSROOM_ASSET_ORIGIN);
  await verifyRemote(origin,files);
  // Verify all assets before touching either HTML document. Failed builds cannot go live.
  const pages=['student.html','teacher.html'].map(page=>({file:path.join(base,page),html:rewriteHtml(fs.readFileSync(path.join(base,page),'utf8'),origin,files)}));
  for(const p of pages)fs.writeFileSync(p.file,p.html);
  console.log('Verified Cloudflare static origin; page and API origins unchanged.');
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
}
if(require.main===module)verifyBuild().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={collect,packageAssets,validatedOrigin,rewriteHtml,verifyRemote};
