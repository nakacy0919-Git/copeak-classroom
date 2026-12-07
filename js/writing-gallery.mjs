import {renderParagraphs,wordCount,splitParagraphs} from './writing-paragraphs.mjs';
let activeDialog;
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const button=(text,fn,cls='btn btn-light')=>{const b=el('button',cls,text);b.type='button';b.onclick=fn;return b;};
export function openWritingGallery({assignments,className,rosterFor,fetchTexts}) {
  if(activeDialog?.open){activeDialog.focus();return;}
  const previousFocus=document.activeElement;
  const d=el('dialog','wg-dialog');activeDialog=d;d.setAttribute('aria-label','Writing Gallery');
  d.innerHTML='<div class="wg-shell"><header class="wg-header"><div><small>COPEAK CLASSROOM · WRITING</small><h2>Writing Gallery</h2><p data-class></p></div><button type="button" class="btn btn-light" data-close>閉じる ×</button></header><div class="wg-controls"><label>課題 <select data-assignment class="input"></select></label><label>表示 <select data-filter class="input"><option value="all">全員</option><option value="done">登録済み</option><option value="pending">未登録</option></select></label><label>列数 <select data-cols class="input"><option>2</option><option>3</option><option selected>4</option><option>5</option></select></label><label>文字サイズ <input type="range" data-font min="12" max="26" value="15"><span data-size>15px</span></label><label class="wg-check"><input type="checkbox" data-color checked> 段落色分け</label><label class="wg-check"><input type="checkbox" data-anon> 投影用・匿名</label></div><div class="wg-bar"><span data-status role="status"></span><div data-actions></div></div><main class="wg-content" data-content></main></div>';
  const q=s=>d.querySelector(s),content=q('[data-content]'),select=q('[data-assignment]'),actions=q('[data-actions]'),status=q('[data-status]');
  q('[data-class]').textContent=className;
  const eligible=assignments.filter(a=>a.student_input_enabled);
  eligible.forEach(a=>{const o=el('option','',a.title||'無題');o.value=a.id;select.append(o);});
  let entries=[],selection=new Set(),mode='gallery',focusId=null,request=0; const cache=new Map();
  const name=(r)=>q('[data-anon]').checked?'作品 '+(r.number||r.ordinal):('No. '+(r.number||'—')+' '+r.name);
  const visible=()=>entries.filter(r=>q('[data-filter]').value==='all'||(q('[data-filter]').value==='done'?!!r.text:!r.text));
  const returnGallery=()=>{mode='gallery';focusId=null;draw();};
  function toggle(r){if(!r.text)return;if(selection.has(r.key))selection.delete(r.key);else if(selection.size<4)selection.add(r.key);draw();}
  function makeCard(r,large=false){
    const article=el('article','wg-card'+(large?' wg-large':'')+(selection.has(r.key)?' wg-selected':''));
    const head=el('div','wg-card-head');head.append(el('strong','',name(r)),el('span','wg-words',r.text?wordCount(r.text)+' words':'未登録'));article.append(head);
    if(!r.text){article.append(el('div','wg-empty','英文はまだ登録されていません'));return article;}
    const body=el('div','wg-passage');renderParagraphs(body,r.text,{color:q('[data-color]').checked,labels:large});article.append(body);
    const foot=el('div','wg-card-actions');
    if(!large){foot.append(button('拡大',()=>{mode='single';focusId=r.key;draw();}),button(selection.has(r.key)?'✓ 選択中':'比較に追加',()=>toggle(r)));foot.lastChild.disabled=selection.size>=4&&!selection.has(r.key);}
    else{const copy=button('英文をコピー',async()=>{try{await navigator.clipboard.writeText(r.text);copy.textContent='コピーしました';}catch{copy.textContent='コピーできませんでした';}});foot.append(copy);}
    article.append(foot);return article;
  }
  function draw(){
    actions.replaceChildren();content.replaceChildren();content.style.setProperty('--wg-font',q('[data-font]').value+'px');q('[data-size]').textContent=q('[data-font]').value+'px';
    status.textContent=entries.filter(r=>r.text).length+' / '+entries.length+' 名登録 · '+selection.size+' 件選択';
    if(mode==='gallery'){
      const compare=button('選択した英文を比較 ('+selection.size+')',()=>{mode='compare';draw();},'btn btn-primary');compare.disabled=selection.size<2;
      actions.append(compare,button('選択解除',()=>{selection.clear();draw();}));
      const grid=el('div','wg-grid');grid.style.setProperty('--wg-cols',q('[data-cols]').value);
      visible().forEach(r=>grid.append(makeCard(r)));
      if(!visible().length)grid.append(el('p','wg-empty','該当する生徒はいません。'));
      content.append(grid);
    }else{
      actions.append(button('← 全員一覧',returnGallery));
      const grid=el('div','wg-grid wg-comparison');
      const rows=mode==='single'?entries.filter(r=>r.key===focusId):entries.filter(r=>selection.has(r.key));
      grid.style.setProperty('--wg-cols',mode==='single'?1:rows.length===4?2:rows.length);
      if(mode==='single'){
        const registered=entries.filter(r=>r.text),current=registered.findIndex(r=>r.key===focusId);
        const prev=button('← 前の生徒',()=>{focusId=registered[current-1].key;draw();});prev.disabled=current<=0;
        const next=button('次の生徒 →',()=>{focusId=registered[current+1].key;draw();});next.disabled=current<0||current>=registered.length-1;actions.append(prev,next);
      }
      rows.forEach(r=>grid.append(makeCard(r,true)));content.append(grid);
    }
  }
  async function load(){
    const token=++request,a=eligible.find(a=>a.id===select.value);entries=[];selection.clear();mode='gallery';content.replaceChildren();actions.replaceChildren();
    if(!a){status.textContent='生徒入力型課題がありません。';return;}
    status.textContent='英文を読み込み中…';
    try{
      const roster=rosterFor(a),ids=roster.filter(r=>r.id).map(r=>r.id);
      if(!cache.has(a.id))cache.set(a.id,ids.length?await fetchTexts(a.id,ids):[]);
      if(token!==request||!d.open)return;
      const texts=new Map(cache.get(a.id).map(t=>[t.student_id,t.lesson_text]));
      entries=roster.map((r,i)=>({key:r.id||'unlinked-'+i,ordinal:i+1,number:r.student_number,name:r.display_name||'名前未登録',text:texts.get(r.id)||''}));draw();
    }catch{if(token===request&&d.open){status.textContent='英文を取得できませんでした。';actions.append(button('再試行',load));}}
  }
  select.onchange=load;
  for(const selector of ['[data-filter]','[data-cols]','[data-font]','[data-color]','[data-anon]'])q(selector).addEventListener('input',()=>{if(entries.length)draw();});
  q('[data-close]').onclick=()=>d.close();
  d.addEventListener('close',()=>{request++;cache.clear();d.remove();activeDialog=null;previousFocus?.focus();},{once:true});
  document.body.append(d);d.showModal();load();
}
