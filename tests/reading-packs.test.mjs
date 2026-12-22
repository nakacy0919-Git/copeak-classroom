import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {readingItem,queryCatalog} from '../js/copeak-public-library.mjs';
const {reviewDeliveryUrl}=await import('data:text/javascript;base64,'+fs.readFileSync(new URL('../js/launch-safety.js',import.meta.url)).toString('base64'));
test('Classroom reading packs preserve translations and separate speaker labels',()=>{
 const all=[],ids=new Set();let turns=0,omitted=0;
 for(const key of ['patterns','talks'])for(const l of 'ejh'){
  const rows=JSON.parse(fs.readFileSync(new URL('../assets/reading/'+key+'-'+l+'.json',import.meta.url)));
  for(const row of rows){
   const item=readingItem(row,l);
   assert(!ids.has(item.id));ids.add(item.id);all.push(item);
   const url=new URL('https://copeak.pic-speak-story.com/');
   const p=url.searchParams;p.set('title',item.title);p.set('eng',item.text);p.set('jpn',item.translation);
   const lines=item.text.split('\n');
   assert.equal(lines.length,item.translation.split('\n').length,item.id);
   if(key==='talks'){
    assert(item.dialogue.length>=2);turns+=item.dialogue.length;
    item.dialogue.forEach(({speaker,text},i)=>{assert(speaker&&text&&item.turns[i][2]);assert.equal(text,lines[i])});
    p.set('type','dialogue');p.set('dialogue',JSON.stringify(item.dialogue));
   }else{
    assert(item.focus.length&&item.focus.length<=60);
    for(const [a,b] of item.focus)assert(item.text.slice(a,b).trim());
    p.set('focus',JSON.stringify(item.focus));
   }
   const result=reviewDeliveryUrl(url,650);
   assert(!result.tooLong,item.id);if(result.omitJapanese)omitted++;
  }
 }
 console.log({items:ids.size,turns,omitted});
 assert.equal(ids.size,1409);assert.equal(turns,7372);
 assert(queryCatalog(all,{search:'When is it due?'}).some(i=>i.dialogue));
 assert(queryCatalog(all,{search:'I usually'}).some(i=>i.focus));
});
