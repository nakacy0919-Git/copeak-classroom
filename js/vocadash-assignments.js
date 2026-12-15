import * as classroomAuth from './supabase.js';
const {getClient,demoRole}=classroomAuth;
const getVerifiedUser=classroomAuth.getVerifiedUser||(client=>client.auth.getUser());
import {readStudentVocabulary,createVocabularyRefreshGate} from './vocadash-student-refresh.mjs';
import {createVocaDashWizard,prepareCompletionSound} from './vocadash-wizard.js?v=20261210';
import {validateDeliveryStep} from './vocadash-wizard-state.mjs?v=20261210';
import {rosterRows,targetMembers,averageAccuracy,accuracyLabel} from './vocadash-grade-metrics.mjs?v=20261210-dashboard';
import {dashboardRows,renderProgressDashboard} from './vocadash-progress-dashboard.mjs?v=20261211-compact';
const VOCADASH='https://vocadash.pic-speak-story.com';
const FIELDS='id,class_id,title,course_id,unit_id,unit_ids,version,word_ids,target_student_ids,release_at,due_at,word_count,reading_pass_percent,quiz_mode';
const SUMMARY='id,class_id,title,course_id,unit_id,word_count,target_student_ids,release_at,due_at,reading_pass_percent,quiz_mode';
const $=(tag,text,attrs={})=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;};
const fail=r=>{if(r.error)throw Error(r.error.message);return r.data||[];};
// Only a noncredential, assignment-bound pseudonymous scope is shared for tab-local recovery.
async function syncScope(uid,a){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['vd-sync-v1',uid,a.id,a.version])));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');}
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
 if(role==='teacher'){toggle.textContent='↻ 課題管理を更新';section.classList.add('vd-admin-dashboard');const hero=$('div',undefined,{class:'vd-admin-hero'}),copy=$('div');copy.append(header,$('p','VocaDashの課題の作成・管理と、課題ごとの学習進捗を確認できます。'));hero.append(copy,toggle);section.prepend(hero);}
 else{section.id='vdStudentSection';content.id='vdStudentList';anchor.closest('.student-roadmap,.section')?.insertAdjacentElement('afterend',section)||anchor.insertAdjacentElement('afterend',section);}
 if(demoRole()){status.textContent='ログイン後に利用できます。';toggle.disabled=true;return;}
 const sb=getClient(role);if(!sb){status.textContent='接続設定がありません。';return;}
 let user=null,popup=null,launch=null,selection=null,loading=false,teacherClass='',classSelect=null,pickerHost=null,pickerTimer=null,wizard=null;
 let studentGate=null,observedStudentId=undefined;
 const error=e=>{const message='VocaDash: '+(e?.message||e);status.textContent=message;if(wizard?.isOpen())wizard.message(message,true);};
 const button=(text,fn)=>{const b=$('button',text,{type:'button',class:'btn btn-light'});b.addEventListener('click',fn);return b;};
 async function getUser(shared=false){const {data,error}=await (shared?getVerifiedUser(sb):sb.auth.getUser());if(error||!data.user)throw Error('ログインしてください。');user=data.user;return user;}
 function closePicker(){clearTimeout(pickerTimer);if(launch?.kind==='pick')launch=null;if(pickerHost){pickerHost.replaceChildren();pickerHost.hidden=true;}}
 function openPicker(){if(!pickerHost)return;closePicker();pickerHost.hidden=false;const nonce=crypto.randomUUID(),url=new URL(VOCADASH+'/');url.searchParams.set('copeakVocabulary','pick');url.searchParams.set('embed','1');url.searchParams.set('origin',location.origin);url.searchParams.set('nonce',nonce);const frame=$('iframe',undefined,{title:'VocaDash 教材選択',sandbox:'allow-scripts allow-same-origin',referrerpolicy:'strict-origin-when-cross-origin'});frame.style.cssText='display:block;width:100%;height:clamp(460px,78vh,760px);box-sizing:border-box;max-width:100%;border:1px solid #d8e5db;border-radius:12px;background:#f7faf5';const info=$('p','VocaDashの教材を読み込んでいます…',{role:'status'});const close=button('教材選択を閉じる',()=>{closePicker();wizard?.message('教材選択を閉じました。「教材を選ぶ」から再開できます。');});close.classList.add('vd-picker-close');pickerHost.append(close,info,frame);frame.src=url.href;launch={nonce,kind:'pick',source:frame.contentWindow,userId:user?.id,info};pickerTimer=setTimeout(()=>{if(launch?.nonce===nonce)info.textContent='読み込みに時間がかかっています。再表示するかブラウザを更新してください。';},15000);}
 function open(kind,assignment){if(kind==='pick'){openPicker();return;}if(popup&&!popup.closed){popup.focus();status.textContent='先に開いているVocaDashを閉じてください。';return;}const nonce=crypto.randomUUID();const url=new URL(VOCADASH+'/');url.searchParams.set('copeakVocabulary',kind);url.searchParams.set('origin',location.origin);url.searchParams.set('nonce',nonce);popup=window.open(url.href,'_blank');if(!popup){status.textContent='ポップアップを許可してください。';return;}launch={nonce,kind,assignment:null,marks:{},source:popup,userId:user?.id};if(kind==='study'){const l=launch;(async()=>{try{const [a,p]=await Promise.all([sb.from('vocadash_assignments').select(FIELDS).eq('id',assignment.id).single(),sb.from('vocadash_progress').select('marks,review_at,round_completed_at,completed_rounds').eq('assignment_id',assignment.id).eq('student_id',user.id).maybeSingle()]);if(a.error||p.error)throw Error(a.error?.message||p.error?.message);if(launch!==l)return;const current=await getUser();if(current.id!==l.userId)throw Error('ログインが変更されました。');l.syncScope=await syncScope(l.userId,a.data);l.assignment=a.data;l.marks=p.data?.marks||{};l.roundCompletedAt=p.data?.round_completed_at||null;l.reviewAt=p.data?.review_at||{};}catch(e){l.error=e.message;error(e);}})();}}
 window.addEventListener('message',async e=>{
  const d=e.data,l=launch;if(e.origin!==VOCADASH||!l||e.source!==l.source||d?.nonce!==l.nonce)return;
  if(l.kind==='pick'&&d.type==='vd-picker-ready'){clearTimeout(pickerTimer);if(l.info)l.info.textContent='コースとユニットを選択してください。';return;}
  if(l.kind==='pick'&&d.type==='vd-picker-close'){closePicker();wizard?.message('教材を選ぶボタンから再開できます。');return;}
  if(d.type==='vd-mission-ready'&&l.kind==='study'){if(l.error)e.source.postMessage({type:'vd-mission-error',nonce:l.nonce,message:l.error},VOCADASH);else if(l.assignment)e.source.postMessage({type:'vd-mission-launch',nonce:l.nonce,assignment:{...l.assignment,sync_scope:l.syncScope,marks:l.marks,round_completed_at:l.roundCompletedAt,review_at:l.reviewAt}},VOCADASH);}
  if(d.type==='vd-mission-pick'&&l.kind==='pick'&&role==='teacher'){
   const ack=(ok,message)=>e.source.postMessage({type:'vd-picker-ack',nonce:l.nonce,ok,message},VOCADASH);
   try{const gate=await sb.rpc('vocadash_teacher_unlocked');if(launch!==l)return;if(gate.error||!gate.data){ack(false,'教員認証を再度行ってください。');status.textContent='教員認証を再度行ってください。';wizard?.message(status.textContent,true);return;}
   const p=d.selection;const units=p?.unit_ids??[p?.unit_id];if(!Array.isArray(units)||!units.length||units.length>100||units[0]!==p?.unit_id||new Set(units).size!==units.length||units.some(x=>typeof x!=='string'||!x||x.length>160)){ack(false,'ユニット選択を確認してください。');return;}if(!p||typeof p.title!=='string'||!p.title.trim()||p.title.length>240||typeof p.course_id!=='string'||p.course_id.length>160||typeof p.unit_id!=='string'||p.unit_id.length>160||!/^[0-9a-f]{64}$/.test(p.version)||!Array.isArray(p.word_ids)||!p.word_ids.length||p.word_ids.length>500||new Set(p.word_ids).size!==p.word_ids.length||p.word_ids.some(x=>typeof x!=='string'||!x||x.length>200)){ack(false,'教材情報を確認できませんでした。');return;}
   selection={title:p.title,course_id:p.course_id,unit_id:p.unit_id,unit_ids:units,version:p.version,word_ids:p.word_ids};const label=wizard?.dialog.querySelector('[data-vd-selection]')||section.querySelector('[data-vd-selection]');if(label)label.textContent=p.title+' · '+units.length+'ユニット / '+p.word_ids.length+'語';ack(true);closePicker();status.textContent='教材を選択しました。';wizard?.selected();}catch(err){if(launch===l){ack(false,err.message);error(err);}}return;
  }
  if(d.type!=='vd-mission-save'||l.kind!=='study'||role!=='student'||d.assignmentId!==l.assignment?.id||typeof d.request!=='string'||!/^[0-9a-f-]{36}$/i.test(d.request))return;
  const ack={type:'vd-mission-ack',nonce:l.nonce,request:d.request};
  if(l.saving){e.source.postMessage({...ack,ok:false,message:'保存処理中です。'},VOCADASH);return;}l.saving=true;
  try{
   if(!d.marks||typeof d.marks!=='object'||Array.isArray(d.marks))throw Error('不正な進捗です。');
   const allowed=new Set(l.assignment.word_ids),entries=Object.entries(d.marks);if(entries.length>allowed.size||entries.some(([k,v])=>!allowed.has(k)||!MARKS.includes(v)))throw Error('不正な進捗です。');
   const current=await getUser();if(current.id!==l.userId)throw Error('ログインが変更されました。');
   const a=d.accuracy;let result;if(a){if(typeof a.session!=='string'||!/^[0-9a-f-]{36}$/i.test(a.session)||!Number.isInteger(a.count)||!Number.isInteger(a.sum)||a.count<0||a.count>100000||a.sum<0||a.sum>a.count*100)throw Error('不正な音読結果です。');result=await sb.rpc('vocadash_save_progress_accuracy',{p_assignment_id:l.assignment.id,p_marks:d.marks,p_session:a.session,p_attempts:a.count,p_sum:a.sum});}else result=await sb.rpc('vocadash_save_progress',{p_assignment_id:l.assignment.id,p_marks:d.marks});if(result.error)throw Error(result.error.message);
   l.marks=result.data.marks;l.roundCompletedAt=result.data.round_completed_at;l.reviewAt=result.data.review_at||{};e.source.postMessage({...ack,ok:true,marks:l.marks,round_completed_at:l.roundCompletedAt,review_at:l.reviewAt},VOCADASH);if(launch===l&&user?.id===l.userId&&(observedStudentId===undefined||observedStudentId===l.userId)){studentGate?.invalidate();status.textContent='VocaDashの進捗を保存しました。';renderStudentRow(l.assignment,counts(l.assignment,l.marks,result.data.completed_rounds,l.roundCompletedAt));}
  }catch(err){e.source.postMessage({...ack,ok:false,message:err.message},VOCADASH);error(err);}finally{l.saving=false;}
 });
 function renderStudentRow(a,c){const node=Array.from(content.querySelectorAll('[data-vd-id]')).find(n=>n.dataset.vdId===a.id);if(!node)return;const done=c.total>0&&c.complete===c.total,expired=Date.now()>Date.parse(a.due_at);node.dataset.status=done?'done':expired?'late':'todo';node.dataset.progress=String(pct(c));node.dataset.meaning=String(c.meaning);node.dataset.complete=String(c.complete);node.dataset.total=String(c.total);node.dataset.rounds=String(c.rounds);node.dataset.passPercent=String(a.reading_pass_percent||100);node.dataset.quizMode=a.quiz_mode||'classic';node.querySelector('[data-vd-progress]').textContent='語彙 '+c.meaning+'/'+c.total+' · 音読 '+c.complete+'/'+c.total+' · '+pct(c)+'%';node.querySelector('progress').value=c.complete;const start=node.querySelector('.vd-challenge');start.textContent=done?'成果を見る':expired?'締切済み':'VocaDashで学習する →';start.disabled=expired&&!done;}
 async function student(isCurrent){
  const {data,error:authError}=await getVerifiedUser(sb);
  if(!isCurrent())return;
  const u=data?.user;
  if(authError||!u)throw Error('ログインしてください。');
  if(observedStudentId!==undefined&&observedStudentId!==u.id)return;
  const {assignments,rows}=await readStudentVocabulary(sb,u.id,SUMMARY);
  if(!isCurrent()||(observedStudentId!==undefined&&observedStudentId!==u.id))return;
  user=u;
  const map=new Map(rows.map(r=>[r.assignment_id,r]));content.replaceChildren();if(!assignments.length)content.append($('p','現在の語彙課題はありません。'));
  for(const a of assignments){const c=summaryCounts(a,map.get(a.id));const article=$('article',undefined,{'data-vd-id':a.id,class:'vd-student-card','data-due-ms':String(Date.parse(a.due_at)),'data-word-count':String(a.word_count)});article.style.cssText='padding:12px;border:1px solid #d5e5d9;border-radius:12px;margin:8px 0';const p=$('p','',{'data-vd-progress':''}),progress=$('progress',undefined,{max:c.total,value:c.complete});progress.style.width='100%';const start=button('VocaDashで学習する →',()=>open('study',a));start.classList.add('vd-challenge');article.append($('h3',a.title),$('small','締切 '+fmt(a.due_at)),p,progress,start);content.append(article);renderStudentRow(a,c);}
  status.textContent='';
 }
 async function teacher(){
  closePicker();wizard?.destroy();wizard=null;section.querySelector('.vd-wizard-summarybar')?.remove();await getUser();
  const allowed=await sb.rpc('vocadash_teacher_unlocked');if(allowed.error)throw Error(allowed.error.message);
  if(!allowed.data){content.replaceChildren();const form=$('form',undefined,{class:'vd-unlock-form'}),input=$('input',undefined,{class:'input',type:'password',inputmode:'numeric',maxlength:'4',autocomplete:'off',required:'required',placeholder:'教員用パスワード'}),submit=$('button','解除',{type:'submit',class:'btn btn-light'});form.append($('p','語彙課題の設定・配信はパスワードを知っている承認済み教員のみ利用できます。'),input,submit);content.append(form);form.addEventListener('submit',async e=>{e.preventDefault();submit.disabled=true;try{const pin=input.value;input.value='';const result=await sb.rpc('vocadash_unlock_teacher',{p_pin:pin});if(result.error)throw Error(result.error.message);if(!result.data){status.textContent='認証できません。入力内容を確認してください。5回失敗すると15分間制限されます。';return;}status.textContent='';await teacher();}catch(e){error(e)}finally{submit.disabled=false;}});return;}
  const classes=fail(await sb.from('classes').select('id,name').order('name').limit(200));content.replaceChildren();
  if(!classes.length){status.textContent='対象クラスがありません。';return;}
  classSelect=$('select');for(const c of classes)classSelect.append($('option',c.name,{value:c.id}));teacherClass=classes.some(c=>c.id===teacherClass)?teacherClass:classes.some(c=>c.id===localStorage.getItem('copeak_teacher_class_id'))?localStorage.getItem('copeak_teacher_class_id'):classes[0].id;classSelect.value=teacherClass;
  const selected=$('p',selection?selection.title+' · '+(selection.unit_ids?.length||1)+'ユニット / '+selection.word_ids.length+'語':'教材未選択',{'data-vd-selection':''}),due=$('input',undefined,{type:'datetime-local',required:'required'}),title=$('input',undefined,{type:'text',placeholder:'課題名（任意）',maxlength:240}),results=$('div');
  const field=(name,control)=>{const label=$('label',name,{class:'vd-wizard-field'});label.append(control);return label;};classSelect.classList.add('input');due.classList.add('input');title.classList.add('input');
  const scope=$('select',undefined,{class:'input','aria-label':'配信対象'});scope.append($('option','クラス全員',{value:'all'}),$('option','個別・複数の生徒',{value:'individual'}));const recipient=$('div',undefined,{class:'vd-recipient-panel'});recipient.hidden=true;recipient.style.cssText='border:1px solid #dbe7df;border-radius:12px;background:#f7faf8;padding:12px;margin:10px 0 14px';const chosenStudents=new Set();let eligibleStudents=new Set(),studentLabels=new Map(),rosterReady=false,rosterRun=0;
  async function renderRecipients(){const run=++rosterRun;chosenStudents.clear();eligibleStudents=new Set();studentLabels=new Map();rosterReady=false;recipient.hidden=scope.value!=='individual';recipient.replaceChildren();if(recipient.hidden)return;recipient.append($('p','登録済み生徒を読み込んでいます…'));try{const cls=classSelect.value;const [members,roster]=await Promise.all([sb.from('class_members').select('student_id,profiles(display_name)').eq('class_id',cls).order('student_id').limit(1000),sb.from('class_roster').select('linked_student_id,display_name,student_number').eq('class_id',cls).order('id').limit(1000)]).then(rs=>rs.map(fail));if(run!==rosterRun||cls!==classSelect.value)return;const list=rosterRows(members,roster,[],0);eligibleStudents=new Set(list.map(r=>r.id));studentLabels=new Map(list.map(r=>[r.id,(r.number?r.number+' · ':'')+r.name]));rosterReady=true;const heading=$('strong','配信する生徒を選択'),count=$('p','0人選択中',{role:'status'}),search=$('input',undefined,{class:'input',type:'search',placeholder:'氏名・出席番号で検索','aria-label':'配信対象を検索'}),items=$('div');items.className='vd-wizard-roster';const update=()=>{count.textContent=chosenStudents.size+'人選択中';};const norm=x=>String(x??'').normalize('NFKC').toLowerCase();function draw(){const q=norm(search.value.trim());items.replaceChildren();const filtered=list.filter(r=>norm(r.number+' '+r.name).includes(q));for(const row of filtered){const label=$('label');label.style.cssText='display:flex;align-items:center;gap:8px;border:1px solid #dbe6dd;background:#fff;border-radius:8px;padding:8px;cursor:pointer;min-width:0';const check=$('input',undefined,{type:'checkbox'});check.checked=chosenStudents.has(row.id);check.addEventListener('change',()=>{if(check.checked)chosenStudents.add(row.id);else chosenStudents.delete(row.id);update();});label.append(check,$('span',(row.number?row.number+' · ':'')+row.name));items.append(label);}if(!filtered.length)items.append($('p','該当する登録済み生徒がいません。'));}search.addEventListener('input',draw);const buttons=$('div');buttons.style.cssText='display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0';buttons.append(search,button('表示中を全選択',()=>{const q=norm(search.value.trim());for(const row of list)if(norm(row.number+' '+row.name).includes(q))chosenStudents.add(row.id);draw();update();}),button('全解除',()=>{chosenStudents.clear();draw();update();}));recipient.replaceChildren(heading,count,buttons,items,$('small','Classroomに参加済みの生徒のみ選択できます。'));draw();if(members.length===1000||roster.length===1000)recipient.append($('p','名簿の表示上限に達しました。'));}catch(e){if(run===rosterRun){recipient.replaceChildren($('p','生徒の取得に失敗しました。'),button('再読み込み',()=>void renderRecipients()));error(e);}}}
  scope.addEventListener('change',()=>void renderRecipients());
  pickerHost=$('div',undefined,{class:'vd-inline-picker'});pickerHost.hidden=true;
  const material=$('div',undefined,{class:'vd-wizard-material'});selected.className='vd-wizard-selection';material.append(selected,button('教材を選ぶ・変更',()=>open('pick')),pickerHost);
  const audience=$('div',undefined,{class:'vd-wizard-audience'});audience.append(field('配信クラス',classSelect),field('配信対象',scope),recipient);
  const threshold=$('select',undefined,{class:'input','aria-label':'音読合格基準'});for(let n=100;n>=50;n-=5)threshold.append($('option',n+'%',{value:String(n)}));const quizMode=$('select',undefined,{class:'input','aria-label':'語彙問題形式'});quizMode.append($('option','多形式（穴埋め・意味・和訳・リスニング）',{value:'mixed'}),$('option','従来型（穴埋め中心）',{value:'classic'}));const details=$('div',undefined,{class:'vd-wizard-details'});details.append(field('課題名（任意）',title),field('締切',due),field('音読合格基準',threshold),field('語彙問題形式',quizMode),$('p','4回のチャレンジで語彙問題と例文音読を両方クリアします。音読の基準は音声認識一致率です。'));
  const reportClass=classSelect.cloneNode(true);reportClass.value=classSelect.value;reportClass.classList.add('input');
  const newButton=button('＋ 新しいVocaDash課題',()=>{if(wizard.isOpen())return;selection=null;selected.textContent='教材未選択';title.value='';due.value='';threshold.value='100';quizMode.value='mixed';classSelect.value=reportClass.value;scope.value='all';void renderRecipients();wizard.open();openPicker();});newButton.className='btn btn-primary vd-new-assignment';
  const summary=$('div',undefined,{class:'vd-wizard-summarybar'});summary.append(newButton);section.querySelector('.vd-admin-hero').append(summary);
  const reportControls=$('div',undefined,{class:'vd-report-controls'});reportControls.append(field('進捗を確認するクラス',reportClass),button('進捗を更新',()=>dashboard().catch(error)));
  content.append(results);
  function state(){return {selection,scope:scope.value,targets:[...chosenStudents],rosterReady,eligible:eligibleStudents,due:due.value,now:Date.now(),classId:classSelect.value};}
  function deliverySummary(){return [['教材',selection?.title||'未選択'],['学習範囲',(selection?.unit_ids?.length||1)+'ユニット / '+(selection?.word_ids?.length||0)+'語 × 4回'],['配信クラス',classSelect.selectedOptions[0]?.textContent||''],['配信対象',scope.value==='all'?'クラス全員':chosenStudents.size+'人（'+[...chosenStudents].map(id=>studentLabels.get(id)||'登録生徒').join('、')+'）'],['課題名',title.value.trim()||selection?.title||''],['締切',fmt(due.value)],['音読合格基準',threshold.value+'%'],['問題形式',quizMode.selectedOptions[0].textContent]];}
  let publishing=false;
  wizard=createVocaDashWizard({material,audience,details,validate:step=>validateDeliveryStep(step,state()),summary:deliverySummary,onClose:()=>closePicker(),onPublish:async()=>{
   if(publishing)return;const invalid=validateDeliveryStep(3,state());if(invalid){wizard.message(invalid,true);return;}
   const date=new Date(due.value),targets=scope.value==='individual'?[...chosenStudents]:null,cls=classSelect.value,receipt=deliverySummary(),sound=prepareCompletionSound();
   publishing=true;wizard.busy(true);let saved=false;try{
    const gate=await sb.rpc('vocadash_teacher_unlocked');if(gate.error||!gate.data)throw Error('教員認証の有効期限が切れました。閉じて課題管理を更新し、再認証してください。');
    fail(await sb.from('vocadash_assignments').insert({...selection,class_id:cls,target_student_ids:targets,reading_pass_percent:Number(threshold.value),quiz_mode:quizMode.value,title:title.value.trim()||selection.title,due_at:date.toISOString()}));
    saved=true;selection=null;selected.textContent='教材未選択';reportClass.value=cls;status.textContent='課題を配信しました。';wizard.success(receipt);sound.play();
   }catch(e){error(e);sound.close();}finally{publishing=false;wizard.busy(false);}
   if(saved){try{await dashboard();}catch(e){status.textContent='課題は配信済みです。進捗の取得に失敗しました。更新してください。';}}
  }});
  reportClass.addEventListener('change',()=>dashboard().catch(error));
  let generation=0,selectedReport='';const reportPreferences={};
  async function gate(){const r=await sb.rpc('vocadash_teacher_unlocked');if(r.error||!r.data)throw Error('教員認証を再度行ってください。');}
  function editAssignment(a,started){
   const dialog=$('dialog',undefined,{class:'vd-admin-edit'}),form=$('form'),heading=$('h3','課題を編集'),name=$('input',undefined,{type:'text',required:'',maxlength:'240',class:'input'}),deadline=$('input',undefined,{type:'datetime-local',required:'',class:'input'}),pass=$('select',undefined,{class:'input'}),mode=$('select',undefined,{class:'input'}),message=$('p','',{role:'status'});name.value=a.title;const d=new Date(a.due_at);deadline.value=new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);for(let n=100;n>=50;n-=5)pass.append($('option',n+'%',{value:String(n)}));pass.value=String(a.reading_pass_percent||100);mode.append($('option','多形式',{value:'mixed'}),$('option','従来型',{value:'classic'}));mode.value=a.quiz_mode||'classic';pass.disabled=mode.disabled=started;
   const cancel=button('キャンセル',()=>dialog.close()),submit=$('button','変更を保存',{type:'submit',class:'btn btn-primary'}),actions=$('div',undefined,{class:'vd-admin-actions'});actions.append(cancel,submit);form.append(heading,field('課題名',name),field('締切',deadline),field('音読合格基準',pass),field('問題形式',mode),$('p',started?'学習開始済みのため、課題名と締切のみ変更できます。':'教材・配信対象の変更は新規配信で行ってください。'),message,actions);dialog.append(form);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());dialog.addEventListener('cancel',e=>{if(submit.disabled)e.preventDefault()});
   form.addEventListener('submit',async e=>{e.preventDefault();submit.disabled=cancel.disabled=true;try{await gate();const due=new Date(deadline.value);if(!name.value.trim()||!Number.isFinite(+due)||+due<=Date.parse(a.release_at))throw Error('課題名と締切を確認してください。');const patch={title:name.value.trim(),due_at:due.toISOString()};if(!started){patch.reading_pass_percent=Number(pass.value);patch.quiz_mode=mode.value;}const updated=fail(await sb.from('vocadash_assignments').update(patch).eq('id',a.id).select('id'));if(updated.length!==1)throw Error('変更権限がありません。');dialog.close();status.textContent='課題を更新しました。';await dashboard();}catch(e){message.textContent=e.message;}finally{submit.disabled=cancel.disabled=false;}});dialog.showModal();
  }
  async function removeAssignment(a){if(!confirm('「'+a.title+'」を削除しますか？\\n生徒の学習進捗も削除されます。この操作は取り消せません。'))return;try{await gate();const removed=fail(await sb.from('vocadash_assignments').delete().eq('id',a.id).select('id'));if(removed.length!==1)throw Error('削除権限がありません。');status.textContent='課題を削除しました。';await dashboard();}catch(e){error(e);}}
  async function dashboard(){const run=++generation,cls=reportClass.value;teacherClass=cls;results.replaceChildren($('p','読み込み中…'));
   const [assignments,members,roster]=await Promise.all([sb.from('vocadash_assignments').select(SUMMARY).eq('class_id',cls).order('due_at',{ascending:false}).limit(100),sb.from('class_members').select('student_id,profiles(display_name)').eq('class_id',cls).limit(1000),sb.from('class_roster').select('linked_student_id,student_number,display_name').eq('class_id',cls).limit(1000)]).then(rs=>rs.map(fail));
   if(run!==generation)return;const rows=[];if(assignments.length){for(let offset=0;;offset+=500){const page=fail(await sb.from('vocadash_progress').select('assignment_id,student_id,challenge_meaning_count,challenge_complete_count,completed_rounds,round_completed_at,updated_at,reading_sessions').in('assignment_id',assignments.map(a=>a.id)).order('assignment_id').order('student_id').range(offset,offset+499));if(run!==generation)return;rows.push(...page);if(page.length<500)break;}}
   const byAssignment=new Map();for(const row of rows){if(!byAssignment.has(row.assignment_id))byAssignment.set(row.assignment_id,[]);byAssignment.get(row.assignment_id).push(row);}
   const list=$('div',undefined,{class:'vd-admin-list'}),panel=$('div',undefined,{class:'vd-admin-report'}),picker=$('select',undefined,{class:'input','aria-label':'確認する課題'}),report=$('div');
   const heading=$('div',undefined,{class:'vd-admin-heading'});heading.append($('h3','☷ 課題一覧'),$('span','編集・削除・学習の進捗確認ができます。'));list.append(heading);
   const info=a=>{const targets=targetMembers(members,a.target_student_ids),records=byAssignment.get(a.id)||[],lookup=new Map(records.map(r=>[r.student_id,r])),data=targets.map(m=>({m,row:lookup.get(m.student_id),c:summaryCounts(a,lookup.get(m.student_id))})),completed=data.filter(x=>x.c.total>0&&x.c.complete===x.c.total).length,started=data.filter(x=>x.c.meaning>0||x.c.complete>0||x.row).length;return {targets,data,completed,started,avg:data.length?Math.round(data.reduce((n,x)=>n+pct(x.c),0)/data.length):0,records:data.map(x=>x.row).filter(Boolean)};};
   const cards=new Map();
   for(const a of assignments){const x=info(a),card=$('article',undefined,{class:'vd-admin-card'}),left=$('div',undefined,{class:'vd-admin-card-main'}),meta=$('div',undefined,{class:'vd-admin-meta'}),progress=$('div',undefined,{class:'vd-admin-card-progress'}),actions=$('div',undefined,{class:'vd-admin-actions'}),bar=$('progress',undefined,{max:100,value:x.avg});
    left.append($('span',Date.now()>Date.parse(a.due_at)?'終了':'進行中',{class:'vd-admin-tag'}),$('h4',a.title));meta.append($('span','♧ '+reportClass.selectedOptions[0]?.textContent),$('span','締切 '+fmt(a.due_at)),$('span','音読基準 '+(a.reading_pass_percent||100)+'%'),$('span','対象 '+x.targets.length+'人'));left.append(meta);progress.append($('strong','進捗 '+x.avg+'%'),bar,$('small','完了 '+x.completed+' · 着手中 '+(x.started-x.completed)+' · 未着手 '+(x.targets.length-x.started)));const detail=button('進捗を見る',()=>{picker.value=a.id;drawReport();panel.scrollIntoView({block:'start',behavior:'smooth'});});const del=button('削除',()=>void removeAssignment(a));del.classList.add('vd-admin-danger');actions.append(detail,button('✎ 編集',()=>editAssignment(a,(byAssignment.get(a.id)||[]).length>0)),del);card.append(left,progress,actions);list.append(card);cards.set(a.id,card);picker.append($('option',a.title+' · '+a.word_count+'語 · 対象 '+x.targets.length+'人',{value:a.id}));}
   if(!assignments.length)list.append($('p','配信済み語彙課題はありません。'));
   const ph=$('div',undefined,{class:'vd-admin-heading vd-progress-page-heading'}),headCopy=$('div',undefined,{class:'vd-progress-page-copy'});headCopy.append($('h3','♧ 生徒の進捗'),$('p','クラスの学習状況を確認し、必要なフォローを行いましょう。'));reportControls.replaceChildren(field('クラス',reportClass),field('課題',picker),button('↻ 更新',()=>dashboard().catch(error)));ph.append(headCopy,reportControls);panel.append(ph,report);const management=$('details',undefined,{class:'vd-assignment-management'});management.append($('summary','課題一覧・編集・削除（'+assignments.length+'件）'),list);results.replaceChildren(panel,management);
   function drawReport(){
    const a=assignments.find(x=>x.id===picker.value);
    for(const [id,card] of cards)card.classList.toggle('is-selected',id===picker.value);
    if(!a){report.replaceChildren($('p','課題を選択してください。'));return;}
    if(selectedReport!==a.id){reportPreferences.filter='all';reportPreferences.search='';}
    selectedReport=a.id;
    const x=info(a),now=Date.now();
    const data=dashboardRows(x.data.map(v=>({...v,accuracy:averageAccuracy([v.row])})),roster,a,now);
    renderProgressDashboard({rows:data,assignment:a,now,root:report,preferences:reportPreferences,formatDate:fmt});
    if(members.length===1000||roster.length===1000||assignments.length===100)report.append($('p','表示上限に達しました。'));
   }
   if(assignments.some(a=>a.id===selectedReport))picker.value=selectedReport;picker.addEventListener('change',drawReport);drawReport();
  }
  classSelect.addEventListener('change',()=>{void renderRecipients();});await dashboard();status.textContent='';
 }
 async function refresh(){if(role==='student')return studentGate.request(true);if(loading)return;loading=true;toggle.disabled=true;try{await teacher();}catch(e){error(e)}finally{loading=false;toggle.disabled=false;}}
 toggle.addEventListener('click',refresh);
 if(role==='student'){
  studentGate=createVocabularyRefreshGate({visible:()=>!document.hidden,online:()=>navigator.onLine!==false,onDeferred:(reason,ms)=>{status.textContent=reason==='offline'?'オフラインです。接続後に課題を更新します。':'通信が混み合っています。約'+Math.ceil(ms/1000)+'秒後に再試行できます。';},run:async isCurrent=>{
   toggle.disabled=true;
   try{await student(isCurrent);return true;}catch(e){if(isCurrent())error(e);return false;}finally{toggle.disabled=false;}
  }});
  sb.auth.onAuthStateChange((event,session)=>{
   const next=session?.user?.id||null,previous=observedStudentId;
   observedStudentId=next;
   // Initial observation is not an account switch. On real switches, clear old cards
   // synchronously and invalidate any outstanding read; never retain another student's data.
   if(event==='INITIAL_SESSION'&&previous===undefined&&(!user||user.id===next))return;
   if(next!==previous||event==='SIGNED_OUT'){
    studentGate.invalidate();content.replaceChildren();user=null;
    status.textContent=next?'課題を確認しています…':'ログインしてください。';
    if(next)window.setTimeout(()=>{if(observedStudentId===next)void studentGate.request(true);},0);
   }
  });
  const reload=()=>{if(!document.hidden)void studentGate.request();};
  window.addEventListener('focus',reload);
  document.addEventListener('visibilitychange',reload);
  window.addEventListener('pageshow',reload);
  window.addEventListener('online',()=>studentGate.reconnect());
  window.addEventListener('offline',()=>studentGate.disconnect());
  reload();
 }else{let opened=false;section.addEventListener('vd:open',()=>{if(!opened){opened=true;void refresh();}});if(!section.classList.contains('psw-hidden')){opened=true;void refresh();}}
});
