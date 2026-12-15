// OCR remains on the existing pinned CDN; it is not needed for initial rendering.
export function createTeacherOcrLoader({win=window,doc=document}={}){
  let pending=null;
  return function load(){
    if(typeof win.Tesseract?.createWorker==='function')return Promise.resolve(win.Tesseract);
    if(pending)return pending;
    pending=new Promise((resolve,reject)=>{
      const script=doc.createElement('script');
      script.src='https://cdn.jsdelivr.net/npm/tesseract.js@7/dist/tesseract.min.js';
      script.async=true;
      let timeout;
      const fail=()=>{clearTimeout(timeout);script.remove();reject(new Error('OCRエンジンを読み込めませんでした。通信状態を確認して再試行してください。'));};
      script.onload=()=>{clearTimeout(timeout);if(typeof win.Tesseract?.createWorker==='function')resolve(win.Tesseract);else fail();};
      script.onerror=fail;
      timeout=setTimeout(fail,30000);
      doc.head.appendChild(script);
    }).finally(()=>{pending=null;});
    return pending;
  };
}
let load;
export function loadTeacherOcr(){return (load??=createTeacherOcrLoader())();}
