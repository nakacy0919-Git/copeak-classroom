// Cloudflare Pages build command. No Functions, API secrets or authenticated HTML.
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const {packageAssets}=require('./classroom-cdn.cjs');
const root=path.resolve(__dirname,'..');
for(const file of ['build-classroom-assets.cjs','build-classroom-modules.cjs']){
 const r=spawnSync(process.execPath,[path.join(__dirname,file)],{cwd:root,stdio:'inherit'});
 if(r.error||r.status!==0)throw r.error||Error('Bundle build failed: '+file);
}
packageAssets(root,path.join(root,'dist-pages'));
