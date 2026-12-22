// node scripts/reading-packs.mjs /path/to/copeak/data
import fs from 'node:fs';
import assert from 'node:assert/strict';
const read=file=>JSON.parse(fs.readFileSync(process.argv[2]+'/'+file,'utf8'));
const files=read('realtalk/manifest.json').packs.map(p=>p.file).concat('encounters-v2.json');
const scenes=files.flatMap(f=>read('realtalk/'+f).scenes);
for(const l of 'ejh'){
 const patterns=read('english-patterns-'+l+'-v1.json').items.map(({sourceId,title,eng,jpn,pattern,cefr})=>{
  let offset=0;
  const lines=eng.split('\n');
  assert.equal(lines.length,pattern.sentences.length);
  const focus=lines.flatMap((line,i)=>{
   const ranges=pattern.sentences[i].highlight.map(([a,b])=>{
    assert(a>=0&&b<=line.length&&a<b);
    return [offset+a,offset+b,-1,0,1];
   });
   offset+=line.length+1;return ranges;
  });
  return {id:sourceId,title,category:pattern.category,level:pattern.level,cefr,text:eng,translation:jpn,focus,tags:[pattern.target]};
 });
 const talks=scenes.filter(s=>s.level===l).map(s=>({
  id:s.id,title:s.title,category:s.category,tags:[s.targetExpression,s.setting],
  turns:s.turns.map(t=>[s.roles.find(r=>r.id===t.speakerId).label,t.en,t.ja])
 }));
 for(const [key,items] of Object.entries({patterns,talks})){
  assert.equal(new Set(items.map(i=>i.id)).size,items.length);
  console.log(key,l,items.length);
  fs.writeFileSync('assets/reading/'+key+'-'+l+'.json',JSON.stringify(items));
 }
}
