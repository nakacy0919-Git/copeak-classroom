import {getClient,demoRole} from './supabase.js';
import {createVocaDashWizard,prepareCompletionSound} from './vocadash-wizard.js?v=20261210';
import {validateDeliveryStep} from './vocadash-wizard-state.mjs?v=20261210';
import {rosterRows,targetMembers} from './vocadash-grade-metrics.mjs?v=20261210-individual';
const VOCADASH='https://vocadash.pic-speak-story.com';
const FIELDS='id,class_id,title,course_id,unit_id,unit_ids,version,word_ids,target_student_ids,release_at,due_at,word_count';
const SUMMARY='id,class_id,title,course_id,unit_id,word_count,target_student_ids,release_at,due_at';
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
 let user=null,popup=null,launch=null,selection=null,loading=false,teacherClass='',classSelect=null,pickerHost=null,pickerTimer=null,wizard=null;
 const error=e=>{const message='VocaDash: '+(e?.message||e);status.textContent=message;if(wizard?.isOpen())wizard.message(message,true);};
 const button=(text,fn)=>{const b=$('button',text,{type:'button',class:'btn btn-light'});b.addEventListener('click',fn);return b;};
 async function getUser(){const {data,error}=await sb.auth.getUser();if(error||!data.user)throw Error('ログインしてください。');user=data.user;return user;}
 function closePicker(){clearTimeout(pickerTimer);if(launch?.kind==='pick')launch=null;if(pickerHost){pickerHost.replaceChildren();pickerHost.hidden=true;}}
 function openPicker(){if(!pickerHost)return;closePicker();pickerHost.hidden=false;const nonce=crypto.randomUUID(),url=new URL(VOCADASH+'/');url.searchParams.set('copeakVocabulary','pick');url.searchParams.set('embed','1');url.searchParams.set('origin',location.origin);url.searchParams.set('nonce',nonce);const frame=$('iframe',undefined,{title:'VocaDash 教材選択',sandbox:'allow-scripts allow-same-origin',referrerpolicy:'strict-origin-when-cross-origin'});frame.style.cssText='display:block;width:100%;height:clamp(460px,78vh,760px);box-sizing:border-box;max-width:100%;border:1px solid #d8e5db;border-radius:12px;background:#f7faf5';const info=$('p','VocaDashの教材を読み込んでいます…',{role:'status'});const close=button('教材選択を閉じる',()=>{closePicker();wizard?.message('教材選択を閉じました。「教材を選ぶ」から再開できます。');});close.classList.add('vd-picker-close');pickerHost.append(close,info,frame);frame.src=url.href;launch={nonce,kind:'pick',source:frame.contentWindow,userId:user?.id,info};pickerTimer=setTimeout(()=>{if(launch?.nonce===nonce)info.textContent='読み込みに時間がかかっています。再表示するかブラウザを更新してください。';},15000);}
 function open(kind,assignment){if(kind==='pick'){openPicker();return;}if(popup&&!popup.closed){popup.focus();status.textContent='先に開いているVocaDashを閉じてください。';return;}const nonce=crypto.randomUUID();const url=new URL(VOCADASH+'/');url.searchParams.set('copeakVocabulary',kind);url.searchParams.set('origin',location.origin);url.searchParams.set('nonce',nonce);popup=window.open(url.href,'_blank');if(!popup){status.textContent='ポップアップを許可してください。';return;}launch={nonce,kind,assignment:null,marks:{},source:popup,userId:user?.id};if(kind==='study'){const l=launch;(async()=>{try{const [a,p]=await Promise.all([sb.from('vocadash_assignments').select(FIELDS).eq('id',assignment.id).single(),sb.from('vocadash_progress').select('marks,review_at,round_completed_at,completed_rounds').eq('assignment_id',assignment.id).eq('student_id',user.id).maybeSingle()]);if(a.error||p.error)throw Error(a.error?.message||p.error?.message);l.assignment=a.data;l.marks=p.data?.marks||{};l.roundCompletedAt=p.data?.round_completed_at||null;l.reviewAt=p.data?.review_at||{};}catch(e){l.error=e.message;error(e);}})();}}
 window.addEventListener('message',async e=>{
  const d=e.data,l=launch;if(e.origin!==VOCADASH||!l||e.source!==l.source||d?.nonce!==l.nonce)return;
  if(l.kind==='pick'&&d.type==='vd-picker-ready'){clearTimeout(pickerTimer);if(l.info)l.info.textContent='コースとユニットを選択してください。';return;}
  if(l.kind==='pick'&&d.type==='vd-picker-close'){closePicker();wizard?.message('教材を選ぶボタンから再開できます。');return;}
  if(d.type==='vd-mission-ready'&&l.kind==='study'){if(l.error)e.source.postMessage({type:'vd-mission-error',nonce:l.nonce,message:l.error},VOCADASH);else if(l.assignment)e.source.postMessage({type:'vd-mission-launch',nonce:l.nonce,assignment:{...l.assignment,marks:l.marks,round_completed_at:l.roundCompletedAt,review_at:l.reviewAt}},VOCADASH);}
  if(d.type==='vd-mission-pick'&&l.kind==='pick'&&role==='teacher'){
   const ack=(ok,message)=>e.source.postMessage({type:'vd-picker-ack',nonce:l.nonce,ok,message},VOCADASH);
   try{const gate=await sb.rpc('vocadash_teacher_unlocked');if(launch!==l)return;if(gate.error||!gate.data){ack(false,'教員認証を再度行ってください。');status.textContent='教員認証を再度行ってください。';wizard?.message(status.textContent,true);return;}
   const p=d.selection;const units=p?.unit_ids??[p?.unit_id];if(!Array.isArray(units)||!units.length||units.length>100||units[0]!==p?.unit_id||new Set(units).size!==units.length||units.some(x=>typeof x!=='string'||!x||x.length>160)){ack(false,'ユニット選択を確認してください。');return;}if(!p||typeof p.title!=='string'||!p.title.trim()||p.title.length>240||typeof p.course_id!=='string'||p.course_id.length>160||typeof p.unit_id!=='string'||p.unit_id.length>160||!/^[0-9a-f]{64}$/.test(p.version)||!Array.isArray(p.word_ids)||!p.word_ids.length||p.word_ids.length>500||new Set(p.word_ids).size!==p.word_ids.length||p.word_ids.some(x=>typeof x!=='string'||!x||x.length>200)){ack(false,'教材情報を確認できませんでした。');return;}
   selection={title:p.title,course_id:p.course_id,unit_id:p.unit_id,unit_ids:units,version:p.version,word_ids:p.word_ids};const label=wizard?.dialog.querySelector('[data-vd-selection]')||section.querySelector('[data-vd-selection]');if(label)label.textContent=p.title+' · '+units.length+'ユニット / '+p.word_ids.length+'語';ack(true);closePicker();status.textContent='教材を選択しました。';wizard?.selected();}catch(err){if(launch===l){ack(false,err.message);error(err);}}return;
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
  closePicker();wizard?.destroy();wizard=null;await getUser();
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
  const details=$('div',undefined,{class:'vd-wizard-details'});details.append(field('課題名（任意）',title),field('締切',due),$('p','単語ごとに語彙選択・例文音読100%を4回練習します。締切は自由に指定できます。'));
  const reportClass=classSelect.cloneNode(true);reportClass.value=classSelect.value;reportClass.classList.add('input');
  const newButton=button('＋ 新しいVocaDash課題',()=>{if(wizard.isOpen())return;selection=null;selected.textContent='教材未選択';title.value='';due.value='';classSelect.value=reportClass.value;scope.value='all';void renderRecipients();wizard.open();openPicker();});newButton.className='btn btn-primary vd-new-assignment';
  const summary=$('div',undefined,{class:'vd-wizard-summarybar'});summary.append(newButton,$('span','教材・配信対象・締切を順番に設定できます。'));
  const reportControls=$('div',undefined,{class:'vd-report-controls'});reportControls.append(field('進捗を確認するクラス',reportClass),button('進捗を更新',()=>dashboard().catch(error)));
  content.append(summary,reportControls,results);
  function state(){return {selection,scope:scope.value,targets:[...chosenStudents],rosterReady,eligible:eligibleStudents,due:due.value,now:Date.now(),classId:classSelect.value};}
  function deliverySummary(){return [['教材',selection?.title||'未選択'],['学習範囲',(selection?.unit_ids?.length||1)+'ユニット / '+(selection?.word_ids?.length||0)+'語 × 4回'],['配信クラス',classSelect.selectedOptions[0]?.textContent||''],['配信対象',scope.value==='all'?'クラス全員':chosenStudents.size+'人（'+[...chosenStudents].map(id=>studentLabels.get(id)||'登録生徒').join('、')+'）'],['課題名',title.value.trim()||selection?.title||''],['締切',fmt(due.value)]];}
  let publishing=false;
  wizard=createVocaDashWizard({material,audience,details,validate:step=>validateDeliveryStep(step,state()),summary:deliverySummary,onClose:()=>closePicker(),onPublish:async()=>{
   if(publishing)return;const invalid=validateDeliveryStep(3,state());if(invalid){wizard.message(invalid,true);return;}
   const date=new Date(due.value),targets=scope.value==='individual'?[...chosenStudents]:null,cls=classSelect.value,receipt=deliverySummary(),sound=prepareCompletionSound();
   publishing=true;wizard.busy(true);let saved=false;try{
    const gate=await sb.rpc('vocadash_teacher_unlocked');if(gate.error||!gate.data)throw Error('教員認証の有効期限が切れました。閉じて課題管理を更新し、再認証してください。');
    fail(await sb.from('vocadash_assignments').insert({...selection,class_id:cls,target_student_ids:targets,title:title.value.trim()||selection.title,due_at:date.toISOString()}));
    saved=true;selection=null;selected.textContent='教材未選択';reportClass.value=cls;status.textContent='課題を配信しました。';wizard.success(receipt);sound.play();
   }catch(e){error(e);sound.close();}finally{publishing=false;wizard.busy(false);}
   if(saved){try{await dashboard();}catch(e){status.textContent='課題は配信済みです。進捗の取得に失敗しました。更新してください。';}}
  }});
  reportClass.addEventListener('change',()=>dashboard().catch(error));
  let generation=0;
  async function dashboard(){const run=++generation,cls=reportClass.value;teacherClass=cls;results.replaceChildren($('p','読み込み中…'));
   const [assignments,members]=await Promise.all([sb.from('vocadash_assignments').select(SUMMARY).eq('class_id',cls).order('due_at',{ascending:false}).limit(100),sb.from('class_members').select('student_id,profiles(display_name)').eq('class_id',cls).limit(1000)]).then(rs=>rs.map(fail));
   if(run!==generation)return;results.replaceChildren();if(!assignments.length){results.append($('p','配信済み語彙課題はありません。'));return;}
   const picker=$('select'),report=$('div');for(const a of assignments)picker.append($('option',a.title+' · '+a.word_count+'語 · '+(a.target_student_ids?'個別 '+a.target_student_ids.length+'人':'全員'),{value:a.id}));results.append($('label','確認する課題'),picker,report);
   let reportRun=0;
   async function reportAssignment(){const step=++reportRun,a=assignments.find(x=>x.id===picker.value);if(!a)return;report.replaceChildren($('p','進捗を取得しています…'));const rows=fail(await sb.from('vocadash_progress').select('student_id,challenge_meaning_count,challenge_complete_count,completed_rounds,round_completed_at,updated_at').eq('assignment_id',a.id).limit(1000));if(run!==generation||step!==reportRun)return;const lookup=new Map(rows.map(r=>[r.student_id,r]));let completed=0,started=0;const table=$('table');table.style.width='100%';const head=$('tr');for(const h of ['生徒','全語到達回数','累計 意味','累計 音読100%','進捗率','状態','最終更新'])head.append($('th',h));table.append(head);
    const targets=targetMembers(members,a.target_student_ids);for(const m of targets){const row=lookup.get(m.student_id),c=summaryCounts(a,row);if(c.complete===c.total)completed++;if(c.meaning>0)started++;const tr=$('tr');for(const v of [m.profiles?.display_name||'登録生徒',c.rounds+'/4',c.meaning+'/'+c.total,c.complete+'/'+c.total,pct(c)+'%',nextLabel(c),row?fmt(row.updated_at):'未着手'])tr.append($('td',v));table.append(tr);}
    report.replaceChildren($('h3',a.title+' · 対象 '+targets.length+'人 / 着手 '+started+' / 完了 '+completed),$('p','締切 '+fmt(a.due_at)),table);if(members.length===1000||rows.length===1000)report.append($('p','表示上限に達しました。'));
   }picker.addEventListener('change',()=>reportAssignment().catch(error));await reportAssignment();
  }
  classSelect.addEventListener('change',()=>{void renderRecipients();});await dashboard();status.textContent='';
 }
 async function refresh(){if(loading)return;loading=true;toggle.disabled=true;try{await (role==='teacher'?teacher():student());}catch(e){error(e)}finally{loading=false;toggle.disabled=false;}}
 toggle.addEventListener('click',refresh);if(role==='student')void refresh();else{let opened=false;section.addEventListener('vd:open',()=>{if(!opened){opened=true;void refresh();}});if(!section.classList.contains('psw-hidden')){opened=true;void refresh();}}
});
