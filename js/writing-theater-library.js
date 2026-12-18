/* Writing Theater model library for native Classroom assignment editor. */
(function(){
'use strict';
const lib=window.CopeakWritingModels, type=document.getElementById('assignmentLessonType'), title=document.getElementById('assignmentTitle'), body=document.getElementById('assignmentText');
if(!lib||!type||!title||!body)return;
const el=(tag,txt)=>{const n=document.createElement(tag);if(txt)n.textContent=txt;return n;};
const panel=el('details');panel.className='wt-teacher-library';const summary=el('summary','✍️ Writing Theater — ライティング教材フォルダ');panel.append(summary);
const intro=el('p','ジャンルとモデル文を選び、構成を確認してから音読課題に取り込めます。');panel.append(intro);
const genres=el('select');genres.className='input';genres.setAttribute('aria-label','Writing genre');genres.append(new Option('すべてのジャンル','all'));[...new Set(lib.models.map(m=>m.genre))].forEach(g=>genres.append(new Option(g,g)));
const levels=el('select');levels.className='input';levels.setAttribute('aria-label','CEFR level');levels.append(new Option('すべてのレベル','all'));['A1','A2','B1','B2'].forEach(l=>levels.append(new Option(l,l)));
const formats=el('select');formats.className='input';formats.setAttribute('aria-label','Writing format');formats.append(new Option('すべての形式','all'),new Option('短いモデル文','short'),new Option('5-Paragraph Essay / 5段落','five-paragraph'));
const goals=el('select');goals.className='input';goals.setAttribute('aria-label','SDG topic');goals.append(new Option('すべてのテーマ','all'),new Option('SDGs 全17目標','sdgs'),new Option('一般テーマ','general'));[...new Map(lib.models.filter(m=>m.sdg).map(m=>[m.sdg,m])).values()].sort((a,b)=>a.sdg-b.sdg).forEach(m=>goals.append(new Option('SDG '+m.sdg+' · '+m.sdgJa,String(m.sdg))));
const models=el('select');models.className='input';models.setAttribute('aria-label','Writing model');
const preview=el('div');preview.className='wt-teacher-preview';
const btn=el('button','この教材を課題に取り込む');btn.type='button';btn.className='btn btn-light';
const status=el('p');status.setAttribute('role','status');
panel.append(goals,genres,levels,formats,models,preview,btn,status);type.closest('.field').after(panel);
function selected(){return lib.models.find(m=>m.id===models.value);}
function draw(){preview.replaceChildren();const m=selected();if(!m){btn.disabled=true;return;}btn.disabled=false;preview.append(el('strong',(m.sdg?'SDG '+m.sdg+' · '+m.sdgJa+' / ':'')+m.title+' · '+m.level+' / '+m.ja+(m.format==='five-paragraph'?' · 5段落 · '+m.zones.map(z=>z.text).join(' ').split(/\s+/).length+' words':'')));m.zones.forEach(z=>{const role=lib.roles[z.role];const block=el('div');block.className='wt-teacher-zone wt-'+role[2];block.append(el('b',role[0]+' / '+role[1]),el('p',z.text));if(z.ja){const ja=el('small',z.ja);ja.className='wt-teacher-ja';ja.lang='ja';block.append(ja);}preview.append(block);});}
function filter(){const prev=models.value;models.replaceChildren();const matches=lib.models.filter(m=>(goals.value==='all'||(goals.value==='sdgs'&&m.sdg)||(goals.value==='general'&&!m.sdg)||String(m.sdg)===goals.value)&&(genres.value==='all'||m.genre===genres.value)&&(levels.value==='all'||m.level===levels.value)&&(formats.value==='all'||(m.format||'short')===formats.value)).sort((a,b)=>(a.sdg||0)-(b.sdg||0)||['A1','A2','B1','B2'].indexOf(a.level)-['A1','A2','B1','B2'].indexOf(b.level)||a.title.localeCompare(b.title));matches.forEach(m=>models.append(new Option(m.level+' · '+(m.sdg?'SDG '+m.sdg+' · ':'')+(m.format==='five-paragraph'?'5段落 · ':'')+m.title,m.id)));if(matches.some(m=>m.id===prev))models.value=prev;if(!matches.length)models.append(new Option('条件に合う教材がありません',''));models.setAttribute('aria-label','Writing model / '+matches.length+'教材');draw();}
goals.addEventListener('change',()=>{genres.value='all';levels.value='all';formats.value='all';filter();});genres.addEventListener('change',filter);levels.addEventListener('change',filter);formats.addEventListener('change',filter);models.addEventListener('change',draw);
btn.addEventListener('click',()=>{const m=selected();if(!m)return;const translation=document.getElementById('assignmentTranslation');if((translation.value.trim()||title.value.trim()||body.value.trim()||type.value!=='text')&&!confirm('現在のタイトル・英文・和訳を置き換えますか？'))return;type.value='text';type.dispatchEvent(new Event('change',{bubbles:true}));title.value=(m.sdg?'SDG '+m.sdg+' · ':'')+m.title;body.value=m.zones.map(z=>z.text).join(m.format==='five-paragraph'?'\n\n':'\n');translation.value=m.zones.map(z=>z.ja||'').join(m.format==='five-paragraph'?'\n\n':'\n');
const lang=document.getElementById('assignmentLang'),exclusions=document.getElementById('assignmentScoreExclusions');
if(!Array.from(lang.options).some(o=>o.value==='en-US'))lang.add(new Option('English (US)','en-US'));
lang.value='en-US';exclusions.value='';
for(const field of [title,body,translation,lang,exclusions])field.dispatchEvent(new Event('input',{bubbles:true}));if(window.CopeakFocus?.restore)window.CopeakFocus.restore('assignmentText',[]);status.textContent='取り込み完了。対象クラス・期限・合格基準を確認して、通常どおり課題を登録してください。';});
filter();
})();
