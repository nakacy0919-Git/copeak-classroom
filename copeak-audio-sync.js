/* Audio Sync: local-only English word timing, no audio upload or paid API. */
(function(root){
'use strict';
const MAX_SECONDS=180, MAX_BYTES=20*1024*1024, VERSION='v1-tiny-en';
function keyWord(s){return String(s).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'')}
function words(text){return String(text).match(/\S+/g)||[]}
function align(expected,chunks,duration){
  const a=expected.map(keyWord), b=[];
  for(const c of chunks||[]){
    const t=c.timestamp, parts=words(c.text).map(keyWord).filter(Boolean);
    if(parts.length!==1||!Array.isArray(t)||!Number.isFinite(t[0])||!Number.isFinite(t[1])||t[0]<0||t[1]<=t[0]||t[1]>duration+0.25)continue;
    b.push({word:parts[0],start:t[0],end:Math.min(duration,t[1])});
  }
  if(!a.length||a.length>1000||b.length>1500)throw Error('英文が長すぎるか、認識結果がありません。');
  // Exact, monotonic longest-common-subsequence matching. Never invent timings.
  const dp=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1));
  for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)dp[i][j]=a[i]&&a[i]===b[j].word?1+dp[i+1][j+1]:Math.max(dp[i+1][j],dp[i][j+1]);
  let i=0,j=0,prevEnd=0;const times=Array(a.length).fill(null);
  while(i<a.length&&j<b.length){
    if(a[i]&&a[i]===b[j].word&&dp[i][j]===1+dp[i+1][j+1]){
      const t=b[j];if(t.start>=prevEnd-0.06&&t.end>prevEnd){times[i]=[Math.max(prevEnd,t.start),t.end];prevEnd=t.end}i++;j++;
    }else if(dp[i+1][j]>=dp[i][j+1])i++;else j++;
  }
  const count=times.filter(Boolean).length, coverage=count/a.filter(Boolean).length;
  if(!Number.isFinite(coverage)||coverage<0.9||count<0.85*b.length)throw Error('音声と英文の一致が不十分です。通常再生を続けられます。');
  return {times,coverage,version:VERSION};
}
async function sha(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')}
async function fingerprints(text,bytes){return {textHash:await sha(new TextEncoder().encode(text)),audioHash:await sha(bytes)}}
function cacheKey(h){return 'copeak-audiosync:'+VERSION+':'+h.textHash+':'+h.audioHash}
function pack(data){
 if(!data||!data.textHash||!data.audioHash||!valid(data,data.times.length,MAX_SECONDS)||data.times.length>1000)throw Error('Invalid synchronization data');
 const bytes=new Uint8Array(data.times.length*4),view=new DataView(bytes.buffer);
 data.times.forEach((t,i)=>{view.setUint16(i*4,t?Math.round(t[0]*100):65535);view.setUint16(i*4+2,t?Math.max(Math.round(t[0]*100)+1,Math.round(t[1]*100)):65535)});
 return ['1',data.textHash,data.audioHash,btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')].join('.');
}
function unpack(value){
 try{if(typeof value!=='string'||value.length>5600)return null;const [v,textHash,audioHash,encoded,...extra]=value.split('.');if(v!=='1'||extra.length||!(/^[a-f0-9]{64}$/).test(textHash)||!(/^[a-f0-9]{64}$/).test(audioHash)||!(/^[A-Za-z0-9_-]+$/).test(encoded))return null;
 const raw=atob(encoded.replace(/-/g,'+').replace(/_/g,'/')),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));if(!bytes.length||bytes.length%4||bytes.length>4000)return null;const view=new DataView(bytes.buffer),times=[];let prev=0;
 for(let i=0;i<bytes.length;i+=4){const a=view.getUint16(i),b=view.getUint16(i+2);if(a===65535&&b===65535){times.push(null);continue}if(a<prev||b<=a||b>MAX_SECONDS*100)return null;prev=b;times.push([a/100,b/100])}
 if(times.filter(Boolean).length/times.length<.9)return null;return {version:VERSION,textHash,audioHash,times,coverage:times.filter(Boolean).length/times.length};
 }catch{return null}
}
const inflight=new Map();
let queue=Promise.resolve();
function valid(data,n,duration){return data&&data.version===VERSION&&Array.isArray(data.times)&&data.times.length===n&&data.times.every(t=>t===null||(Array.isArray(t)&&Number.isFinite(t[0])&&Number.isFinite(t[1])&&t[0]>=0&&t[1]>t[0]&&t[1]<=duration+0.3))}
function cached(key,n,duration){try{const v=JSON.parse(localStorage.getItem(key));return valid(v,n,duration)?v:null}catch{return null}}
function save(key,value){try{localStorage.setItem(key,JSON.stringify(value))}catch{/* playback still works in this session */}}
async function decode(bytes){
  const AC=root.AudioContext||root.webkitAudioContext;if(!AC)throw Error('このブラウザは音声分析に対応していません。');
  const context=new AC();let buffer;
  try{buffer=await context.decodeAudioData(bytes.slice(0))}finally{await context.close().catch(()=>{})}
  if(buffer.duration>MAX_SECONDS)throw Error('試験版は3分以内の英語音声に対応します。');
  const length=Math.ceil(buffer.duration*16000),pcm=new Float32Array(length),ratio=buffer.sampleRate/16000,channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  for(let i=0;i<length;i++){const x=i*ratio,k=Math.min(buffer.length-1,Math.floor(x)),next=Math.min(buffer.length-1,k+1),f=x-k;let y=0;for(const ch of channels)y+=ch[k]*(1-f)+ch[next]*f;pcm[i]=y/channels.length;}
  return {pcm,duration:buffer.duration};
}
let worker=null,active=null,id=0;
function runWorker(pcm,onStatus){
  if(active)return Promise.reject(Error('別の音声を分析中です。'));
  return new Promise((resolve,reject)=>{
    try{
      if(!worker)worker=new Worker(new URL('copeak-audio-sync-worker.js',document.baseURI),{type:'module'});
      const job=++id;active=job;
      const finish=(error,result)=>{if(active!==job)return;active=null;clearTimeout(timeout);worker.onmessage=null;worker.onerror=null;if(error){worker.terminate();worker=null;reject(error)}else resolve(result)};
      const timeout=setTimeout(()=>finish(Error('分析に時間がかかりすぎました。通常再生をお使いください。')),240000);
      worker.onmessage=e=>{const m=e.data;if(m.id!==job)return;if(m.status==='progress')onStatus(m.message);else if(m.status==='done')finish(null,m.chunks);else if(m.status==='error')finish(Error(m.message))};
      worker.onerror=()=>finish(Error('AIモデルを読み込めませんでした。通信環境・端末をご確認ください。'));
      worker.postMessage({id:job,pcm},[pcm.buffer]);
    }catch(e){active=null;reject(e)}
  })
}
async function prepare({text,source,blob,shared,onStatus=()=>{},analyze=false}){
  if(!text||!source&&!blob)throw Error('音声または英文がありません。');
  if(words(text).length>1000)throw Error('試験版は1000語以内の教材に対応します。');
  onStatus('同期データを確認中…');
  let bytes;
  if(blob){if(blob.size>MAX_BYTES)throw Error('20MB以内の音声に対応します。');bytes=await blob.arrayBuffer()}
  else{const resp=await fetch(source,{credentials:'same-origin'});if(!resp.ok)throw Error('音声を読み込めません。');if(Number(resp.headers.get('content-length'))>MAX_BYTES)throw Error('20MB以内の音声に対応します。');bytes=await resp.arrayBuffer()}
  if(bytes.byteLength>MAX_BYTES)throw Error('20MB以内の音声に対応します。');
  const hashes=await fingerprints(text,bytes),key=cacheKey(hashes),n=words(text).length;
  const incoming=unpack(shared);
  if(incoming&&incoming.textHash===hashes.textHash&&incoming.audioHash===hashes.audioHash&&valid(incoming,n,MAX_SECONDS)){save(key,incoming);return incoming}
  const data=cached(key,n,MAX_SECONDS);
  if(data)return {...data,...hashes};
  if(!analyze)return null;
  if(inflight.has(key)){onStatus('同期データを作成中…');return inflight.get(key)}
  const job=queue.then(async()=>{onStatus('端末内で音声を準備中…');const {pcm,duration}=await decode(bytes);const chunks=await runWorker(pcm,onStatus),result={...align(words(text),chunks,duration),...hashes};save(key,result);return result});
  inflight.set(key,job);queue=job.catch(()=>{});try{return await job}finally{inflight.delete(key)}
}
function clear(elements){for(const el of elements){el.classList.remove('cp-sync-past','cp-sync-now');el.style.removeProperty('--cp-sync-progress')}}
function paint(elements,times,time,show){
  for(let i=0;i<elements.length;i++){
    const t=times?.[i],el=elements[i];el.classList.toggle('cp-sync-past',!!(show&&t&&time>=t[1]));const active=!!(show&&t&&time>=t[0]&&time<t[1]);el.classList.toggle('cp-sync-now',active);if(active)el.style.setProperty('--cp-sync-progress',Math.max(0,Math.min(100,100*(time-t[0])/(t[1]-t[0])))+'%');else el.style.removeProperty('--cp-sync-progress');
  }
}
const api={words,keyWord,align,valid,prepare,paint,clear,pack,unpack};if(typeof module==='object'&&module.exports)module.exports=api;else root.CopeakAudioSync=api;
})(typeof window==='object'?window:globalThis);
