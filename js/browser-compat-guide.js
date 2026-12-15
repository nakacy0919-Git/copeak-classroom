/* Classroom Browser Compatibility Guide — no telemetry or credential transfer. */
(function(w){
'use strict';
function appSource(ua=''){
 if(/\bLINE(?:\/|\s|$)|\bLIFF\b/i.test(ua))return 'line';
 if(/\b(?:MS[ -]?Teams|Microsoft[ -]?Teams|Teams(?:Mobile|[-_](?:iOS|Android))?)(?=\/|[\s;)]|$)/i.test(ua))return 'teams';
 if(/\b(?:Google[ _-]?Classroom|Classroom)(?=\/|[\s;)]|$)/i.test(ua))return 'classroom';
 if(/Loilo/i.test(ua))return 'loilo';
 return 'other';
}

function referringApp(value){
 try{
  const {hostname,protocol}=new URL(value);
  const host=hostname.toLowerCase();
  if(protocol==='android-app:'){
   if(host==='com.microsoft.teams')return 'teams';
   if(host==='com.google.android.apps.classroom')return 'classroom';
  }
  if(protocol==='https:'){
   if(/^(?:teams\.microsoft\.com|teams\.cloud\.microsoft|teams\.live\.com)$/.test(host))return 'teams';
   if(host==='classroom.google.com')return 'classroom';
   if(/^(?:liff\.|l\.)?line\.me$/.test(host))return 'line';
  }
 }catch{}
 return 'other';
}

function sharedLinkApp(href){
 try{
  const source=new URL(href).searchParams.get('open_from');
  if(source==='teams')return 'teams';
  if(source==='google-classroom')return 'classroom';
 }catch{}
 return 'other';
}

function classify({ua='',platform='',touch=0,standalone=false,speech=true,secure=true,referrer='',ancestorOrigins=[],href=''}={}){
 const ios=/iPad|iPhone|iPod/i.test(ua)||(/Mac/i.test(platform)&&touch>1);
 const nativeApp=appSource(ua);
 const originApp=[referrer,...ancestorOrigins].map(referringApp).find(app=>app!=='other')||'other';
 const linkedApp=sharedLinkApp(href);
 const source=nativeApp!=='other'?nativeApp:originApp!=='other'?originApp:linkedApp;
 const known=nativeApp!=='other'||/Instagram|FBAN|FBAV|FB_IAB|Twitter\/|TikTok\/|MicroMessenger/i.test(ua);
 const android=/Android/i.test(ua)&&(/;\s*wv\b/i.test(ua)||/Version\/4\.0.*Chrome\//i.test(ua));
 const webkit=ios&&/AppleWebKit/i.test(ua)&&!/(?:Safari|CriOS|EdgiOS|FxiOS|OPiOS|DuckDuckGo|GSA)\//i.test(ua);
 const embedded=known||(!standalone&&(android||webkit||(originApp==='line'&&!speech)));
 // A source link can open a full browser. Its origin alone does not prove an embedded browser.
 const appLink=!standalone&&(source==='teams'||source==='classroom');
 let reason=null;
 if(embedded)reason='embedded';
 else if(!secure)reason='insecure';
 else if(appLink)reason='app-link';
 else if(!speech)reason='unsupported';
 // An iOS app-hosted Safari view can expose the exact same UA as Safari.
 else if(ios&&!standalone&&source==='other'&&/AppleWebKit/i.test(ua)&&/Safari\//i.test(ua)&&!/(?:CriOS|EdgiOS|FxiOS|OPiOS|DuckDuckGo|GSA)\//i.test(ua))reason='ios-check';
 return {ios,embedded,reason,source};
}
// Only stable Classroom entry routes can be copied. Never forward nonce,
// credentials, query strings, fragments, or a popup/iframe handshake.
function handoff(href){
 const u=new URL(href),p=u.pathname.toLowerCase().replace(/\/+$/,'').replace(/\.html$/,'');
 const bridge=p==='/vocadash-connect';
 const route=p==='/teacher'?'/teacher':(p==='/student'||bridge)?'/student':'/';
 return {url:'https://cc.pic-speak-story.com'+route,bridge,student:route==='/student'};
}

// Source artwork: LINE icon guidelines, LoiLo product downloads,
// Google Classroom branding, Apple's Safari page, and the publishers' App Store listings.
const iconRoot='/assets/browser-guide/';
function brandIcon(file){
 return '<img class="bcg-brand-icon" src="'+iconRoot+file+'" alt="" width="40" height="40" decoding="async">';
}
const appIcons={
 line:brandIcon('line.png'),
 teams:brandIcon('teams.webp'),
 classroom:brandIcon('classroom.svg'),
 loilo:brandIcon('loilo.png'),
 other:'<span class="bcg-app-icon other" aria-hidden="true">⋯</span>'
};
const appNames={line:'LINE',teams:'Microsoft Teams',classroom:'Google Classroom',loilo:'ロイロノート・スクール',other:'アプリ内ブラウザ'};
const appList=['line','teams','classroom','loilo'].map(k=>'<div class="bcg-app">'+appIcons[k]+'<span>'+appNames[k]+'</span></div>').join('');
const browserList=[['safari.webp','Safari'],['chrome.webp','Chrome'],['edge.webp','Edge']]
 .map(([file,label])=>'<div class="bcg-browser">'+brandIcon(file)+'<span>'+label+'</span></div>').join('');
const mic='<svg class="bcg-mic" viewBox="0 0 48 48" aria-hidden="true"><rect x="18" y="5" width="12" height="24" rx="6" fill="#0879e9"/><path d="M12 20v3a12 12 0 0 0 24 0v-3M24 35v8M16 43h16" fill="none" stroke="#0864c7" stroke-width="3" stroke-linecap="round"/><path d="M8 41L40 8" stroke="white" stroke-width="7" stroke-linecap="round"/><path d="M8 41L40 8" stroke="#f04457" stroke-width="4.5" stroke-linecap="round"/></svg>';

if(typeof module==='object'&&module.exports)module.exports={classify,handoff,appSource};
if(!w?.document||w.BrowserCompatibilityGuide)return;
const d=w.document,n=w.navigator,baseKey='classroom-browser-guide-v5:'+w.location.pathname.replace(/\.html$/,'').replace(/\/$/,'');
let overlay=null,prior=null,dismissed=false;
function environment(){
 let standalone=!!n.standalone;try{standalone||=w.matchMedia('(display-mode: standalone)').matches;}catch{}
 return classify({ua:n.userAgent||'',platform:n.platform||'',touch:n.maxTouchPoints||0,standalone,speech:!!(w.SpeechRecognition||w.webkitSpeechRecognition),secure:w.isSecureContext!==false,referrer:d.referrer||'',ancestorOrigins:Array.from(w.location.ancestorOrigins||[]),href:w.location.href});
}
const launchEnvironment=environment();
const launchSource=launchEnvironment.source;
const key=launchEnvironment.reason==='ios-check'?'bcg-ios-neutral-check-v5':(launchSource==='teams'||launchSource==='classroom')?baseKey+':'+launchSource:baseKey;
function seen(){try{return dismissed||w.sessionStorage.getItem(key)==='1';}catch{return dismissed;}}
function close(){if(!overlay)return;dismissed=true;try{w.sessionStorage.setItem(key,'1');}catch{}d.removeEventListener('keydown',keys,true);overlay.remove();overlay=null;try{prior?.focus({preventScroll:true});}catch{}prior=null;}
function keys(e){if(!overlay)return;if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}else if(e.key==='Tab'){const a=[...overlay.querySelectorAll('button,textarea:not([hidden])')].filter(el=>!el.hidden),first=a[0],last=a.at(-1);if(e.shiftKey&&(d.activeElement===first||!overlay.contains(d.activeElement))){e.preventDefault();last.focus();}else if(!e.shiftKey&&(d.activeElement===last||!overlay.contains(d.activeElement))){e.preventDefault();first.focus();}}}
function show(reason){
 if(overlay||!d.body)return false;
 prior=d.activeElement;
 const target=handoff(w.location.href),app=launchSource;
 overlay=d.createElement('div');overlay.className='bcg-overlay';
 const style=d.createElement('style');style.textContent="\n.bcg-overlay{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:#14233aab;backdrop-filter:blur(7px);padding:12px;box-sizing:border-box;color:#112344;font:15px/1.5 system-ui,-apple-system,\"Hiragino Sans\",\"Noto Sans JP\",sans-serif;isolation:isolate}\n.bcg-overlay *{box-sizing:border-box}\n.bcg-overlay .bcg-card{position:relative;width:min(100%,450px);max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);overflow:auto;overscroll-behavior:contain;border:1px solid #dce6f3;border-radius:24px;background:linear-gradient(150deg,#fff,#f4f8fe);box-shadow:0 24px 80px #0d204c45;padding:22px;display:grid;gap:14px;text-align:left}\n.bcg-brand{display:flex;align-items:center;justify-content:center;gap:8px;font-size:clamp(20px,5.5vw,25px);font-weight:850;letter-spacing:-.04em;white-space:nowrap;padding-right:24px}\n.bcg-brand img{width:42px;height:42px;object-fit:contain;display:block}\n.bcg-brand strong{color:#0872db;font-weight:750}\n.bcg-overlay .bcg-close{position:absolute;right:10px;top:10px;border:0;background:#e9eff8;color:#35496c;width:32px;height:32px;min-height:0;border-radius:50%;font-size:22px;line-height:1;cursor:pointer;padding:0}\n.bcg-hero{display:grid;gap:12px}\n.bcg-window{border:1px solid #cddff4;border-radius:15px;overflow:hidden;background:#f2f7ff;display:grid;align-content:start}\n.bcg-window-bar{display:flex;align-items:center;justify-content:center;gap:8px;background:#e1edfb;padding:10px;font-weight:800;font-size:14px;min-height:45px}\n.bcg-window-bar .bcg-app-icon{width:28px;height:28px;font-size:14px}\n.bcg-window-body{min-height:85px;display:flex;justify-content:center;align-items:center;padding:9px}\n.bcg-mic{width:72px;height:72px;background:#dfedff;border-radius:50%;padding:11px}\n.bcg-heading h2{margin:0;color:#112344;font-size:clamp(20px,5.7vw,27px);font-weight:850;letter-spacing:-.04em;line-height:1.3}\n.bcg-heading p{margin:5px 0 0;color:#52647e;font-weight:600;font-size:14px}\n.bcg-examples,.bcg-steps{background:#eaf2fc;border:1px solid #dce9fa;border-radius:15px;padding:12px}\n.bcg-label{font-weight:850;font-size:13px;color:#17294d;margin:0 0 9px}\n.bcg-apps,.bcg-browsers{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;text-align:center}\n.bcg-browsers{grid-template-columns:repeat(3,minmax(0,1fr));margin-top:8px}\n.bcg-app,.bcg-browser{display:grid;justify-items:center;align-content:start;gap:6px;font-size:11px;font-weight:750;line-height:1.35;white-space:normal;min-width:0;overflow-wrap:anywhere}\n.bcg-app-icon{width:40px;height:40px;display:grid;place-items:center;border-radius:11px;flex:none;color:white;font-size:14px;font-weight:850}\n.bcg-brand-icon{display:block;width:40px;height:40px;object-fit:contain;flex:none}\n.bcg-app-icon.other{background:#64748b}\n.bcg-browser{background:#f8fbff;border-radius:10px;padding:7px 2px}\n.bcg-step{display:flex;align-items:center;gap:7px;font-size:14px;font-weight:800}\n.bcg-step-num{display:grid;place-items:center;background:#0879ec;color:white;width:25px;height:25px;border-radius:50%;flex:none;font-size:13px}\n.bcg-arrow{color:#6d93c0;font-size:20px;line-height:1;display:block;margin:3px 0 3px 7px}\n.bcg-note{font-size:12px;color:#536987;margin:8px 0 0;line-height:1.4}\n.bcg-actions{display:grid;gap:8px;align-content:center}\n.bcg-overlay .bcg-copy,.bcg-overlay .bcg-continue{width:100%;min-height:45px;display:flex;align-items:center;justify-content:center;gap:8px;border-radius:11px;cursor:pointer;font:inherit;font-size:14px;font-weight:800;padding:9px 10px;box-shadow:none;text-transform:none;line-height:1.3}\n.bcg-overlay .bcg-copy{color:#fff;border:1px solid #075cce;background:linear-gradient(110deg,#0879f6,#0757d2)}\n.bcg-overlay .bcg-continue{background:white;color:#293d61;border:1px solid #aabfdb}\n.bcg-copy svg{width:20px;height:20px}\n.bcg-status{font-size:12px;font-weight:700;color:#067345;text-align:center}\n.bcg-status:empty{display:none}\n.bcg-url{width:100%;min-height:56px;border:1px solid #9eb8d4;border-radius:8px;padding:8px;font:12px monospace;color:#23364c;background:#fff}\n.bcg-url[hidden]{display:none!important}\n.bcg-card button:focus-visible,.bcg-url:focus-visible{outline:3px solid #13a1ff;outline-offset:3px}\n@media(min-width:740px) and (min-aspect-ratio: 1/1){\n .bcg-overlay .bcg-card{width:min(96%,880px);padding:26px;gap:18px}\n .bcg-hero{grid-template-columns:minmax(190px,.85fr) minmax(0,1.55fr);gap:16px;align-items:stretch}\n .bcg-window-body{min-height:105px;flex:1}.bcg-mic{width:88px;height:88px}\n .bcg-heading h2{font-size:26px}.bcg-heading{display:grid;align-content:center}\n .bcg-examples{margin-top:10px}.bcg-apps{gap:12px}\n .bcg-bottom{display:grid;grid-template-columns:minmax(0,1.8fr) minmax(180px,1fr);gap:16px;align-items:center;background:#eaf2fc;border:1px solid #dce9fa;border-radius:15px;padding:15px}\n .bcg-bottom .bcg-steps{border:0;background:none;padding:0}.bcg-actions{border-left:1px solid #c8d8ee;padding-left:16px}\n .bcg-flow{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.bcg-arrow{transform:rotate(-90deg);margin:0}.bcg-browsers{max-width:270px;margin-left:auto}\n}\n@media(max-width:739px),(max-aspect-ratio: 1/1){.bcg-bottom{display:grid;gap:12px}}\n@media(max-height:540px) and (min-width:740px){.bcg-overlay .bcg-card{padding:15px;gap:10px}.bcg-brand img{width:32px;height:32px}.bcg-window-body{min-height:65px}.bcg-mic{width:60px;height:60px}.bcg-bottom{padding:10px}.bcg-examples{padding:8px}}\n@media(max-width:370px){.bcg-overlay .bcg-card{padding:14px;gap:10px}.bcg-brand{font-size:19px}.bcg-window-body{min-height:62px}.bcg-mic{width:58px;height:58px}}\n";
 const source=app!=='other'?appNames[app]+(reason==='app-link'?'のリンクから開きました':'で開いています'):reason==='embedded'?'アプリの中で開いています':'音声認識の確認';
 overlay.innerHTML='<section class="bcg-card" role="dialog" aria-modal="true" aria-labelledby="bcg-title" aria-describedby="bcg-desc"><button class="bcg-close" type="button" aria-label="閉じる">×</button><div class="bcg-brand"><img src="/assets/login/copeak-logo.png" alt=""><span>Copeak <strong>Classroom</strong></span></div><div class="bcg-hero"><div class="bcg-window"><div class="bcg-window-bar">'+appIcons[app]+'<span>'+source+'</span></div><div class="bcg-window-body">'+mic+'</div></div><div><div class="bcg-heading"><h2 id="bcg-title">ブラウザを変更してください</h2><p id="bcg-desc"></p></div><div class="bcg-examples"><p class="bcg-label">このようなアプリから開いた場合</p><div class="bcg-apps">'+appList+'</div></div></div></div><div class="bcg-bottom"><div class="bcg-steps"><p class="bcg-label">開き方</p><div class="bcg-flow"><div class="bcg-step"><span class="bcg-step-num">1</span>リンクをコピー</div><span class="bcg-arrow" aria-hidden="true">↓</span><div class="bcg-step"><span class="bcg-step-num">2</span>ブラウザに貼り付け</div></div><div class="bcg-browsers">'+browserList+'</div><p class="bcg-note">または「…」→ 外部ブラウザで開く</p><p class="bcg-note bcg-classroom-note" hidden>Classroomにログインし、課題を開き直してください。</p></div><div class="bcg-actions"><button class="bcg-copy" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="8" y="7" width="12" height="14" rx="2"/><path d="M15 7V3H4v14h4"/></svg>リンクをコピー</button><div class="bcg-status" role="status" aria-live="polite"></div><textarea class="bcg-url" readonly hidden aria-label="コピーするリンク"></textarea><button class="bcg-continue" type="button">閉じる（このまま利用）</button></div></div></section>';
 if(reason==='ios-check'){
  overlay.querySelector('#bcg-title').textContent='音声認識を使う前に';
  overlay.querySelector('#bcg-desc').textContent='Google Classroom・Teamsなどのアプリ内で開いている場合は、Safari・Chrome・Edgeで開き直してください。すでに通常のブラウザで開いている方は、そのまま利用できます。';
  overlay.querySelector('.bcg-continue').textContent='通常のブラウザで開いています（続ける）';
 }else if(reason==='app-link'){
  overlay.querySelector('#bcg-title').textContent='音声認識のご案内';
  overlay.querySelector('#bcg-desc').textContent='マイクが反応しない場合は、リンクをコピーしてSafari・Chrome・Edgeで開いてください。';
 }else{
  overlay.querySelector('#bcg-desc').textContent='音声認識が使えない場合があります。';
 }
 if(target.student)overlay.querySelector('.bcg-classroom-note').hidden=false;
 const copy=overlay.querySelector('.bcg-copy'),status=overlay.querySelector('.bcg-status'),field=overlay.querySelector('.bcg-url');
 copy.addEventListener('click',async()=>{const url=target.url;try{await n.clipboard.writeText(url);status.textContent='コピーしました！';field.hidden=true;}catch{field.value=url;field.hidden=false;field.focus();field.select();status.textContent='リンクを長押ししてコピーしてください。';}});
 overlay.querySelector('.bcg-close').addEventListener('click',close);overlay.querySelector('.bcg-continue').addEventListener('click',close);
 overlay.prepend(style);d.body.appendChild(overlay);d.addEventListener('keydown',keys,true);copy.focus({preventScroll:true});return true;
}
function auto(){const env=environment(),target=handoff(w.location.href);if(w.parent!==w&&target.bridge)return; const learnerEntry=target.student||target.url==='https://cc.pic-speak-story.com/';if((env.embedded||env.reason==='app-link'||env.reason==='ios-check'||env.reason==='insecure'||(learnerEntry&&env.reason==='unsupported'))&&!seen())show(env.reason);}
function onSpeechError(code){const env=environment();if(env.reason||code==='service-not-allowed'||code==='unsupported')return show(env.reason||'unsupported');return false;}
w.BrowserCompatibilityGuide={classify,handoff,environment,show:()=>show(environment().reason||'unsupported'),onSpeechError,close};
d.addEventListener('click',e=>{if(e.target.closest?.('[data-browser-guide]')){e.preventDefault();show(environment().reason||'unsupported');}});
if(d.readyState==='loading')d.addEventListener('DOMContentLoaded',auto,{once:true});else auto();
})(typeof window==='undefined'?null:window);
