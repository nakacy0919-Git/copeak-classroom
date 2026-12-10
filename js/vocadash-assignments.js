import {getClient,demoRole} from './supabase.js';
const VOCADASH='https://vocadash.pic-speak-story.com';
const FIELDS='id,class_id,title,course_id,unit_id,version,word_ids,release_at,due_at';
const $=(tag,text,attrs={})=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;};
const fail=r=>{if(r.error)throw Error(r.error.message);return r.data||[];};
function counts(a,marks={}){let meaning=0,complete=0;for(const id of a.word_ids){if(marks[id]===1||marks[id]===3)meaning++;if(marks[id]===3)complete++;}return {meaning,complete,total:a.word_ids.length};}
const pct=c=>Math.floor(c.complete*100/(c.total||1));
const fmt=d=>new Date(d).toLocaleString('ja-JP');
const role=location.pathname.endsWith('teacher.html')?'teacher':'student';
document.addEventListener('DOMContentLoaded',()=>{
 const anchor=role==='teacher'?document.getElementById('newAssignment'):document.getElementById('assignmentList');
 if(!anchor)return;
 const section=$('section',undefined,{class:'paper section vd-classroom-section'});
 section.style.cssText='padding:18px;margin:16px 0;border:1px solid #b9d5c4;border-radius:16px;background:#fff;color:#24483a';
 const header=$('h2','VocaDash · 語彙課題'),status=$('p','',{role:'status'}),content=$('div'),toggle=$('button',role==='teacher'?'語彙課題の配信・進捗管理':'課題を更新',{type:'button',class:'btn btn-light'});
 section.append(header,toggle,status,content);
 if(role==='teacher')anchor.closest('section')?.insertAdjacentElement('afterend',section)||anchor.parentNode.insertAdjacentElement('afterend',section);
 else anchor.closest('.student-roadmap,.section')?.insertAdjacentElement('afterend',section)||anchor.insertAdjacentElement('afterend',section);
 if(demoRole()){status.textContent='ログイン後に利用できます。';toggle.disabled=true;return;}
 const sb=getClient(role);if(!sb){status.textContent='接続設定がありません。';return;}
 let user=null,popup=null,launch=null,selection=null,active=false,loading=false,teacherClass='',classSelect=null;
 const error=e=>{status.textContent='VocaDash: '+(e?.message||e);};
 const button=(text,fn)=>{const b=$('button',text,{type:'button',class:'btn btn-light'});b.addEventListener('click',fn);return b;};
 async function getUser(){const {data,error}=await sb.auth.getUser();if(error||!data.user)throw Error('ログインしてください。');user=data.user;return user;}
 function open(kind,assignment,marks){if(popup&&!popup.closed){popup.focus();status.textContent='先に開いているVocaDashを閉じてください。';return;}const nonce=crypto.randomUUID();const url=new URL(VOCADASH+'/');url.searchParams.set('copeakVocabulary',kind);url.searchParams.set('origin',location.origin);url.searchParams.set('nonce',nonce);popup=window.open(url.href,'_blank');if(!popup){status.textContent='ポップアップを許可してください。';return;}launch={nonce,kind,assignment,marks,source:popup,userId:user?.id};}
 window.addEventListener('message',async e=>{
  const d=e.data,l=launch;if(e.origin!==VOCADASH||!l||e.source!==l.source||d?.nonce!==l.nonce)return;
  if(d.type==='vd-mission-ready'&&l.kind==='study')e.source.postMessage({type:'vd-mission-launch',nonce:l.nonce,assignment:{...l.assignment,marks:l.marks}},VOCADASH);
  if(d.type==='vd-mission-pick'&&l.kind==='pick'&&role==='teacher'){
   const p=d.selection;if(!p||typeof p.title!=='string'||typeof p.course_id!=='string'||typeof p.unit_id!=='string'||!/^[0-9a-f]{64}$/.test(p.version)||!Array.isArray(p.word_ids)||!p.word_ids.length||p.word_ids.length>500||new Set(p.word_ids).size!==p.word_ids.length||p.word_ids.some(x=>typeof x!=='string'||x.length>200))return;
   selection=p;const label=section.querySelector('[data-vd-selection]');if(label)label.textContent=p.title+' · '+p.word_ids.length+'語';status.textContent='教材を選択しました。';return;
  }
  if(d.type!=='vd-mission-save'||l.kind!=='study'||role!=='student'||d.assignmentId!==l.assignment.id||typeof d.request!=='string')return;
  const ack={type:'vd-mission-ack',nonce:l.nonce,request:d.request};
  try{
   if(!d.marks||typeof d.marks!=='object'||Array.isArray(d.marks))throw Error('不正な進捗です。');
   const allowed=new Set(l.assignment.word_ids),entries=Object.entries(d.marks);if(entries.length>allowed.size||entries.some(([k,v])=>!allowed.has(k)||![1,3].includes(v)))throw Error('不正な進捗です。');
   const current=await getUser();if(current.id!==l.userId)throw Error('ログインが変更されました。');
   const result=await sb.rpc('vocadash_save_progress',{p_assignment_id:l.assignment.id,p_marks:d.marks});if(result.error)throw Error(result.error.message);
   l.marks=result.data; e.source.postMessage({...ack,ok:true,marks:result.data},VOCADASH);status.textContent='VocaDashの進捗を保存しました。';renderStudentRow(l.assignment,result.data);
  }catch(err){e.source.postMessage({...ack,ok:false},VOCADASH);error(err);}
 });
 function renderStudentRow(a,marks){const node=Array.from(content.querySelectorAll('[data-vd-id]')).find(n=>n.dataset.vdId===a.id);if(!node)return;const c=counts(a,marks);node.querySelector('[data-vd-progress]').textContent='意味 '+c.meaning+'/'+c.total+' · 音読100% '+c.complete+'/'+c.total+' · 合格 '+pct(c)+'%';node.querySelector('progress').value=c.complete;}
 async function student(){
  const u=await getUser();const assignments=fail(await sb.from('vocadash_assignments').select(FIELDS).order('due_at').limit(200));const rows=assignments.length?fail(await sb.from('vocadash_progress').select('assignment_id,marks').eq('student_id',u.id).in('assignment_id',assignments.map(a=>a.id))):[];
  const map=new Map(rows.map(r=>[r.assignment_id,r.marks]));content.replaceChildren();if(!assignments.length)content.append($('p','現在の語彙課題はありません。'));
  for(const a of assignments){const c=counts(a,map.get(a.id));const article=$('article',undefined,{'data-vd-id':a.id});article.style.cssText='padding:12px;border-top:1px solid #d5e5d9';const p=$('p','',{'data-vd-progress':''}),progress=$('progress',undefined,{max:c.total,value:c.complete});progress.style.width='100%';article.append($('h3',a.title),$('small','締切 '+fmt(a.due_at)),p,progress,button(c.complete===c.total?'結果を見る':'学習開始・続き',()=>open('study',a,map.get(a.id)||{})));content.append(article);renderStudentRow(a,map.get(a.id));}
  status.textContent='';active=true;
 }
 async function teacher(){
  await getUser();const classes=fail(await sb.from('classes').select('id,name').order('name').limit(200));content.replaceChildren();
  if(!classes.length){status.textContent='対象クラスがありません。';return;}
  classSelect=$('select');for(const c of classes)classSelect.append($('option',c.name,{value:c.id}));teacherClass=classes.some(c=>c.id===teacherClass)?teacherClass:classes.some(c=>c.id===localStorage.getItem('copeak_teacher_class_id'))?localStorage.getItem('copeak_teacher_class_id'):classes[0].id;classSelect.value=teacherClass;
  const selected=$('p',selection?selection.title+' · '+selection.word_ids.length+'語':'教材未選択',{'data-vd-selection':''}),due=$('input',undefined,{type:'datetime-local',required:'required'}),title=$('input',undefined,{type:'text',placeholder:'課題名（任意）',maxlength:240}),results=$('div');
  const publish=button('課題を配信',async()=>{if(!selection){status.textContent='教材を選択してください。';return;}const date=new Date(due.value);if(!Number.isFinite(+date)||date<=new Date()){status.textContent='未来の締切を指定してください。';return;}publish.disabled=true;try{fail(await sb.from('vocadash_assignments').insert({...selection,class_id:classSelect.value,title:title.value.trim()||selection.title,due_at:date.toISOString()}));selection=null;selected.textContent='教材未選択';status.textContent='課題を配信しました。';await dashboard();}catch(e){error(e)}finally{publish.disabled=false;}});
  const form=$('div');form.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:8px';form.append($('label','クラス'),classSelect,button('VocaDash教材を選ぶ',()=>open('pick')),selected,$('label','課題名'),title,$('label','締切'),due,publish);
  content.append(form,button('進捗を更新',()=>dashboard().catch(error)),results);
  let generation=0;
  async function dashboard(){const run=++generation,cls=classSelect.value;teacherClass=cls;results.replaceChildren($('p','読み込み中…'));
   const [assignments,members]=await Promise.all([sb.from('vocadash_assignments').select(FIELDS).eq('class_id',cls).order('due_at',{ascending:false}).limit(100),sb.from('class_members').select('student_id,profiles(display_name)').eq('class_id',cls).limit(1000)]).then(rs=>rs.map(fail));
   const records=assignments.length?fail(await sb.from('vocadash_progress').select('assignment_id,student_id,marks,updated_at').in('assignment_id',assignments.map(a=>a.id)).limit(1000)):[];if(run!==generation)return;
   results.replaceChildren();if(records.length===1000)results.append($('p','表示上限に達しました。課題数が多い場合は一部の記録が表示されません。'));
   const lookup=new Map(records.map(r=>[r.assignment_id+':'+r.student_id,r]));
   for(const a of assignments){const detail=$('details'),summ=$('summary');let completed=0,started=0;const table=$('table');table.style.width='100%';const head=$('tr');for(const h of ['生徒','意味','音読100%','合格率','最終更新'])head.append($('th',h));table.append(head);
    for(const m of members){const row=lookup.get(a.id+':'+m.student_id),c=counts(a,row?.marks);if(c.complete===c.total)completed++;if(c.meaning>0)started++;const tr=$('tr');for(const v of [m.profiles?.display_name||'登録生徒',c.meaning+'/'+c.total,c.complete+'/'+c.total,pct(c)+'%',row?fmt(row.updated_at):'未着手'])tr.append($('td',v));table.append(tr);}
    summ.textContent=a.title+' · 全員 '+members.length+'人 / 着手 '+started+' / 完了 '+completed;detail.append(summ,$('p','締切 '+fmt(a.due_at)),table);results.append(detail);
   }if(!assignments.length)results.append($('p','配信済み語彙課題はありません。'));
  }
  classSelect.addEventListener('change',()=>dashboard().catch(error));await dashboard();active=true;status.textContent='';
 }
 async function refresh(){if(loading)return;loading=true;toggle.disabled=true;try{await (role==='teacher'?teacher():student());}catch(e){error(e)}finally{loading=false;toggle.disabled=false;}}
 toggle.addEventListener('click',refresh);if(role==='student')void refresh();
});
