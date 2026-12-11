// Presentation-only analytics. No additional progress reads, writes or polling.
export const STATUS={
  ahead:{label:'先行',tone:'green',icon:'↗'},
  ontrack:{label:'順調',tone:'green',icon:'✓'},
  follow:{label:'要フォロー',tone:'amber',icon:'!'},
  unstarted:{label:'未着手',tone:'gray',icon:'Ⅱ'},
  passed:{label:'完了',tone:'teal',icon:'✓'},
  scheduled:{label:'配信前',tone:'gray',icon:'○'}
};
export const percent=(n,total)=>total>0?Math.min(100,Math.max(0,(Number(n)||0)*100/total)):0;
export const percentText=n=>Number(n).toFixed(1)+'%';
export function assignmentPace(a,now=Date.now()){
 const start=Date.parse(a.release_at),due=Date.parse(a.due_at);
 if(!Number.isFinite(start)||!Number.isFinite(due)||due<=start)return {expected:null,grace:true,scheduled:false,overdue:false};
 return {expected:Math.max(0,Math.min(100,(now-start)*100/(due-start))),grace:now-start<Math.min(86400000,(due-start)/10),scheduled:now<start,overdue:now>=due};
}
export function progressStatus(row,pace){
 if(pace.scheduled)return 'scheduled';
 if(row.total>0&&row.reading>=row.total&&row.meaning>=row.total&&row.rounds>=4)return 'passed';
 if(!row.started)return 'unstarted';
 if(pace.overdue)return 'follow';
 if(pace.expected==null||pace.grace)return 'ontrack';
 if(row.progress+5<pace.expected)return 'follow';
 if(row.progress>=pace.expected+5)return 'ahead';
 return 'ontrack';
}
export function dashboardRows(data,roster,a,now=Date.now()){
 const byId=new Map(roster.filter(r=>r.linked_student_id).map(r=>[r.linked_student_id,r]));
 const pace=assignmentPace(a,now);
 return data.map(({m,row,c,accuracy})=>{
  const r=byId.get(m.student_id),total=Math.max(0,Number(c.total)||0);
  const out={id:m.student_id,name:r?.display_name||m.profiles?.display_name||'登録生徒',number:r?.student_number||'',total,
    meaning:Math.max(0,Math.min(total,Number(c.meaning)||0)),reading:Math.max(0,Math.min(total,Number(c.complete)||0)),rounds:Math.max(0,Math.min(4,Number(c.rounds)||0)),
    accuracy:typeof accuracy==='number'&&Number.isFinite(accuracy)?Math.max(0,Math.min(100,accuracy)):null,updatedAt:row?.updated_at||null,started:!!row||c.meaning>0||c.complete>0};
  out.progress=percent(out.reading,total);out.state=progressStatus(out,pace);return out;
 });
}
export function summarizeRows(rows){
 const count=state=>rows.filter(r=>r.state===state).length;
 return {total:rows.length,active:count('ahead')+count('ontrack'),follow:count('follow'),unstarted:count('unstarted'),passed:count('passed'),scheduled:count('scheduled'),average:rows.length?rows.reduce((n,r)=>n+r.progress,0)/rows.length:0,max:rows.reduce((n,r)=>Math.max(n,r.progress),0)};
}
const num=r=>{const v=String(r.number).normalize('NFKC').trim();return /^\d+$/.test(v)&&Number(v)>0?Number(v):Infinity;};
const byNumber=(a,b)=>(num(a)===num(b)?0:num(a)<num(b)?-1:1)||a.name.localeCompare(b.name,'ja',{numeric:true})||a.id.localeCompare(b.id);
export function visibleRows(rows,filter='all',sort='progress-desc',search=''){
 const needle=search.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,'');
 const rank={follow:0,unstarted:1,ontrack:2,ahead:3,passed:4,scheduled:5};
 const list=rows.filter(r=>(filter==='all'||(filter==='active'?r.state==='ahead'||r.state==='ontrack':r.state===filter))&&(!needle||(r.name+' '+r.number).normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,'').includes(needle)));
 const cmp=(a,b)=>{switch(sort){
 case 'progress-asc':return a.progress-b.progress;
 case 'attention':return rank[a.state]-rank[b.state]||a.progress-b.progress;
 case 'accuracy':return (b.accuracy??-1)-(a.accuracy??-1);
 case 'last':return (Date.parse(b.updatedAt)||0)-(Date.parse(a.updatedAt)||0);
 case 'number':return 0;
 default:return b.progress-a.progress||b.meaning-a.meaning;
 }};
 return list.sort((a,b)=>cmp(a,b)||byNumber(a,b));
}
export function barPercent(row,max,scale){return scale==='relative'?(max>0?Math.min(100,row.progress/max*100):0):row.progress;}

export function renderProgressDashboard({rows,assignment,now=Date.now(),root,preferences={},formatDate}){
 const doc=root.ownerDocument;
 const el=(tag,text,attrs={})=>{const e=doc.createElement(tag);if(text!=null)e.textContent=text;for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
 const summary=summarizeRows(rows),pace=assignmentPace(assignment,now);
 const state={filter:preferences.filter||'all',sort:preferences.sort||'progress-desc',scale:preferences.scale||'relative',search:preferences.search||''};
 const section=el('section',null,{class:'vd-progress-dashboard','aria-label':'生徒の学習進捗'});
 const title=el('div',null,{class:'vd-progress-title'});
 const copy=el('div',null,{class:'vd-progress-assignment'});copy.append(el('h4',assignment.title),el('p','対象 '+summary.total+'人 ・ 締切 '+formatDate(assignment.due_at)+' ・ 音読基準 '+(assignment.reading_pass_percent||100)+'%'));
 const paceBox=el('div',null,{class:'vd-progress-pace'});
 paceBox.append(el('small','締切までの目安：'),el('strong',pace.expected==null?'—':percentText(pace.expected)));
 if(pace.scheduled)paceBox.append(el('small','配信前'));
 else if(pace.grace)paceBox.append(el('small','配信直後・判定猶予中'));
 title.append(copy,paceBox);
 const kpis=el('div',null,{class:'vd-progress-kpis'});
 const buttons=new Map();
 const card=(key,label,n,tone,sub,icon)=>{
  const b=el('button',null,{type:'button',class:'vd-progress-kpi '+tone,'aria-pressed':'false'});
  const detail=el('div',null,{class:'vd-progress-kpi-copy'}),value=el('div',null,{class:'vd-progress-kpi-value'});value.append(el('strong',n),el('span',sub,{class:'vd-progress-kpi-sub'}));detail.append(el('small',label),value);b.append(el('span',icon,{class:'vd-progress-kpi-icon','aria-hidden':'true'}),detail);
  b.addEventListener('click',()=>{state.filter=state.filter===key?'all':key;draw();});buttons.set(key,b);kpis.append(b);
 };
 const ratio=n=>summary.total?percentText(n*100/summary.total):'0.0%';
 card('active','進行中',summary.active+'名','green',ratio(summary.active),'▶');
 card('unstarted','未着手',summary.unstarted+'名','gray',ratio(summary.unstarted),'⌛');
 card('follow','要フォロー',summary.follow+'名','amber',ratio(summary.follow),'⚠');
 const mean=el('div',null,{class:'vd-progress-kpi purple'});
 const meanCopy=el('div',null,{class:'vd-progress-kpi-copy'}),meanValue=el('div',null,{class:'vd-progress-kpi-value'});meanValue.append(el('strong',percentText(summary.average)),el('span','完了 '+summary.passed+'名'+(summary.scheduled?' ・ 配信前 '+summary.scheduled+'名':''),{class:'vd-progress-kpi-sub'}));meanCopy.append(el('small','平均進捗率'),meanValue);mean.append(el('span','▥',{class:'vd-progress-kpi-icon','aria-hidden':'true'}),meanCopy);kpis.append(mean);
 const toolbar=el('div',null,{class:'vd-progress-toolbar'});
 const select=(label,options,value,change)=>{
  const field=el('label',null,{class:'vd-progress-field'}),s=el('select',null,{class:'input','aria-label':label});
  field.append(el('span',label));for(const [key,name] of options)s.append(el('option',name,{value:key}));
  s.value=value;s.addEventListener('change',()=>{change(s.value);draw();});field.append(s);toolbar.append(field);return s;
 };
 const filter=select('ステータス',[['all','すべて'],['active','進行中'],['ahead','先行'],['ontrack','順調'],['follow','要フォロー'],['unstarted','未着手'],['passed','完了'],['scheduled','配信前']],state.filter,v=>state.filter=v);
 select('並び替え',[['progress-desc','総進捗（高い順）'],['progress-asc','総進捗（低い順）'],['attention','要フォロー優先'],['number','出席番号順'],['accuracy','音読Accuracy（高い順）'],['last','最終学習（新しい順）']],state.sort,v=>state.sort=v);
 select('バー表示',[['relative','クラス内比較'],['absolute','課題全体（実進捗）']],state.scale,v=>state.scale=v);
 const searchField=el('label',null,{class:'vd-progress-field vd-progress-search'}),search=el('input',null,{type:'search',class:'input',placeholder:'氏名・出席番号で検索','aria-label':'氏名・出席番号で検索'});search.value=state.search;searchField.append(el('span','生徒検索'),search);toolbar.append(searchField);search.addEventListener('input',()=>{state.search=search.value;draw();});
 const legend=el('div',null,{class:'vd-progress-legend','aria-live':'polite'});
 const wrap=el('div',null,{class:'vd-admin-table-wrap vd-progress-table-wrap',tabindex:'0','aria-label':'生徒の進捗一覧（横スクロール可能）'});
 const table=el('table',null,{class:'vd-admin-table vd-progress-table'}),head=el('thead'),tr=el('tr'),tbody=el('tbody');
 const columns=[['出席番号','number'],['氏名','name'],['総進捗','progress'],['音読Accuracy','accuracy'],['ラウンド','round'],['ステータス','status'],['最終学習','date']];for(const [h,key] of columns){const th=el('th',h,{scope:'col',class:'vd-col-'+key});if(key==='progress')th.title='音読到達数と実進捗率。語彙到達数も併記します。';if(key==='accuracy')th.title='採点された音読の平均一致率です。';tr.append(th);}
 head.append(tr);table.append(head,tbody);wrap.append(table);
 const note=el('p','進捗率は音読到達数 ÷ 課題の全到達回数です。Accuracyは採点された音読の平均（未計測は —）。要フォローは配信直後を除き、締切までの目安より5ポイント超遅れている学習中の生徒、または締切後の未完了学習者です。未着手は別表示します。',{class:'vd-progress-note'});
 section.append(title,kpis,toolbar,legend,wrap,note);root.replaceChildren(section);
 function draw(){
  Object.assign(preferences,state);filter.value=state.filter;
  for(const [key,b] of buttons)b.setAttribute('aria-pressed',String(state.filter===key));
  const shown=visibleRows(rows,state.filter,state.sort,state.search);
  legend.textContent=shown.length+'/'+summary.total+'名 ・ '+(state.scale==='relative'?'クラス内比較：最高 '+percentText(summary.max)+' を基準（数値は実進捗）':'課題全体：実進捗を表示');
  tbody.replaceChildren();
  if(!shown.length){const empty=el('tr');empty.append(el('td','該当する生徒はいません。',{colspan:'7',class:'vd-progress-empty'}));tbody.append(empty);return;}
  for(const r of shown){
   const st=STATUS[r.state],row=el('tr',null,{'data-state':r.state});
   const name=el('th',null,{scope:'row',class:'vd-progress-name'});if(summary.max>0&&r.progress===summary.max)name.append(el('span','★',{class:'vd-progress-leader',title:'クラス内の最高進捗','aria-label':'クラス内の最高進捗'}));name.append(el('span',r.name));row.append(el('td',r.number||'—'),name);
   const p=el('td',null,{class:'vd-progress-main-cell'}),values=el('div',null,{class:'vd-progress-values'});
   const mainValue=el('span',null,{class:'vd-progress-count'});mainValue.append(el('strong',r.reading+' / '+r.total),el('span','（'+percentText(r.progress)+'）'));values.append(mainValue,el('span','語彙 '+r.meaning+'/'+r.total,{class:'vd-progress-vocab',title:'累計語彙到達数'}));
   const bar=el('div',null,{class:'vd-progress-track','aria-hidden':'true'}),fill=el('div',null,{class:'vd-progress-fill '+st.tone});fill.style.width=barPercent(r,summary.max,state.scale)+'%';bar.append(fill);p.append(values,bar);row.append(p);
   const acc=el('td'),accWrap=el('div',null,{class:'vd-progress-accuracy'});
   const ring=el('span',null,{class:'vd-progress-ring','aria-hidden':'true'});ring.style.setProperty('--accuracy',(r.accuracy??0)+'%');ring.style.setProperty('--ring-color',r.accuracy==null?'#dbe2e8':r.accuracy>=80?'#16815d':r.accuracy>=50?'#d18a12':'#c65d43');accWrap.append(ring,el('span',r.accuracy==null?'—':percentText(r.accuracy)));acc.append(accWrap);row.append(acc);
   row.append(el('td',r.rounds+'/4'));
   const status=el('td');status.append(el('span',st.icon+' '+st.label,{class:'vd-progress-status '+st.tone}));row.append(status,el('td',r.updatedAt?formatDate(r.updatedAt):'—',{class:'vd-progress-date'}));tbody.append(row);
  }
 }
 draw();return section;
}
