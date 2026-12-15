// Bundle each page's ES module graph independently, preserving entry script positions.
// Keep classic scripts, Supabase CDN SDK and runtime authentication behavior intact.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const root = path.resolve(__dirname,'..');
const entries = ['js/student.js','js/picspeak-beta-student.js','js/vocadash-assignments.js'];
const teacherEntries = ['js/teacher.js','js/roster.js','js/class-manager.js','js/platform-ui.js','js/picspeak-beta-form.js','js/picspeak-beta-drafts.js','js/picspeak-teacher-workspace.js','js/picspeak-teacher-layout.js','js/vocadash-assignments.js'];
const outdir = 'assets/classroom-bundles';
const version = '0.25.12';
function rewriteEntries(html, mapping, pageEntries=entries) {
  for (const entry of pageEntries) {
    const pattern = new RegExp('(<script\\s+type="module"\\s+src=")' +
      entry.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&') +
      '(?:\\?[^"]*)?(")', 'g');
    const matches = html.match(pattern);
    if (!matches || matches.length !== 1 || !mapping[entry]) throw new Error('Invalid module mapping: '+entry);
    html = html.replace(pattern, (_, prefix, suffix) => prefix + mapping[entry] + suffix);
  }
  return html;
}
function verifyGraph(meta, pageEntries=entries) {
  const mapping = {};
  const outputs = Object.entries(meta.outputs);
  for (const [file, output] of outputs) {
    if (!file.startsWith(outdir+'/') || !/\.js$/.test(file)) throw new Error('Unexpected bundle output: '+file);
    if (output.entryPoint && pageEntries.includes(output.entryPoint)) mapping[output.entryPoint] = file;
    for (const dep of output.imports || []) {
      if (dep.external && !/^https:\/\//.test(dep.path)) throw new Error('Unexpected external import: '+dep.path);
    }
  }
  if (Object.keys(mapping).length !== pageEntries.length) throw new Error('Missing entry');
  const authOutputs = outputs.filter(([,o]) => Object.keys(o.inputs||{}).some(p=>p==='js/supabase.js'));
  if (authOutputs.length !== 1) throw new Error('Supabase auth must be present in exactly one shared output');
  if (outputs.length >= Object.keys(meta.inputs).length) throw new Error('No reduction in module requests');
  return {mapping, inputs:Object.keys(meta.inputs).length, outputs:outputs.length};
}
function buildPage(pageName, pageEntries) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'classroom-modules-'));
  try {
    const metaFile = path.join(tmp,'meta.json');
    const args = ['exec','--yes','--package=esbuild@'+version,'--','esbuild',...pageEntries,
      '--bundle','--splitting','--format=esm','--platform=browser','--target=esnext',
      '--tree-shaking=false','--minify-whitespace','--external:https://*',
      '--entry-names='+pageName+'-entry-[name]-[hash]','--chunk-names='+pageName+'-chunk-[hash]',
      '--outdir='+outdir,'--metafile='+metaFile];
    const run = spawnSync('npm',args,{cwd:root,stdio:'inherit'});
    if (run.error || run.status !== 0) throw run.error || new Error('Module bundling failed: '+run.status);
    const meta = JSON.parse(fs.readFileSync(metaFile,'utf8'));
    for (const input of Object.keys(meta.inputs)) {
      const filename = input.split(/[?#]/)[0];
      const source = fs.readFileSync(path.join(root,filename),'utf8');
      if (/import\.meta|document\.currentScript/.test(source)) throw new Error('Module URL semantics require review: '+input);
    }
    const result = verifyGraph(meta,pageEntries);
    const page = path.join(root,pageName+'.html');
    fs.writeFileSync(page,rewriteEntries(fs.readFileSync(page,'utf8'),result.mapping,pageEntries));
    console.log('Classroom '+pageName+' module requests: '+result.inputs+' -> '+result.outputs+' (includes shared auth chunk; external SDK excluded)');
    console.log('Classroom module entry mapping: '+JSON.stringify(result.mapping));
  } finally { fs.rmSync(tmp,{recursive:true,force:true}); }
}
function build(){buildPage('student',entries);buildPage('teacher',teacherEntries);}
if (require.main===module) build();
module.exports={entries,teacherEntries,rewriteEntries,verifyGraph};
