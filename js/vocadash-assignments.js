import {getClient,demoRole} from './supabase.js';
const VOCADASH='https://vocadash.pic-speak-story.com';
const FIELDS='id,class_id,title,course_id,unit_id,unit_ids,version,word_ids,release_at,due_at,word_count';
const SUMMARY='id,class_id,title,course_id,unit_id,word_count,release_at,due_at';
const $=(tag,text,attrs={})=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;};
const fail=r=>{if(r.error)throw Error(r.error.message);return r.data||[];};
const ROUNDS=4,MARKS=[1,3,5,7,9,11,13,15],DAY=86400000;
function counts(a,marks={},rounds=0,completedAt=null){let meaning=0,complete=0;for(const id of a.word_ids||[]){const mark=marks[id]||0;meaning+=Math.floor((mark+3)/4);complete+=Math.floor((mark+1)/4);}return {meaning,complete,total:(a.word_count||a.word_ids?.length||0)*ROUNDS,rounds,completedAt};}
const summaryCounts=(a,row)=>({meaning:row?.challenge_meaning_count||0,complete:row?.challenge_complete_count||0,total:(a.word_count||0)*ROUNDS,rounds:row?.completed_rounds||0,completedAt:row?.round_completed_at||null});
const nextLabel=c=>c.rounds===ROUNDS?'全語4回合格':'単語別に学習・復習';
const pct=c=>Math.floor(c.complete*100/(c.total||1));
const fmt=d=>new Date(d).toLocaleString('ja-JP');
const role=/\/teacher(?:\.html)?\/?$/.test(location.pathname)?'teacher':'student';
document.addEventListener('DOMContentLoaded',()=>{
 const anchor=role==='teacher'?document.getElementById('newAssignment'):document.getElementById('assignmentList');
 if(!anchor)return;
 const section=role==='teacher'?document.getElementById('vdAssignmentPanel'):$('section',undefined,{class:'paper section vd-classroom-section'});
 if(!section)return;
 section.style.cssText=role==='teacher'?'padding:6px 0;color:#24483a':'padding:18px;margin:16px 0;border:1px solid #b9d5c4;border-radius:16px;background:#fff;color:#24483a';
 const header=$('h2','VocaDash · 語彙課題'),status=$('p','',{role:'status'}),content=$('div'),toggle=$('button',role==='teacher'?'語彙課題の配信・進捗管理':'課題を更新',{type:'button',class:'btn btn-light'});
 section.append(header,toggle,status,content);
 if(role==='teacher'){toggle.textContent='↻ 課題管理を更新';}
 else anchor.closest('.student-roadmap,.section')?.insertAdjacentElement('afterend',section)||anchor.insertAdjacentElement('afterend',section);
 if(demoRole()){status.textContent='ログイン後に利用できます。';toggle.disabled=true;return;}
 const sb=getClient(role);if(!sb){status.textContent='接続設定がありません。';return;}
 let user=null,popup=null,launch=null,selection=null,loading=false,teacherClass='',classSelect=null,pickerHost=null,pickerTimer=null;
 const error=e=>{status.textContent='VocaDash: '+(e?.message||e);};
 const button=(text,fn)=>{const b=$('button',text,{type:'button',class:'btn btn-light'});b.addEventListener('click',fn);return b;};
 async function getUser(){const {data,error}=await sb.auth.getUser();if(error||!data.user)throw Error('ログインしてください。');user=data.user;return user;}
 function closePicker(){clearTimeout(pickerTimer);if(launch?.kind==='pick')launch=null;if(pickerHost){pickerHost.replaceChildren();pickerHost.hidden=true;}}
 function openPicker(){if(!pickerHost)return;closePicker();pickerHost.hidden=false;const nonce=crypto.randomUUID(),url=new URL(VOCADASH+'/');url.searchParams.set('copeakVocabulary','pick');url.searchParams.set('embed','1');url.searchParams.set('origin',location.origin);url.searchParams.set('nonce',nonce);const frame=$('iframe',undefined,{title:'VocaDash 教材選択',sandbox:'allow-scripts allow-same-origin',referrerpolicy:'strict-origin-when-cross-origin'});frame.style.cssText='display:block;width:100%;height:clamp(430px,65vh,640px);border:1px solid #d8e5db;border-radius:14px;background:#f7faf5';const info=$('p','VocaDashの教材を読み込んでいます…',{role:'status'});const close=button('教材選択を閉じる',closePicker);pickerHost.append(close,info,frame);frame.src=url.href;launch={nonce,kind:'pick',source:frame.contentWindow,userId:user?.id,info};pickerTimer=setTimeout(()=>{if(launch?.nonce===nonce)info.textContent='読み込みに時間がかかっています。再表示するかブラウザを更新してください。';},15000);}
 function open(kind,assignment){if(kind==='pick'){openPicker();return;}if(popup&&!popup.closed){popup.focus();status.textContent='先に開いているVocaDashを閉じてください。';return;}const nonce=crypto.randomUUID();const url=new URL(VOCADASH+'/');url.searchParams.set('copeakVocabulary',kind);url.searchParams.set('origin',location.origin);url.searchParams.set('nonce',nonce);popup=window.open(url.href,'_blank');if(!popup){status.textContent='ポップアップを許可してください。';return;}launch={nonce,kind,assignment:null,marks:{},source:popup,userId:user?.id};if(kind==='study'){const l=launch;(async()=>{try{const [a,p]=await Promise.all([sb.from('vocadash_assignments').select(FIELDS).eq('id',assignment.id).single(),sb.from('vocadash_progress').select('marks,review_at,round_completed_at,completed_rounds').eq('assignment_id',assignment.id).eq('student_id',user.id).maybeSingle()]);if(a.error||p.error)throw Error(a.error?.message||p.error?.message);l.assignment=a.data;l.marks=p.data?.marks||{};l.roundCompletedAt=p.data?.round_completed_at||null;l.reviewAt=p.data?.review_at||{};}catch(e){l.error=e.message;error(e);}})();}}
 window.addEventListener('message',async e=>{
  const d=e.data,l=launch;if(e.origin!==VOCADASH||!l||e.source!==l.source||d?.nonce!==l.nonce)return;
  if(l.kind==='pick'&&d.type==='vd-picker-ready'){clearTimeout(pickerTimer);if(l.info)l.info.textContent='コースとユニットを選択してください。';return;}
  if(l.kind==='pick'&&d.type==='vd-picker-close'){closePicker();return;}
  if(d.type==='vd-mission-ready'&&l.kind==='study'){if(l.error)e.source.postMessage({type:'vd-mission-error',nonce:l.nonce,message:l.error},VOCADASH);else if(l.assignment)e.source.postMessage({type:'vd-mission-launch',nonce:l.nonce,assignment:{...l.assignment,marks:l.marks,round_completed_at:l.roundCompletedAt,review_at:l.reviewAt}},VOCADASH);}
  if(d.type==='vd-mission-pick'&&l.kind==='pick'&&role==='teacher'){
   const ack=(ok,message)=>e.source.postMessage({type:'vd-picker-ack',nonce:l.nonce,ok,message},VOCADASH);
   try{const gate=await sb.rpc('vocadash_teacher_unlocked');if(launch!==l)return;if(gate.error||!gate.data){ack(false,'教員認証を再度行ってください。');status.textContent='教員認証を再度行ってください。';return;}
   const p=d.selection;const units=p?.unit_ids??[p?.unit_id];if(!Array.isArray(units)||!units.length||units.length>100||units[0]!==p?.unit_id||new Set(units).size!==units.length||units.some(x=>typeof x!=='string'||!x||x.length>160)){ack(false,'ユニット選択を確認してください。');return;}if(!p||typeof p.title!=='string'||!p.title.trim()||p.title.length>240||typeof p.course_id!=='string'||p.course_id.length>160||typeof p.unit_id!=='string'||p.unit_id.length>160||!/^[0-9a-f]{64}$/.test(p.version)||!Array.isArray(p.word_ids)||!p.word_ids.length||p.word_ids.length>500||new Set(p.word_ids).size!==p.word_ids.length||p.word_ids.some(x=>typeof x!=='string'||!x||x.length>200)){ack(false,'教材情報を確認できませんでした。');return;}
   selection={title:p.title,course_id:p.course_id,unit_id:p.unit_id,unit_ids:units,version:p.version,word_ids:p.word_ids};const label=section.querySelector('[data-vd-selection]');if(label)label.textContent=p.title+' · '+units.length+'ユニット / '+p.word_ids.length+'語';ack(true);closePicker();status.textContent='教材を選択しました。配信クラスと締切を確認してください。';}catch(err){if(launch===l){ack(false,err.message);error(err);}}return;
  }
  if(d.type!=='vd-mission-save'||l.kind!=='study'||role!=='student'||d.assignmentId!==l.assignment?.id||typeof d.request!=='string')return;
  const ack={type:'vd-mission-ack',nonce:l.nonce,request:d.request};
  try{
   if(!d.marks||typeof d.marks!=='object'||Array.isArray(d.marks))throw Error('不正な進捗です。');
   const allowed=new Set(l.assignment.word_ids),entries=Object.entries(d.marks);if(entries.length>allowed.size||entries.some(([k,v])=>!allowed.has(k)||!MARKS.includes(v)))throw Error('不正な進捗です。');
   const current=await getUser();if(current.id!==l.userId)throw Error('ログインが変更されました。');
   const result=await sb.rpc('vocadash_save_progress',{p_assignment_id:l.assignment.id,p_marks:d.marks});if(result.error)throw Error(result.error.message);
   l.marks=result.data.marks;l.roundCompletedAt=result.data.round_completed_at;l.reviewAt=result.data.review_at||{};e.source.postMessage({...ack,ok:true,marks:l.marks,round_completed_at:l.roundCompletedAt,review_at:l.reviewAt},VOCADASH);status.textContent='VocaDashの進捗を保存しました。';renderStudentRow(l.assignment,counts(l.assignment,l.marks,result.data.completed_rounds,l.roundCompletedAt));
  }catch(err){e.source.postMessage({...ack,ok:false},VOCADASH);error(err);}
 });
 function renderStudentRow(a,c){const node=Array.from(content.querySelectorAll('[data-vd-id]')).find(n=>n.dataset.vdId===a.id);if(!node)return;node.querySelector('[data-vd-progress]').textContent='チャレンジ '+c.rounds+'/4回 · 累計 意味 '+c.meaning+'/'+c.total+' · 音読100% '+c.complete+'/'+c.total+' · 進捗 '+pct(c)+'% · '+nextLabel(c);node.querySelector('progress').value=c.complete;}
 async function student(){
  const u=await getUser();const assignments=fail(await sb.from('vocadash_assignments').select(SUMMARY).order('due_at',{ascending:false}).limit(200));const rows=assignments.length?fail(await sb.from('vocadash_progress').select('assignment_id,challenge_meaning_count,challenge_complete_count,completed_rounds,round_completed_at').eq('student_id',u.id).in('assignment_id',assignments.map(a=>a.id))):[];
  const map=new Map(rows.map(r=>[r.assignment_id,r]));content.replaceChildren();if(!assignments.length)content.append($('p','現在の語彙課題はありません。'));
  for(const a of assignments){const c=summaryCounts(a,map.get(a.id));const article=$('article',undefined,{'data-vd-id':a.id});article.style.cssText='padding:12px;border-top:1px solid #d5e5d9';const p=$('p','',{'data-vd-progress':''}),progress=$('progress',undefined,{max:c.total,value:c.complete});progress.style.width='100%';article.append($('h3',a.title),$('small','締切 '+fmt(a.due_at)),p,progress,button(c.complete===c.total?'結果を見る':'学習開始・続き',()=>open('study',a)));content.append(article);renderStudentRow(a,c);}
  status.textContent='';
 }
 async function teacher(){
  closePicker();await getUser();
  const allowed=await sb.rpc('vocadash_teacher_unlocked');if(allowed.error)throw Error(allowed.error.message);
  if(!allowed.data){content.replaceChildren();const form=$('form',undefined,{class:'vd-unlock-form'}),input=$('input',undefined,{class:'input',type:'password',inputmode:'numeric',maxlength:'4',autocomplete:'off',required:'required',placeholder:'教員用パスワード'}),submit=$('button','解除',{type:'submit',class:'btn btn-light'});form.append($('p','語彙課題の設定・配信はパスワードを知っている承認済み教員のみ利用できます。'),input,submit);content.append(form);form.addEventListener('submit',async e=>{e.preventDefault();submit.disabled=true;try{const pin=input.value;input.value='';const result=await sb.rpc('vocadash_unlock_teacher',{p_pin:pin});if(result.error)throw Error(result.error.message);if(!result.data){status.textContent='認証できません。入力内容を確認してください。5回失敗すると15分間制限されます。';return;}status.textContent='';await teacher();}catch(e){error(e)}finally{submit.disabled=false;}});return;}
  const classes=fail(await sb.from('classes').select('id,name').order('name').limit(200));content.replaceChildren();
  if(!classes.length){status.textContent='対象クラスがありません。';return;}
  classSelect=$('select');for(const c of classes)classSelect.append($('option',c.name,{value:c.id}));teacherClass=classes.some(c=>c.id===teacherClass)?teacherClass:classes.some(c=>c.id===localStorage.getItem('copeak_teacher_class_id'))?localStorage.getItem('copeak_teacher_class_id'):classes[0].id;classSelect.value=teacherClass;
  const selected=$('p',selection?selection.title+' · '+(selection.unit_ids?.length||1)+'ユニット / '+selection.word_ids.length+'語':'教材未選択',{'data-vd-selection':''}),due=$('input',undefined,{type:'datetime-local',required:'required'}),title=$('input',undefined,{type:'text',placeholder:'課題名（任意）',maxlength:240}),results=$('div');
  const publish=button('課題を配信',async()=>{if(!selection){status.textContent='教材を選択してください。';return;}const date=new Date(due.value);if(!Number.isFinite(+date)||date.getTime()<=Date.now()){status.textContent='未来の締切を指定してください。';return;}publish.disabled=true;try{const gate=await sb.rpc('vocadash_teacher_unlocked');if(gate.error||!gate.data){await teacher();throw Error('認証の有効期限が切れました。再度解除してください。');}fail(await sb.from('vocadash_assignments').insert({...selection,class_id:classSelect.value,title:title.value.trim()||selection.title,due_at:date.toISOString()}));selection=null;selected.textContent='教材未選択';status.textContent='課題を配信しました。';await dashboard();}catch(e){error(e)}finally{publish.disabled=false;}});
  const form=$('div',undefined,{class:'psw-control-row vd-publish-form'});classSelect.classList.add('input');due.classList.add('input');title.classList.add('input');const field=(name,control)=>{const label=$('label',name);label.append(control);return label;};publish.className='btn btn-primary';form.append(field('配信クラス',classSelect),field('課題名',title),field('締切',due),publish);
  pickerHost=$('div',undefined,{class:'vd-inline-picker'});pickerHost.style.cssText='margin:12px 0 18px;min-width:0';pickerHost.hidden=true;const chosen=$('div');chosen.style.cssText='display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px;background:#f1f7f3;border:1px solid #dce9df;border-radius:12px';chosen.append(button('VocaDash教材を選ぶ・変更',()=>open('pick')),selected);selected.style.margin='0';selected.style.fontWeight='700';content.append($('p','単語ごとに4回の学習・音読チャレンジ。復習間隔は2分・5分・15分。締切は自由に設定できます。'),chosen,pickerHost,form,button('進捗を更新',()=>dashboard().catch(error)),results);if(!selection)openPicker();
  let generation=0;
  async function dashboard(){const run=++generation,cls=classSelect.value;teacherClass=cls;results.replaceChildren($('p','読み込み中…'));
   const [assignments,members]=await Promise.all([sb.from('vocadash_assignments').select(SUMMARY).eq('class_id',cls).order('due_at',{ascending:false}).limit(100),sb.from('class_members').select('student_id,profiles(display_name)').eq('class_id',cls).limit(1000)]).then(rs=>rs.map(fail));
   if(run!==generation)return;results.replaceChildren();if(!assignments.length){results.append($('p','配信済み語彙課題はありません。'));return;}
   const picker=$('select'),report=$('div');for(const a of assignments)picker.append($('option',a.title+' · '+a.word_count+'語',{value:a.id}));results.append($('label','確認する課題'),picker,report);
   let reportRun=0;
   async function reportAssignment(){const step=++reportRun,a=assignments.find(x=>x.id===picker.value);if(!a)return;report.replaceChildren($('p','進捗を取得しています…'));const rows=fail(await sb.from('vocadash_progress').select('student_id,challenge_meaning_count,challenge_complete_count,completed_rounds,round_completed_at,updated_at').eq('assignment_id',a.id).limit(1000));if(run!==generation||step!==reportRun)return;const lookup=new Map(rows.map(r=>[r.student_id,r]));let completed=0,started=0;const table=$('table');table.style.width='100%';const head=$('tr');for(const h of ['生徒','全語到達回数','累計 意味','累計 音読100%','進捗率','状態','最終更新'])head.append($('th',h));table.append(head);
    for(const m of members){const row=lookup.get(m.student_id),c=summaryCounts(a,row);if(c.complete===c.total)completed++;if(c.meaning>0)started++;const tr=$('tr');for(const v of [m.profiles?.display_name||'登録生徒',c.rounds+'/4',c.meaning+'/'+c.total,c.complete+'/'+c.total,pct(c)+'%',nextLabel(c),row?fmt(row.updated_at):'未着手'])tr.append($('td',v));table.append(tr);}
    report.replaceChildren($('h3',a.title+' · 全員 '+members.length+'人 / 着手 '+started+' / 完了 '+completed),$('p','締切 '+fmt(a.due_at)),table);if(members.length===1000||rows.length===1000)report.append($('p','表示上限に達しました。'));
   }picker.addEventListener('change',()=>reportAssignment().catch(error));await reportAssignment();
  }
  classSelect.addEventListener('change',()=>dashboard().catch(error));await dashboard();status.textContent='';
 }
 async function refresh(){if(loading)return;loading=true;toggle.disabled=true;try{await (role==='teacher'?teacher():student());}catch(e){error(e)}finally{loading=false;toggle.disabled=false;}}
 toggle.addEventListener('click',refresh);if(role==='student')void refresh();else{let opened=false;section.addEventListener('vd:open',()=>{if(!opened){opened=true;void refresh();}});if(!section.classList.contains('psw-hidden')){opened=true;void refresh();}}
});
