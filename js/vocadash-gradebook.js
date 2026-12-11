import {getClient,demoRole} from './supabase.js';
import {rosterRows,csvCell,targetMembers,gradeMetrics} from './vocadash-grade-metrics.mjs?v=20261210-dashboard';
import {dashboardRows,renderProgressDashboard} from './vocadash-progress-dashboard.mjs?v=20261211-compact';
const el=(tag,text,attrs={})=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);return node;};
const date=v=>v?new Date(v).toLocaleString('ja-JP'):'—';
async function all(make){const out=[];for(let start=0;;start+=500){const r=await make().range(start,start+499);if(r.error)throw r.error;const rows=r.data||[];out.push(...rows);if(rows.length<500)return out;}}
const columns=['番号','氏名','語彙選択 合格数','語彙選択 達成率','音読平均 Accuracy','音読 達成率','全語到達回数','コース進捗','合否・状態','最終更新'];
const values=r=>[r.number,r.name,r.meaning+'/'+r.total,r.meaningPct+'%',r.accuracy==null?'—':r.accuracy+'%',r.readingPct+'%',r.rounds+'/4',r.progressPct+'%',r.status,date(r.updatedAt)];
export function createVocaDashGradebook(){
 const panel=el('section',null,{class:'paper section psw-ps-panel psw-hidden vd-gradebook-dashboard',id:'vdGradebookPanel'});
 const heading=el('div',null,{class:'vd-gradebook-heading'}),copy=el('div',null,{class:'vd-gradebook-copy'});copy.append(el('h2','♧ 生徒の進捗'),el('p','クラスの学習状況を確認し、必要なフォローを行いましょう。',{class:'psw-desc'}));
 const cls=el('select',null,{'aria-label':'クラス'}),assignment=el('select',null,{'aria-label':'VocaDash課題'}),reload=el('button','↻ 更新',{type:'button'}),csv=el('button','CSV出力',{type:'button',disabled:''});
 const label=(name,input)=>{const l=el('label',name);l.append(input);return l;};
 const controls=el('div',null,{class:'psw-control-row'});controls.append(label('クラス',cls),label('課題',assignment),reload,csv);heading.append(copy,controls);
 const report=el('div',null,{class:'vd-gradebook-report'}),status=el('p','',{class:'psw-status',role:'status'});
 panel.append(heading,report,status);
 let generation=0,rows=[],assignments=[],current=null,members=[],roster=[],selectedReport='';
 const preferences={};
 function message(s){report.replaceChildren(el('p',s,{class:'vd-gradebook-message'}));}
 function note(s,error=false){status.textContent=s;status.classList.toggle('psw-error',error);}
 function busy(b){cls.disabled=assignment.disabled=reload.disabled=b;csv.disabled=b||!current||!rows.length;}
 function client(){if(demoRole())throw Error('デモでは成績を読み込めません。');const sb=getClient('teacher');if(!sb)throw Error('先生としてログインしてください。');return sb;}
 function render(records){
  if(!current)return;
  const targets=targetMembers(members,current.target_student_ids),lookup=new Map(records.map(r=>[r.student_id,r])),now=Date.now();
  const data=[...new Map(targets.map(m=>[m.student_id,m])).values()].map(m=>{const row=lookup.get(m.student_id),g=gradeMetrics(current.word_count,row);return {m,row,c:{meaning:g.meaning,complete:g.reading,total:g.total,rounds:g.rounds},accuracy:g.accuracy};});
  if(selectedReport!==current.id){preferences.filter='all';preferences.search='';selectedReport=current.id;}
  renderProgressDashboard({rows:dashboardRows(data,roster,current,now),assignment:current,now,root:report,preferences,formatDate:date});
  csv.disabled=!rows.length;
 }
 async function loadReport(){const run=++generation;current=assignments.find(a=>a.id===assignment.value)||null;rows=[];if(!current){message('このクラスにはVocaDash課題がありません。');note('');busy(false);return;}busy(true);message('成績を読み込んでいます…');try{const sb=client();const a=current;const records=await all(()=>sb.from('vocadash_progress').select('student_id,challenge_meaning_count,challenge_complete_count,completed_rounds,updated_at,reading_sessions').eq('assignment_id',a.id).order('student_id'));if(run!==generation)return;rows=rosterRows(targetMembers(members,a.target_student_ids),roster,records,a.word_count);render(records);note('CSV出力には従来の全10項目が含まれます。');}catch(e){if(run===generation){message('成績を表示できませんでした。');note(e.message,true);}}finally{if(run===generation)busy(false);}}
 async function loadClass(){const run=++generation;const id=cls.value,old=assignment.value;current=null;rows=[];assignment.replaceChildren();if(!id){message('クラスを選択してください。');busy(false);return;}busy(true);message('課題・名簿を読み込んでいます…');try{const sb=client();const data=await Promise.all([all(()=>sb.from('vocadash_assignments').select('id,title,word_count,release_at,due_at,target_student_ids,reading_pass_percent,quiz_mode').eq('class_id',id).order('due_at',{ascending:false}).order('id')),all(()=>sb.from('class_members').select('student_id,profiles(display_name)').eq('class_id',id).order('student_id')),all(()=>sb.from('class_roster').select('linked_student_id,display_name,student_number').eq('class_id',id).order('id'))]);if(run!==generation)return;[assignments,members,roster]=data;for(const a of assignments)assignment.append(el('option',a.title+' · '+a.word_count+'語 · '+(a.target_student_ids?'個別 '+a.target_student_ids.length+'人':'全員'),{value:a.id}));if(assignments.some(a=>a.id===old))assignment.value=old;await loadReport();}catch(e){if(run===generation){message('課題を表示できませんでした。');note(e.message,true);}}finally{if(run===generation)busy(false);}}
 async function load(){const run=++generation;const old=cls.value;busy(true);rows=[];current=null;message('クラスを読み込んでいます…');try{const sb=client();const classes=await all(()=>sb.from('classes').select('id,name,class_code').order('name').order('id'));if(run!==generation)return;cls.replaceChildren(el('option','クラスを選択',{value:''}));for(const c of classes)cls.append(el('option',c.name,{value:c.id}));const selected=new URLSearchParams(location.search).get('class')||localStorage.getItem('copeak_teacher_class_id');const code=document.getElementById('classCode')?.textContent?.trim();cls.value=classes.some(c=>c.id===old)?old:(classes.find(c=>c.id===selected)||classes.find(c=>c.class_code===code)||(classes.length===1?classes[0]:null))?.id||'';await loadClass();}catch(e){if(run===generation){message('クラスを表示できませんでした。');note(e.message,true);}}finally{if(run===generation)busy(false);}}
 cls.addEventListener('change',()=>void loadClass());assignment.addEventListener('change',()=>void loadReport());reload.addEventListener('click',()=>void load());csv.addEventListener('click',()=>{if(!current||!rows.length)return;const data='\ufeff'+[columns,...rows.map(values)].map(r=>r.map(csvCell).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));const a=el('a');a.href=url;a.download='vocadash-gradebook-'+current.id+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);});
 message('VocaDashタブを開くと成績を取得します。');return {panel,open(){return load();}};
}
