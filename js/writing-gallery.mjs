import {renderParagraphs,wordCount,splitParagraphs} from './writing-paragraphs.mjs?v=20261209-marks';
let activeDialog;
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const button=(text,fn,cls='btn btn-light')=>{const b=el('button',cls,text);b.type='button';b.onclick=fn;return b;};
const glyphs={
 close:'<path d="m6 6 12 12M18 6 6 18"/>',grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',expand:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',check:'<path d="m5 12 4 4L19 6"/>',plus:'<path d="M12 5v14M5 12h14"/>',compare:'<rect x="3" y="4" width="8" height="16" rx="2"/><rect x="13" y="4" width="8" height="16" rx="2"/>',reset:'<path d="M3 12a9 9 0 1 1 3 6m-3-6V5m0 7h7"/>',copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',left:'<path d="m15 18-6-6 6-6"/>',right:'<path d="m9 18 6-6-6-6"/>',palette:'<path d="M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4h4a4 4 0 0 0 4-4c-1-4-5-6-9-6Z"/><path d="M7 10h.01M11 7h.01M16 8h.01"/>',eye:'<path d="M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6Z"/><circle cx="12" cy="12" r="2.5"/>'};
glyphs.metrics='<path d="M4 20V12m5 8V7m5 13V10m5 10V3"/>';
const svg=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+glyphs[k]+'</svg>';
function iconButton(key,label,fn,extra=''){const b=button('',fn,'wg-icon-button '+extra);b.innerHTML=svg(key);b.setAttribute('aria-label',label);b.dataset.tip=label;return b;}
export function openWritingGallery({assignments,className,rosterFor,fetchTexts}) {
  if(activeDialog?.open){activeDialog.focus();return;}
  const previousFocus=document.activeElement;
  const d=el('dialog','wg-dialog');activeDialog=d;d.setAttribute('aria-label','Writing Gallery');
  d.innerHTML='<div class="wg-shell"><div class="wg-top"><header class="wg-header"><div class="wg-brand">'+svg('grid')+'<h2>Writing Gallery</h2><span class="wg-class" data-class></span></div><button type="button" class="wg-icon-button" data-close data-tip="閉じる" aria-label="閉じる">'+svg('close')+'</button></header><div class="wg-controls"><label class="wg-field">課題 <select data-assignment class="input"></select></label><label class="wg-field">表示 <select data-filter class="input"><option value="all">全員</option><option value="done">登録済み</option><option value="pending">未登録</option></select></label><label class="wg-field" data-tip="一覧の列数">'+svg('grid')+'<select data-cols class="input" aria-label="列数"><option>2</option><option>3</option><option selected>4</option><option>5</option></select></label><label class="wg-field wg-font" data-tip="英文の文字サイズ"><span>Aa</span><input type="range" data-font min="12" max="26" value="15" aria-label="文字サイズ"><span data-size>15px</span></label><label class="wg-toggle" data-tip="段落の色分け"><input type="checkbox" data-color checked aria-label="段落色分け">'+svg('palette')+'</label><label class="wg-toggle" data-tip="投影用の匿名表示"><input type="checkbox" data-anon aria-label="投影用・匿名">'+svg('eye')+'</label><label class="wg-toggle" data-tip="音読結果を表示・非表示"><input type="checkbox" data-metrics checked aria-label="音読結果を表示">'+svg('metrics')+'</label><span class="wg-status" data-status role="status"></span><div class="wg-actions" data-actions></div></div></div><main class="wg-content" data-content></main></div>';

  const q=s=>d.querySelector(s),content=q('[data-content]'),select=q('[data-assignment]'),actions=q('[data-actions]'),status=q('[data-status]');
  q('[data-class]').textContent=className;
  const eligible=assignments.filter(a=>a.student_input_enabled);
  eligible.forEach(a=>{const o=el('option','',a.title||'無題');o.value=a.id;select.append(o);});
  let entries=[],selection=new Set(),mode='gallery',focusId=null,request=0; const cache=new Map();
  const name=(r)=>q('[data-anon]').checked?'作品 '+(r.number||r.ordinal):('No. '+(r.number||'—')+' '+r.name);
  const visible=()=>entries.filter(r=>q('[data-filter]').value==='all'||(q('[data-filter]').value==='done'?!!r.text:!r.text));
  const returnGallery=()=>{mode='gallery';focusId=null;draw();};
  function toggle(r){if(!r.text)return;if(selection.has(r.key))selection.delete(r.key);else if(selection.size<4)selection.add(r.key);draw();}
  function makeMetrics(r){
    const m=r.metrics, strip=el('div','wg-metrics');
    const accuracy=m?.accuracy == null?null:Math.round(m.accuracy);
    const pass=m?.label==='合格';
    const tone=accuracy===null?'empty':pass?'pass':'progress';
    const ring=el('div','wg-accuracy-ring '+tone,accuracy===null?'—':accuracy+'%');
    ring.style.setProperty('--wg-percent',Math.max(0,Math.min(100,accuracy??0))+'%');
    const acc=el('div','wg-accuracy');const caption=el('div','wg-accuracy-caption');
    caption.append(el('span','wg-metric-label','Accuracy'));
    if(pass)caption.append(el('span','wg-pass','✓ PASS'));
    acc.append(ring,caption);strip.append(acc);
    for(const [value,label] of [[m?.wpm==null?'—':Math.round(m.wpm),'WPM'],[m?.attempts||'—','Reads']]){
      const cell=el('div','wg-metric');cell.append(el('strong','',String(value)),el('span','wg-metric-label',label));strip.append(cell);
    }
    return strip;
  }
  function makeCard(r,large=false){
    const article=el('article','wg-card'+(large?' wg-large':'')+(selection.has(r.key)?' wg-selected':''));
    const head=el('div','wg-card-head');head.append(el('strong','',name(r)),el('span','wg-words',r.text?wordCount(r.text)+' words':'未登録'));article.append(head);
    if(!r.text){article.append(el('div','wg-empty','英文はまだ登録されていません'));if(q('[data-metrics]').checked){const foot=el('div','wg-card-actions');foot.append(makeMetrics(r));article.append(foot);}return article;}
    const body=el('div','wg-passage');renderParagraphs(body,r.text,{color:q('[data-color]').checked,labels:large,ranges:r.ranges});article.append(body);
    const foot=el('div','wg-card-actions');
    if(q('[data-metrics]').checked)foot.append(makeMetrics(r));
    if(!large){foot.append(iconButton('expand','英文を拡大',()=>{mode='single';focusId=r.key;draw();}),iconButton(selection.has(r.key)?'check':'plus',selection.has(r.key)?'比較から除外':'比較に追加',()=>toggle(r),selection.has(r.key)?'is-active':''));foot.lastChild.setAttribute('aria-pressed',String(selection.has(r.key)));foot.lastChild.disabled=selection.size>=4&&!selection.has(r.key);}
    else{const copy=iconButton('copy','英文をコピー',async()=>{try{await navigator.clipboard.writeText(r.text);copy.dataset.tip='コピーしました';}catch{copy.dataset.tip='コピーできませんでした';}});foot.append(copy);}
    article.append(foot);return article;
  }
  function draw(){
    actions.replaceChildren();content.replaceChildren();content.style.setProperty('--wg-font',q('[data-font]').value+'px');q('[data-size]').textContent=q('[data-font]').value+'px';
    status.textContent=entries.filter(r=>r.text).length+' / '+entries.length+' 名登録 · '+selection.size+' 件選択';
    if(mode==='gallery'){
      const compare=iconButton('compare','選択した英文を比較（'+selection.size+'件）',()=>{mode='compare';draw();},'wg-primary');compare.append(el('span','',String(selection.size)));compare.disabled=selection.size<2;
      actions.append(compare,iconButton('reset','選択解除',()=>{selection.clear();draw();}));
      const grid=el('div','wg-grid');grid.style.setProperty('--wg-cols',q('[data-cols]').value);
      visible().forEach(r=>grid.append(makeCard(r)));
      if(!visible().length)grid.append(el('p','wg-empty','該当する生徒はいません。'));
      content.append(grid);
    }else{
      actions.append(iconButton('grid','全員一覧に戻る',returnGallery));
      const grid=el('div','wg-grid wg-comparison');
      const rows=mode==='single'?entries.filter(r=>r.key===focusId):entries.filter(r=>selection.has(r.key));
      grid.style.setProperty('--wg-cols',mode==='single'?1:rows.length===4?2:rows.length);
      if(mode==='single'){
        const registered=entries.filter(r=>r.text),current=registered.findIndex(r=>r.key===focusId);
        const prev=iconButton('left','前の生徒',()=>{focusId=registered[current-1].key;draw();});prev.disabled=current<=0;
        const next=iconButton('right','次の生徒',()=>{focusId=registered[current+1].key;draw();});next.disabled=current<0||current>=registered.length-1;actions.append(prev,next);
      }
      rows.forEach(r=>grid.append(makeCard(r,true)));content.append(grid);
    }
  }
  async function load(){
    const token=++request,a=eligible.find(a=>a.id===select.value);entries=[];selection.clear();mode='gallery';content.replaceChildren();actions.replaceChildren();
    if(!a){status.textContent='生徒入力型課題がありません。';return;}
    status.textContent='英文を読み込み中…';
    try{
      const roster=rosterFor(a),ids=roster.filter(r=>r.student.id).map(r=>r.student.id);
      if(!cache.has(a.id))cache.set(a.id,ids.length?await fetchTexts(a.id,ids):[]);
      if(token!==request||!d.open)return;
      const texts=new Map(cache.get(a.id).map(t=>[t.student_id,t]));
      entries=roster.map((metrics,i)=>{const r=metrics.student;return {key:r.id||'unlinked-'+i,ordinal:i+1,number:r.student_number,name:r.display_name||'名前未登録',text:texts.get(r.id)?.lesson_text||'',ranges:texts.get(r.id)?.focus_ranges||[],metrics};});draw();
    }catch{if(token===request&&d.open){status.textContent='英文を取得できませんでした。';actions.append(button('再試行',load));}}
  }
  select.onchange=load;
  for(const selector of ['[data-filter]','[data-cols]','[data-font]','[data-color]','[data-anon]','[data-metrics]'])q(selector).addEventListener('input',()=>{if(entries.length)draw();});
  q('[data-close]').onclick=()=>d.close();
  d.addEventListener('close',()=>{request++;cache.clear();d.remove();activeDialog=null;previousFocus?.focus();},{once:true});
  document.body.append(d);d.showModal();load();
}
