import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeCatalog,queryCatalog} from '../js/copeak-public-library.mjs';
const raw={folders:[{id:'f',name:'Science'}],items:[{sourceId:'a',title:'Beta',folderId:'f',eng:'one two three',cefr:'B1',lang:'en-US'},{sourceId:'b',title:'Alpha',folderId:'f',eng:'one two',cefr:'A1-A2',lang:'en-GB',scoreExclusions:['Ken']},{sourceId:'b',eng:'duplicate'},{sourceId:'c',eng:'retired'},{sourceId:'d',eng:'',type:'standard'}],retiredWritingTheaterSourceIds:['c']};
test('normalizes only usable unique public text materials and computes words',()=>{const items=normalizeCatalog(raw);assert.deepEqual(items.map(x=>[x.id,x.words]),[['a',3],['b',2]]);assert.deepEqual(items[1].exclusions,['Ken']);});
test('filters overlapping CEFR range and language',()=>{assert.deepEqual(queryCatalog(normalizeCatalog(raw),{level:'A2',lang:'en-GB'}).map(x=>x.id),['b']);});
test('sorts by level and word count with search and category',()=>{const items=normalizeCatalog(raw);assert.deepEqual(queryCatalog(items,{sort:'level'}).map(i=>i.id),['b','a']);assert.deepEqual(queryCatalog(items,{sort:'words',direction:-1,category:'Science',search:'science'}).map(i=>i.id),['a','b']);});
