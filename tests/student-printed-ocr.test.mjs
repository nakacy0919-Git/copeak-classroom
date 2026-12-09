import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePrintedText,recognizePrintedEnglish} from '../js/student-printed-ocr.mjs';
test('normalizes OCR line endings without erasing paragraphs',()=>assert.equal(normalizePrintedText('  First.\r\n\r\nSecond.\fThird.  '),'First.\n\nSecond.\n\nThird.'));
test('rejects non-images and oversized files before loading OCR',async()=>{
 await assert.rejects(recognizePrintedEnglish({type:'text/plain',size:1}),/Invalid image/);
 await assert.rejects(recognizePrintedEnglish({type:'image/jpeg',size:21*1024*1024}),/too large/);
});
test('OCR uses English and terminates worker without uploading the image',async()=>{
 const image={type:'image/jpeg',size:300};let terminated=false;
 globalThis.window={Tesseract:{createWorker:async(lang)=>{assert.equal(lang,'eng');return {recognize:async(file)=>{assert.equal(file,image);return {data:{text:' Sample English. '}};},terminate:async()=>{terminated=true;}};}}};
 try{assert.equal(await recognizePrintedEnglish(image),'Sample English.');assert.equal(terminated,true);}finally{delete globalThis.window;}
});
