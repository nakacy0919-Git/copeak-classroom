/* Only the model and runtime are downloaded. The PCM never leaves this worker. */
import {pipeline,env} from 'https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/transformers.min.js';
env.allowLocalModels=false;
env.useBrowserCache=true;
// Single threaded WASM works without cross-origin isolation, including Safari.
env.backends.onnx.wasm.numThreads=1;
let recognizer;
self.onmessage=async e=>{
 const {id,pcm}=e.data;
 const send=(status,extra={})=>self.postMessage({id,status,...extra});
 try{
   if(!recognizer){send('progress',{message:'初回のみAIモデルを取得中…'});recognizer=await pipeline('automatic-speech-recognition','Xenova/whisper-tiny.en',{quantized:true,progress_callback:p=>{if(p.status==='progress')send('progress',{message:'AIモデル取得中 '+Math.round(p.progress||0)+'%'})}})}
   send('progress',{message:'端末内で音声と英文の同期を分析中…'});
   const result=await recognizer(pcm,{return_timestamps:'word',chunk_length_s:25,stride_length_s:4});
   send('done',{chunks:result.chunks||[]});
 }catch{send('error',{message:'端末内分析に失敗しました。通常の音声再生を続けられます。'})}
};
