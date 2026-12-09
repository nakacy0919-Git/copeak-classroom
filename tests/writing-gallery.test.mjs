import test from 'node:test';
import assert from 'node:assert/strict';
import {splitParagraphs,wordCount,paragraphLabel} from '../js/writing-paragraphs.mjs';
test('preserves blank-line paragraph boundaries and Windows line endings',()=>assert.deepEqual(splitParagraphs('Intro\r\n\r\nBody\r\n\r\nConclusion'),['Intro','Body','Conclusion']));
test('supports deliberately pasted three and five paragraph lines',()=>{assert.equal(splitParagraphs('a\nb\nc').length,3);assert.equal(splitParagraphs('a\nb\nc\nd\ne').length,5);});
test('does not split arbitrary line wrapping',()=>assert.deepEqual(splitParagraphs('a\nb'),['a\nb']));
test('word count ignores punctuation and preserves contractions',()=>assert.equal(wordCount("I don't know. Well-being matters!"),5));
test('essay headings follow paragraph count',()=>{assert.equal(paragraphLabel(0,5),'Introduction');assert.equal(paragraphLabel(3,5),'Body 3');assert.equal(paragraphLabel(4,5),'Conclusion');assert.equal(paragraphLabel(1,2),'Paragraph 2');});

test('paragraph offsets retain exact original positions including CRLF and repeated words',async()=>{
 const {paragraphOffsets}=await import('../js/writing-paragraphs.mjs');
 assert.deepEqual(paragraphOffsets(' Intro\r\n\r\n  Intro\r\n\r\nEnd '),[{start:0,end:5,text:'Intro'},{start:11,end:16,text:'Intro'},{start:20,end:23,text:'End'}]);
});
test('renderer preserves continuous combined decoration across whitespace and paragraph breaks',async()=>{
 const {renderParagraphs}=await import('../js/writing-paragraphs.mjs');
 const node=(tag,text='')=>({tag,textContent:text,children:[],append(...items){this.children.push(...items)},replaceChildren(){this.children=[]}});
 globalThis.document={createElement:tag=>node(tag),createTextNode:text=>node('#text',text)};
 globalThis.CopeakFocus={clean:r=>r,decorate:(span,r)=>{span.flags=r[4]}};
 try{
  const root=node('root');renderParagraphs(root,'One two\n\nThree four',{ranges:[[0,15,-1,0,3]],labels:false});
  assert.equal(root.children[0].children[0].children[1].textContent,'One two');
  assert.equal(root.children[0].children[0].children[1].flags,3);
  assert.equal(root.children[1].children[0].children[1].textContent,'Three ');
 }finally{delete globalThis.document;delete globalThis.CopeakFocus;}
});
