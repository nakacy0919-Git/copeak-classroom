// Load only on demand. Images stay in the browser, never in Supabase.
let enginePromise;
function loadEngine() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!enginePromise) {
    enginePromise = new Promise((resolve,reject) => {
      const script=document.createElement('script');
      script.src='https://cdn.jsdelivr.net/npm/tesseract.js@7/dist/tesseract.min.js';
      script.onload=()=>window.Tesseract?resolve(window.Tesseract):reject(new Error('OCR unavailable'));
      script.onerror=()=>{script.remove();reject(new Error('OCR unavailable'));};
      document.head.append(script);
    }).catch(error=>{enginePromise=null;throw error;});
  }
  return enginePromise;
}
export function normalizePrintedText(value) {
  return String(value??'').replace(/\r\n?/g,'\n').replace(/\f/g,'\n\n').trim();
}
export async function recognizePrintedEnglish(file,onProgress=()=>{}) {
  if (!file || (file.type && !file.type.startsWith('image/'))) throw new Error('Invalid image');
  if (file.size>20*1024*1024) throw new Error('Image too large');
  const engine=await loadEngine();
  let worker;
  try {
    worker=await engine.createWorker('eng',1,{logger:message=>{
      onProgress(message.status==='recognizing text'?'文字認識中… '+Math.round((message.progress||0)*100)+'%':'文字認識を準備中…');
    }});
    const result=await worker.recognize(file);
    return normalizePrintedText(result.data.text);
  } finally { if(worker) await worker.terminate(); }
}
