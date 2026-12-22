import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {writingItems,queryCatalog} from '../js/copeak-public-library.mjs';
import exclusions from '../js/scoring-exclusions.js';
const read=name=>fs.readFileSync(new URL('../js/'+name+'.js',import.meta.url),'utf8');
test('Writing Theater includes all SDGs and keeps bilingual sections',()=>{
 const ctx={window:{}};
 for(const f of ['writing-models','writing-skills'])vm.runInNewContext(read(f),ctx);
 const items=writingItems(ctx.window.CopeakWritingModels);
 assert.equal(items.length,184);
 assert.equal(new Set(items.filter(x=>x.goal.startsWith('SDG ')).map(x=>x.goal)).size,17);
 for(const item of items){assert(item.text.trim());assert(item.translation.trim(),item.id)}
 assert(queryCatalog(items,{search:'Sharing school things'}).length);
});
test('names include short and sentence-initial subjects without duplicates',()=>{
 const names=exclusions.suggestNames('Emma lives in Tokyo. Hi Ken! My name is Ai. Mr. Tanaka went to New York. Emma likes Tokyo.');
 assert.deepEqual(names.sort(),['Ai','Emma','Ken','Mr. Tanaka','New York','Tokyo']);
 assert.deepEqual(exclusions.suggestNames('This is a book. I like reading.'),[]);
});
test('date and title dialogs accept a quarter hour, preserve deadline, and allow cancellation',async()=>{
 const src=read('assignment-studio');
 let dialog;
 const field={assignmentRelease:{id:'assignmentRelease',value:'2026-12-22T09:00',dispatchEvent(){field.assignmentDue.value='reset'}},assignmentDue:{value:'2026-12-31T16:00',dispatchEvent(){}},assignmentTitle:{value:'Class title'},assignmentText:{value:''},assignmentTranslation:{value:''}};
 function node(tag,cls,text){
  return {tag,cls,text,children:[],classList:{add(){}},setAttribute(){},remove(){},addEventListener(){},append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},showModal(){dialog=this},close(v){this.returnValue=v;this.onclose?.()},find(q){return this.text===q?this:this.children.map(x=>x.find(q)).find(Boolean)}};
 }
 const ctx={node,btn:(text,click)=>Object.assign(node('button','',text),{click}),document:{body:node()},$:id=>field[id],editor:{querySelectorAll:()=>[]},Event};
 vm.runInNewContext(src.slice(src.indexOf('  function popup'),src.indexOf('  for(const [id,label] of'))+';keepDue=true;',ctx);
 ctx.calendar(field.assignmentRelease,'公開日時');
 dialog.find('14').click();dialog.find('45').click();dialog.find('決定').click();
 assert.equal(field.assignmentRelease.value,'2026-12-22T14:45');assert.equal(field.assignmentDue.value,'2026-12-31T16:00');
 for(const [key,result] of [['keep','Class title'],['use','Lesson title'],['',null]]){
  const title=ctx.chooseTitle({title:'Lesson title'});dialog.close(key);assert.equal(await title,result);
 }
});
