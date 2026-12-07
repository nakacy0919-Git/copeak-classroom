import test from 'node:test';
import assert from 'node:assert/strict';
import {splitParagraphs,wordCount,paragraphLabel} from '../js/writing-paragraphs.mjs';
test('preserves blank-line paragraph boundaries and Windows line endings',()=>assert.deepEqual(splitParagraphs('Intro\r\n\r\nBody\r\n\r\nConclusion'),['Intro','Body','Conclusion']));
test('supports deliberately pasted three and five paragraph lines',()=>{assert.equal(splitParagraphs('a\nb\nc').length,3);assert.equal(splitParagraphs('a\nb\nc\nd\ne').length,5);});
test('does not split arbitrary line wrapping',()=>assert.deepEqual(splitParagraphs('a\nb'),['a\nb']));
test('word count ignores punctuation and preserves contractions',()=>assert.equal(wordCount("I don't know. Well-being matters!"),5));
test('essay headings follow paragraph count',()=>{assert.equal(paragraphLabel(0,5),'Introduction');assert.equal(paragraphLabel(3,5),'Body 3');assert.equal(paragraphLabel(4,5),'Conclusion');assert.equal(paragraphLabel(1,2),'Paragraph 2');});
