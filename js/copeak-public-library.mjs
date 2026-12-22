const answerKeys={
  "school-exam-1": "科学部。予算内で上履きも不要。",
  "school-exam-2": "植樹が最初。撮影はその九日後。",
  "school-exam-3": "標識の代わりに各木に青いリボンを結んだこと。",
  "school-exam-4": "遅れて来た父に気づき、会いに行くため。",
  "school-exam-5": "十一時の回。十一時五十五分着で五分の余裕。",
  "school-exam-6": "二百人から二百四十人に増加。バスがなかった場合と比較できる情報が必要。",
  "school-exam-7": "目的や段階に合う精度を選ぶ。初期には根本的な変更も提案しやすい。",
  "school-exam-8": "鉄道利用者とそれ以外で導入前後の変化を比較。鉄道利用者だけ大幅改善なら予鈴単独説は弱まる。"
};
const levelOrder=['A1','A2','B1','B2','C1','C2'];
export function normalizeCatalog(raw){
  const folders=new Map((raw.folders||[]).map(f=>[f.id,String(f.name||f.id)]));
  const seen=new Set(), retired=new Set(raw.retiredWritingTheaterSourceIds||[]);
  return (raw.items||[]).filter(i=>i&&typeof i.sourceId==='string'&&!retired.has(i.sourceId)&&!seen.has(i.sourceId)&&typeof i.eng==='string'&&i.eng.trim()&&(!i.type||i.type==='standard'||i.type==='text')&&seen.add(i.sourceId)).map(i=>({
    id:i.sourceId,title:String(i.title||'無題'),category:folders.get(i.folderId)||'その他',cefr:String(i.cefr||'未設定'),level:String(i.levelLabel||''),school:String(i.schoolLevel||''),lang:String(i.lang||'en-US'),words:i.eng.trim().split(/\s+/).length,text:i.eng.trim(),translation:String(i.jpn||''),tags:Array.isArray(i.tags)?i.tags.map(String):[],exclusions:Array.isArray(i.scoreExclusions)?i.scoreExclusions.map(String):[],targetWpm:Number(i.targetWpm)||null
  }));
}
export function queryCatalog(items,{search='',category='',level='',lang='',sort='title',direction=1}={}){
  const norm=s=>s.normalize('NFKC').replace(/[’‘]/g, "'").toLowerCase();const q=norm(search.trim());
  const rank=i=>{const n=levelOrder.indexOf(i.cefr.split('-')[0]);return n<0?99:n;};
  return items.filter(i=>(!category||i.category===category)&&(!level||i.cefr.split('-').includes(level)||i.cefr===level)&&(!lang||i.lang===lang)&&(!q||q.split(/\s+/).every(word=>norm([i.title,i.category,i.level,i.school,i.cefr,...i.tags,i.text,i.translation].join(' ')).includes(word)))).sort((a,b)=>{
    if(sort==='level'&&(rank(a)===99||rank(b)===99))return rank(a)-rank(b)||a.title.localeCompare(b.title);
    const delta=sort==='words'?a.words-b.words:sort==='level'?rank(a)-rank(b)||a.cefr.localeCompare(b.cefr):String(a[sort]||a.title).localeCompare(String(b[sort]||b.title));
    return direction*delta||a.title.localeCompare(b.title);
  });
}
export function readingItem(row,school){
  const item={cefr:'',level:school,school,lang:'en-US',exclusions:[],...row};
  if(row.turns){
    item.dialogue=row.turns.map(([speaker,text])=>({speaker,text}));
    item.text=item.dialogue.map(t=>t.text).join('\n');
    item.translation=row.turns.map(t=>t[2]).join('\n');
  }
  item.words=item.text.trim().split(/\s+/).length;
  return item;
}
export function writingItems(lib){
  return lib.models.map(m=>{
    const sep=m.format==='five-paragraph'?'\n\n':'\n';
    const goal=m.sdg?'SDG '+m.sdg+' · '+m.sdgJa:'一般テーマ';
    return readingItem({
      id:m.id,title:(m.sdg?'SDG '+m.sdg+' · ':'')+m.title,cefr:m.level,level:'',
      category:m.genre,goal,format:m.format==='five-paragraph'?'5段落':'短いモデル文',
      tags:[m.ja,goal],text:m.zones.map(z=>z.text).join(sep),translation:m.zones.map(z=>z.ja||'').join(sep),
      zones:m.zones.map(z=>({...z,label:lib.roles[z.role]?.[1]||z.role}))
    },'Writing Theater');
  });
}
export function openPublicLibrary(onSelect){
  const dialog=document.createElement('dialog');dialog.className='cpl-dialog';dialog.setAttribute('aria-labelledby','cpl-title');
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
  const button=(label,action,cls='cpl-button')=>{const b=el('button',cls,label);b.type='button';b.onclick=action;return b;};
  const shell=el('div','cpl-shell'),head=el('header','cpl-head'),title=el('h2','','Copeak Library');title.id='cpl-title';
  const intro=el('div');intro.append(title,el('p','','Copeak本体の公開教材から音読課題を選択'));head.append(intro,button('閉じる ×',()=>dialog.close()));
  const filters=el('div','cpl-filters'), search=el('input');search.placeholder='学年・文法・教材名';search.type='search';search.setAttribute('aria-label','教材検索');
  const select=(label)=>{const s=el('select');s.setAttribute('aria-label',label);return s;};
  const category=select('カテゴリー'),level=select('CEFRレベル'),lang=select('言語');
  const sort=select('並び順');for(const [v,t] of [['title:1','タイトル A–Z'],['title:-1','タイトル Z–A'],['category:1','カテゴリー順'],['level:1','レベル 易→難'],['level:-1','レベル 難→易'],['words:1','単語数 少→多'],['words:-1','単語数 多→少']])sort.add(new Option(t,v));
  filters.append(search,category,level,lang,sort);
  const count=el('p','cpl-count','教材を読み込み中…');count.setAttribute('role','status');
  const list=el('div','cpl-list'),preview=el('article','cpl-preview'),body=el('div','cpl-body');body.append(list,preview);
  const footer=el('footer','cpl-footer'),selection=el('span','','教材を選択してください');const use=button('この教材を使用',async()=>{if(chosen&&await onSelect(chosen)!==false)dialog.close()},'cpl-button cpl-primary');use.disabled=true;footer.append(selection,button('キャンセル',()=>dialog.close()),use);
  const tabs=el('div','cpl-filters cpl-series');
  const schools={e:'小学生',j:'中学生',h:'高校生'};
  let series='library',request=0;
  for(const [id,label] of [['library','通常教材'],['patterns','English Patterns'],['talks','RealTalk'],['writing','Writing Theater']]){
    const tab=button(label,()=>{if(series!==id){series=id;search.value='';load()}});
    tab.dataset.series=id;tabs.append(tab);
  }
  const grade=select('校種');
  for(const [id,name] of Object.entries(schools))grade.add(new Option(name,id));
  grade.value='j';grade.onchange=()=>load();tabs.append(grade);
  const topic=select('SDGs・テーマ'),format=select('文章形式');
  filters.append(topic,format);
  const rail=el('div','cpl-rail');rail.append(tabs,list);body.prepend(rail);
  shell.append(head,filters,count,body,footer);dialog.append(shell);document.body.append(dialog);
  let items=[],chosen=null;
  function options(s,values,label){s.replaceChildren(new Option(label,''),...values.map(v=>new Option(v,v)));}
  function drawPreview(){preview.replaceChildren();if(!chosen){preview.append(el('p','','教材を選ぶと本文をプレビューできます。'));return;}preview.append(el('small','',chosen.category+' · '+(chosen.cefr||chosen.school)+' · '+chosen.words+' words'),el('h3','',chosen.title),el('p','cpl-passage',chosen.text));
    const passage=preview.lastElementChild;
    preview.scrollTop=0;
    if(chosen.zones){
      passage.replaceChildren();
      for(const z of chosen.zones){
        const block=el('span','cpl-turn');
        block.append(el('b','',z.label),document.createTextNode(z.text),el('small','',z.ja));
        passage.append(block);
      }
    }else if(chosen.turns){
      passage.replaceChildren();
      preview.insertBefore(el('small','','二役を通して音読 · 話者名は採点対象外'),passage);
      for(const [speaker,en,ja] of chosen.turns){
        const line=el('span','cpl-turn');
        line.append(el('b','',speaker),document.createTextNode(en),el('small','',ja));passage.append(line);
      }
    }else if(chosen.focus){
      passage.replaceChildren();let pos=0;
      for(const [a,b] of chosen.focus){
        passage.append(document.createTextNode(chosen.text.slice(pos,a)),el('mark','',chosen.text.slice(a,b)));pos=b;
      }
      passage.append(document.createTextNode(chosen.text.slice(pos)));
    }if(chosen.tags.length)preview.append(el('p','',chosen.tags.join(' · ')));
    if(Object.hasOwn(answerKeys,chosen.id)){
      const key=el('details');key.append(el('summary','','先生用の解答例（配信対象外）'),el('p','cpl-passage',answerKeys[chosen.id]));preview.append(key);
    }
    if(chosen.translation&&!chosen.turns&&!chosen.zones){const tr=el('details');tr.open=true;tr.append(el('summary','','日本語訳'),el('p','cpl-passage',chosen.translation));preview.append(tr);}}
  function draw(){const [key,dir]=sort.value.split(':');const found=queryCatalog(items.filter(i=>series!=='writing'||((!topic.value||(topic.value==='SDGs 全17目標'?i.goal.startsWith('SDG '):i.goal===topic.value))&&(!format.value||i.format===format.value))),{search:search.value,category:category.value,level:level.value,lang:lang.value,sort:key,direction:Number(dir)});if(chosen&&!found.includes(chosen))chosen=null;if(!chosen)chosen=found[0]||null;count.textContent=found.length+' / '+items.length+' 教材';const scroll=list.scrollTop;list.replaceChildren();const header=el('div','cpl-row cpl-columns');for(const [key,label] of [['title','教材タイトル'],['category','カテゴリー'],['level','レベル'],['words','単語数']])header.append(button(label,()=>{const value=sort.value===key+':1'&&[...sort.options].some(o=>o.value===key+':-1')?key+':-1':key+':1';sort.value=value;draw();},'cpl-sort'));list.append(header);for(const i of found){const row=button('',()=>{chosen=i;draw();},'cpl-row cpl-item');row.setAttribute('aria-pressed',String(chosen?.id===i.id));row.append(el('strong','',i.title),el('span','',/^school-(grade|exam)-/.test(i.id)?i.school+' · '+i.tags[0]:i.category),el('span','',[i.cefr,i.level].filter(Boolean).join(' · ')),el('span','',i.words+' words'));list.append(row);}if(!found.length)list.append(el('p','cpl-empty','条件に一致する教材はありません。'));list.scrollTop=scroll;use.disabled=!chosen;selection.textContent=chosen?chosen.title:'教材を選択してください';drawPreview();}
  for(const control of [search,category,level,lang,sort,topic,format])control.addEventListener(control===search?'input':'change',draw);
  async function load(){
    const ticket=++request,standard=series==='library';
    for(const tab of tabs.querySelectorAll('button'))tab.setAttribute('aria-pressed',String(tab.dataset.series===series));
    const writing=series==='writing';
    grade.hidden=standard||writing;topic.hidden=format.hidden=!writing;
    topic.replaceChildren();format.replaceChildren();
    grade.style.display=grade.hidden?'none':'';
    sort.value='title:1';lang.hidden=!standard;level.hidden=series==='talks';
    search.placeholder=standard?'学年・文法・教材名':'場面・英語表現・日本語訳';
    items=[];chosen=null;category.replaceChildren();level.replaceChildren();lang.replaceChildren();
    draw();list.replaceChildren();count.textContent='教材を読み込み中…';
    try{
      if(writing){
        items=writingItems(window.CopeakWritingModels);
        options(topic,['SDGs 全17目標',...new Set(items.map(i=>i.goal).sort((a,b)=>a.localeCompare(b,'ja',{numeric:true})))],'全テーマ');
        options(format,['短いモデル文','5段落'],'全形式');
      }else{
      const response=await fetch(standard?'/api/copeak-library':'/assets/reading/'+series+'-'+grade.value+'.json?v=1222');
      if(!response.ok)throw Error();
      const data=await response.json();
      if(ticket!==request||!dialog.open)return;
      items=standard?normalizeCatalog(data):data.map(row=>readingItem(row,schools[grade.value]));
      }
      options(category,[...new Set(items.map(i=>i.category))].sort(),'全カテゴリー');
      options(level,standard?levelOrder.filter(l=>items.some(i=>i.cefr.split('-').includes(l))):[...new Set(items.map(i=>i.cefr).filter(Boolean))].sort(),'全レベル');
      options(lang,[...new Set(items.map(i=>i.lang))].sort(),'全言語');draw();
    }catch{
      if(ticket!==request)return;
      count.textContent='ライブラリの読み込みに失敗しました。';list.replaceChildren(button('再読み込み',load));
    }
  }
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();load();
}
