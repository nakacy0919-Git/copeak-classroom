/* Shared by the reader, authoring form and Classroom. No external translation service. */
(function(root){
'use strict';
function split(text,ja=false){
 const parts=[];
 for(const line of String(text||'').trim().split(/\r?\n/)){
   const pattern=ja?/[。！？!?]+[」』”’）】"]*/gu:/[.!?]+["'”’）)\]]*(?=\s|$)/gu;
   let start=0;
   for(const hit of line.matchAll(pattern)){
     const end=hit.index+hit[0].length,fragment=line.slice(start,end).trim();
     if(!ja&&end<line.length&&/(?:\b(?:mr|mrs|ms|dr|prof|st|vs|e\.g|i\.e))\.$/i.test(fragment))continue;
     if(!ja&&/["”’]$/.test(fragment)&&/^\s+[a-z]/.test(line.slice(end)))continue;
     if(fragment)parts.push(fragment);
     start=end;
   }
   const rest=line.slice(start).trim();if(rest)parts.push(rest);
 }
 return parts;
}
function sentences(text){return split(text)}
const reviewed=new Map();
const key=(en,ja)=>[en,ja].map(s=>String(s||'').trim().replace(/\s+/g,' ')).join('\0');
function register(items){for(const [en,ja,lines] of items)reviewed.set(key(en,ja),lines)}
function pair(en,ja){
 ja=reviewed.get(key(en,ja))||ja;
 const english=sentences(en),lines=String(ja||'').trim().split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 const japanese=lines.length===english.length?lines:split(ja,true);
 return {english,japanese,matched:english.length>0&&english.length===japanese.length};
}
function node(tag,cls,text){
 const el=document.createElement(tag);el.className=cls;
 if(text!=null)el.textContent=text;
 return el;
}
function button(text,fn){
 const b=node('button','spBtn',text);b.type='button';b.onclick=fn;return b;
}
function mount(enId,jaId){
 const en=document.getElementById(enId),ja=document.getElementById(jaId);
 if(!en||!ja)return;
 const bar=node('div','spBar'),note=node('small','');
 const open=button('英文と訳をペアリング',()=>{
  const data=pair(en.value,ja.value);
  if(!data.english.length){en.focus();note.textContent='英文を入力してください。';return}
  const d=node('dialog','spEditor');d.setAttribute('aria-label','英文と和訳のペアリング');
  const head=node('header',''),list=node('div','spRows'),foot=node('footer','');
  const info=node('div','',data.matched?'文の順序で対応させました。確認後に適用し、教材または課題を保存してください。':'文数が異なります。下の原文を参照して各欄に訳を入力してください。');
  const source=node('details','spSource');source.open=!data.matched;
  source.append(node('summary','','貼り付けた和訳 · '+data.japanese.length+'文'),node('p','',ja.value||'和訳は未入力です'));
  head.append(node('strong','','英文と和訳 · '+data.english.length+'組'),info);
  list.append(source);
  const inputs=data.english.map((s,i)=>{
   const row=node('label',''),t=node('textarea','');
   t.value=data.matched?data.japanese[i]:'';
   t.placeholder='この文の訳を入力';t.rows=2;
   row.append(node('span','',(i+1)+'. '+s),t);list.append(row);return t;
  });
  const status=node('small','');status.setAttribute('role','status');
  foot.append(status,button('キャンセル',()=>d.close()),button('和訳欄に適用',()=>{
    const missing=inputs.find(t=>!t.value.trim());
    if(missing){status.textContent='空欄の訳があります';missing.focus();return}
    ja.value=inputs.map(t=>t.value.trim().replace(/[\r\n]+/g,' ')).join('\n');
    for(const ev of ['input','change'])ja.dispatchEvent(new Event(ev,{bubbles:true}));
    d.close();
  }));
  d.append(head,list,foot);d.onclose=()=>d.remove();document.body.append(d);d.showModal();
 });
 function hint(){
   const p=pair(en.value,ja.value);
   note.textContent=!ja.value.trim()?'和訳は1文1行でも入力できます':p.matched?p.english.length+'組 · 対応を確認できます':'英文 '+p.english.length+'文 / 訳 '+p.japanese.length+'文 · 要確認';
 }
 bar.append(open,note);ja.after(bar);
 for(const field of [ja,en])for(const event of ['input','change','focus'])field.addEventListener(event,hint);
 hint();
}
root.CopeakPairs={pair,split,register,node,button};
if(typeof document!=='undefined')document.addEventListener('DOMContentLoaded',()=>{
 mount('customEng','customJpn');mount('assignmentText','assignmentTranslation');
});
})(globalThis);
