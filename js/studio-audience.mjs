// null means whole class. An empty list must never become a whole-class delivery.
export function batches(entries){
  if(!entries.length)throw Error('配布クラスを選んでください。');
  const all=[],groups=[],seen=new Set();
  for(const [id,ids] of entries){
    if(!id||seen.has(id))throw Error('配布クラスを確認してください。');
    seen.add(id);
    if(ids===null)all.push(id);
    else{
      if(!Array.isArray(ids)||!ids.length||ids.some(x=>!x))throw Error('各クラスの生徒を選んでください。');
      groups.push({classes:[id],students:[...new Set(ids)]});
    }
  }
  if(all.length)groups.unshift({classes:all,students:[]});
  return groups;
}
export async function saveGroups(sb,insert,row,groups,publish){
  const ids=[];
  let publishing=false;
  try{
    for(const group of groups){
      const targeted=group.students.length>0;
      if(targeted){
        const {data,error}=await sb.from('class_members').select('student_id').eq('class_id',group.classes[0]);
        if(error)throw error;
        const members=new Set(data.map(x=>x.student_id));
        if(group.students.some(id=>!members.has(id)))throw Error('所属が変更されています。名簿を確認してください。');
      }
      const {data,error}=await insert(sb,{...row,class_id:group.classes[0],audience_type:targeted?'targeted':'class',is_published:false});
      if(error||!data?.id)throw error||Error('下書きを保存できませんでした。');
      ids.push(data.id);
      for(const [name,args] of [['set_assignment_classes',{p_class_ids:group.classes}],['set_assignment_targets',{p_student_ids:group.students}]]){
        const result=await sb.rpc(name,{p_assignment_id:data.id,...args});
        if(result.error)throw result.error;
      }
      const links=await sb.from('assignment_classes').select('class_id').eq('assignment_id',data.id);
      if(links.error)throw links.error;
      const assigned=new Set(links.data.map(x=>x.class_id));
      if(assigned.size!==group.classes.length||group.classes.some(id=>!assigned.has(id)))throw Error('配布クラスの保存内容が一致しません。');
      if(targeted){
        const check=await sb.from('assignment_targets').select('student_id').eq('assignment_id',data.id);
        if(check.error)throw check.error;
        const actual=new Set(check.data.map(x=>x.student_id));
        if(actual.size!==group.students.length||group.students.some(id=>!actual.has(id)))throw Error('対象生徒を確認できませんでした。');
      }
    }
    if(publish){
      publishing=true;
      const result=await sb.from('assignments').update({is_published:true}).in('id',ids).select('id');
      if(result.error||result.data?.length!==ids.length)throw result.error||Error('公開数が一致しません。');
    }
    return ids;
  }catch(e){
    if(publishing)throw Error('公開結果を確認できません。再配信の前に各クラスの課題一覧をご確認ください。 '+e.message);
    if(ids.length)throw Error('公開を中止しました。作成済みの非公開下書きを確認してください。 '+e.message);
    throw e;
  }
}
export function mountAudience({host,primary,classes,roster}){
  const selected=new Map([[primary,null]]);
  const labels=new Map();
  const el=(tag,text='',cls='')=>{const e=document.createElement(tag);e.textContent=text;e.className=cls;return e};
  function button(label,fn,cls=''){const b=el('button',label,cls);b.type='button';b.onclick=fn;return b}
  const title=id=>{
    const c=classes().find(x=>x.id===id);
    if(!c)return '利用できないクラス';
    const same=classes().filter(x=>x.name===c.name);
    return (c.name||'クラス')+(same.length>1?' ('+(same.indexOf(c)+1)+')':'');
  };
  function popup(name){
    const d=el('dialog','','as-pop audience-modal');
    const bar=el('div','','as-bar');bar.append(el('h2',name),button('閉じる ×',()=>d.close()));
    d.setAttribute('aria-label',name);d.append(bar);document.body.append(d);
    d.onclose=()=>d.remove();d.showModal();return d;
  }
  function selectClasses(){
    const d=popup('配布クラスを選択'),pending=new Set(selected.keys()),list=el('div','','audience-list');
    const search=el('input','','input');search.placeholder='クラス名で検索';
    const done=button('',()=>{
      for(const id of selected.keys())if(!pending.has(id))selected.delete(id);
      for(const id of pending)if(!selected.has(id))selected.set(id,null);
      d.close();draw();
    },'btn btn-primary');
    function render(){
      list.replaceChildren();
      for(const c of classes().filter(x=>(x.name||'').includes(search.value.trim()))){
        const b=button(title(c.id)+(c.id===primary?' ・現在':c.teacher_id!==classes().find(x=>x.id===primary)?.teacher_id?' ・共同担当':''),()=>{
          if(!pending.delete(c.id))pending.add(c.id);
          b.setAttribute('aria-pressed',pending.has(c.id));count();
        });
        b.setAttribute('aria-pressed',pending.has(c.id));list.append(b);
      }
      count();
    }
    function count(){done.disabled=!pending.size;done.textContent=pending.size+'クラスを決定'}
    search.oninput=render;d.append(search,list,done);render();
  }
  async function choose(id){
    const d=popup(title(id)+' ｜ 生徒を選択'),status=el('p','名簿を読み込み中…');
    d.append(status);
    try{
      const members=await roster(id);
      if(!d.open)return;
      if(!members.length){status.textContent='登録済みの生徒がいません。';return}
      const pending=new Set(selected.get(id)||[]),search=el('input','','input'),list=el('div','','audience-list');
      search.placeholder='出席番号・氏名で検索';
      const done=button('',()=>{
        if(!pending.size||!selected.has(id))return;
        selected.set(id,[...pending]);labels.set(id,members);d.close();draw();
      },'btn btn-primary');
      const filter=()=>members.filter(m=>m.label.normalize('NFKC').toLowerCase().includes(search.value.normalize('NFKC').trim().toLowerCase()));
      function count(){done.disabled=!pending.size||[...pending].some(k=>!members.some(m=>m.id===k));done.textContent=pending.size+'人を決定';status.textContent=members.length+'人中 '+pending.size+'人を選択'}
      function render(){
        list.replaceChildren();
        for(const m of filter()){
          const b=button(m.label,()=>{if(!pending.delete(m.id))pending.add(m.id);b.setAttribute('aria-pressed',pending.has(m.id));count()});
          b.setAttribute('aria-pressed',pending.has(m.id));list.append(b);
        }
        count();
      }
      search.oninput=render;
      const tools=el('div','','as-bar');tools.append(button('表示中を全選択',()=>{filter().forEach(m=>pending.add(m.id));render()}),button('すべて解除',()=>{pending.clear();render()}),status);
      d.append(search,tools,list,done);render();
    }catch{status.textContent='名簿を取得できませんでした。選択は変更していません。'}
  }
  function draw(){
    host.replaceChildren(button('配布クラスを選択　＋',selectClasses,'btn btn-primary'),el('strong','　'+selected.size+'クラス'));
    const list=el('div','','audience-tags');
    for(const [id,ids] of selected){
      const row=el('div','','audience-row');
      const full=button('全員',()=>{selected.set(id,null);draw()});
      const some=button(ids?'個別 '+ids.length+'人':'個別',()=>choose(id));
      full.setAttribute('aria-pressed',ids===null);some.setAttribute('aria-pressed',ids!==null);
      row.append(el('strong',title(id)),full,some);list.append(row);
    }
    host.append(list,el('small','個別配布の課題はクラスごとに保存されます。'));
  }
  draw();
  return {
    draw,
    plan(){
      if([...selected.keys()].some(id=>!classes().some(c=>c.id===id)))throw Error('配布クラスを選び直してください。');
      return batches([...selected]);
    },
    summary(){return [...selected].map(([id,ids])=>title(id)+'　'+(ids===null?'全員':ids.length+'人（'+labels.get(id).filter(m=>ids.includes(m.id)).map(m=>m.label).join('、')+'）')).join('\n')}
  };
}
