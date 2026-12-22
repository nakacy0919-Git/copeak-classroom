/* Assignment Studio: progressively disclose the existing form without duplicating its fields. */
(() => {
  const $ = id => document.getElementById(id);
  const editor = $('assignmentEditor');
  if (!editor) return;
  const main = editor.querySelector('.assignment-editor-main');
  const side = editor.querySelector('.assignment-editor-sidebar');
  const layout = editor.querySelector('.assignment-editor-layout');
  const footer = editor.querySelector('.assignment-editor-bottom');
  let recipients=null;
  const audience=document.createElement('section');audience.id='studioAudience';side.prepend(audience);
  const publish = $('publishAssignment');
  const cancel = $('cancelAssignment');
  const labels = ['基本情報','音読教材','練習・評価','教材の拡張','確認・配信'];
  const hints = ['配信するクラスと期限を設定します。','音読する文章を用意します。','練習方法と採点条件を設定します。','必要に応じて音声や画像などを追加します。','生徒に表示する内容と配信条件を確認します。'];
  let step = 0, simple = true, editing = false, library = [], previousFocus = null, draftKey = null, duplicate = null, draftTimer = null;
  const backdrop=document.createElement('div');backdrop.className='studio-backdrop';backdrop.hidden=true;editor.before(backdrop);
  const node = (tag, cls, text) => {const el=document.createElement(tag); if(cls)el.className=cls; if(text)el.textContent=text; return el;};
  const btn = (text, fn, cls='btn btn-light') => {const b=node('button',cls,text);b.type='button';b.addEventListener('click',fn);return b;};
  const head=node('header','studio-head');
  const title=node('h2','','Assignment Studio');
  title.id='studioTitle';
  const top=node('div','studio-top');top.append(title,btn('閉じる ×',()=>{if(!publish.disabled){storeDraft();cancel.click();}}));
  const modes=node('div','studio-modes');
  const quick=btn('かんたん配信',()=>{simple=true;show(step===2||step===3?1:step);});
  const advanced=btn('詳細設定',()=>{simple=false;show(step);});
  modes.append(quick,advanced);
  const steps=node('nav','studio-steps');steps.setAttribute('aria-label','課題作成手順');
  const heading=node('div','studio-heading');
  top.insertBefore(modes,top.lastChild);head.append(top,steps,heading);editor.prepend(head);
  editor.setAttribute('role','dialog');editor.setAttribute('aria-modal','true');editor.setAttribute('aria-labelledby','studioTitle');
  const preview=node('section','studio-preview');layout.append(preview);
  function popup(label,wide=false){
    const d=node('dialog','as-pop'+(wide?' as-calendar':''));
    d.setAttribute('aria-label',label);
    const bar=node('div','as-bar');
    bar.append(node('h2','',label),btn('閉じる ×',()=>d.close()));
    d.append(bar);document.body.append(d);
    d.addEventListener('close',()=>d.remove(),{once:true});
    return d;
  }
  function chooseMode(){
    const d=popup('課題の作り方を選択');
    for(const [easy,name,help] of [[true,'かんたん配信','基本情報と音読教材を選び、確認して配信'],[false,'詳細設定','練習方法・合格基準・音声や画像も設定']]){
      const b=btn('',()=>{simple=easy;d.close('start');show(0);$('assignmentTitle').focus()},'as-choice');
      b.append(node('span','',easy?'3 STEP':'5 STEP'),node('strong','',name),node('small','',help));d.append(b);
    }
    d.onclose=()=>{if(d.returnValue!=='start')cancel.click()};
    d.showModal();
  }
  function chooseTitle(item){
    const current=$('assignmentTitle').value.trim();
    const filled=$('assignmentTranslation').value.trim()||$('assignmentText').value.trim()||
      [...editor.querySelectorAll('.assignment-dialogue-text')].some(el=>el.value.trim());
    if(!filled&&(!current||current===item.title))return Promise.resolve(item.title);
    const d=popup('教材の取り込み');
    d.append(node('p','',filled?'本文・和訳・採点除外を置き換えます。使うタイトルを選んでください。':'配信するタイトルを選んでください。'));
    for(const [key,label,value] of [['keep','先生のタイトル',current],['use','教材のタイトル',item.title]]){
      if(!value||(key==='keep'&&value===item.title))continue;
      const b=btn('',()=>d.close(key),'as-choice');
      b.append(node('small','',label),node('strong','',value));d.append(b);
    }
    d.showModal();
    return new Promise(resolve=>{d.onclose=()=>resolve(d.returnValue==='keep'?current:d.returnValue==='use'?item.title:null)});
  }
  const pad=n=>String(n).padStart(2,'0');
  const dateText=x=>x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate());
  let keepDue=false;
  const scheduleButtons=[];
  function syncDates(){
    for(const [input,b] of scheduleButtons)b.textContent=input.value?input.value.slice(0,16).replace('T','  ').replaceAll('-','/'):'日時を選択';
  }
  function calendar(input,label){
    const d=popup(label,true),value=new Date(input.value||Date.now());
    value.setMinutes(Math.ceil(value.getMinutes()/15)*15,0,0);
    let view=new Date(value.getFullYear(),value.getMonth(),1);
    const grid=node('div','as-date-grid'),left=node('section'),right=node('section');
    const nav=node('div','as-bar'),days=node('div','as-days'),caption=node('strong');
    function shift(n){view.setMonth(view.getMonth()+n);paint()}
    nav.append(btn('‹ 前月',()=>shift(-1)),caption,btn('翌月 ›',()=>shift(1)));
    left.append(nav,days);grid.append(left,right);
    const out=node('strong'),foot=node('div','as-bar');
    foot.append(out,btn('決定',()=>{
      const previousDue=$('assignmentDue').value;
      if(input.id==='assignmentDue')keepDue=true;
      input.value=dateText(value)+'T'+pad(value.getHours())+':'+pad(value.getMinutes());
      for(const name of ['input','change'])input.dispatchEvent(new Event(name,{bubbles:true}));
      if(input.id==='assignmentRelease'&&keepDue&&previousDue){
        $('assignmentDue').value=previousDue;
        $('assignmentDue').dispatchEvent(new Event('input',{bubbles:true}));
      }
      syncDates();d.close();
    },'btn btn-primary'));
    function paint(){
      caption.textContent=view.getFullYear()+'年 '+(view.getMonth()+1)+'月';
      days.replaceChildren(...Array.from('日月火水木金土',x=>node('small','',x)));
      for(let i=0;i<view.getDay();i++)days.append(node('span'));
      const y=view.getFullYear(),m=view.getMonth();
      for(let i=1;i<=new Date(y,m+1,0).getDate();i++){
        const x=new Date(y,m,i),b=btn(i,()=>{value.setFullYear(y,m,i);paint()},'as-cell');
        b.setAttribute('aria-pressed',String(dateText(value)===dateText(x)));
        if(dateText(x)===dateText(new Date()))b.classList.add('as-today');
        days.append(b);
      }
      right.replaceChildren();
      for(const [unit,count,stepSize] of [['時',24,1],['分',4,15]]){
        const group=node('div',unit==='時'?'as-hours':'as-minutes');
        for(let i=0;i<count;i++){
          const n=i*stepSize,b=btn(pad(n),()=>{if(unit==='時')value.setHours(n);else value.setMinutes(n);paint()},'as-cell');
          b.setAttribute('aria-pressed',String(n===(unit==='時'?value.getHours():value.getMinutes())));group.append(b);
        }
        right.append(node('strong','',unit),group);
      }
      out.textContent=dateText(value).replaceAll('-','/')+'　'+pad(value.getHours())+':'+pad(value.getMinutes());
    }
    d.append(grid,foot);paint();d.showModal();
  }
  for(const [id,label] of [['assignmentRelease','公開日時'],['assignmentDue','締切日時']]){
    const input=$(id),b=btn('',()=>calendar(input,label),'as-time');
    input.hidden=true;input.after(b);b.setAttribute('aria-label',label+'を選択');scheduleButtons.push([input,b]);
  }
  async function importReading(item){
    const selectedTitle=await chooseTitle(item);
    if(!selectedTitle)return false;
        if(![...$('assignmentLang').options].some(o=>o.value===item.lang))$('assignmentLang').add(new Option(item.lang,item.lang));
        apply({assignmentTitle:selectedTitle,assignmentLessonType:item.dialogue?'dialogue':'text',assignmentText:item.dialogue?'':item.text,assignmentTranslation:item.translation,assignmentLang:item.lang,assignmentScoreExclusions:item.exclusions.join('\n')},['assignmentTitle','assignmentLessonType','assignmentText','assignmentTranslation','assignmentLang','assignmentScoreExclusions']);
        if(item.dialogue){
          const rows=$('assignmentDialogueLines');
          for(const row of [...rows.children].slice(2))row.remove();
          while(rows.children.length<item.dialogue.length){
            const before=rows.children.length;
            $('addAssignmentDialogueLine').click();
            if(rows.children.length===before)throw Error('Dialogue editor unavailable');
          }
          item.dialogue.forEach(({speaker,text},i)=>{
            const row=rows.children[i];
            row.querySelector('.assignment-dialogue-speaker').value=speaker;
            row.querySelector('.assignment-dialogue-text').value=text;
          });
        }
        window.CopeakFocus?.restore('assignmentText',item.focus||[]);
        $('assignmentText').dispatchEvent(new Event('input',{bubbles:true}));
    $('nameReport')?.remove();libraryBox.closest('dialog')?.close();show(1);storeDraft();return true;
  }
  const publicLibrary=btn('Copeak Library　＋ 教材を選ぶ',async()=>{
    try{
      const {openPublicLibrary}=await import('./copeak-public-library.mjs?v=studio22');
      openPublicLibrary(importReading);
    }catch(e){err.textContent='教材ライブラリを開けませんでした。再度お試しください。'}
  },'btn cpl-launch');
  const libraryBox=node('section','studio-library');
  const sources=node('div','studio-sources');
  const previous=btn('過去の課題',()=>{
    const d=popup('過去の課題から選ぶ');d.classList.add('as-history');
    d.append(libraryBox);d.showModal();search.focus();
  },'as-source');
  publicLibrary.textContent='Copeak Library';publicLibrary.className='as-source';
  publicLibrary.append(node('small','','公開教材・会話・ライティング'));
  previous.append(node('small','','以前の教材を検索・再利用'));
  sources.append(publicLibrary,previous);main.prepend(sources);
  const search=node('input','input');search.placeholder='教材タイトルを検索';search.setAttribute('aria-label','教材タイトルを検索');
  const results=node('div','studio-library-results');libraryBox.append(search,results);
  const libraryFilter=node('select','input');libraryFilter.setAttribute('aria-label','教材の種類');
  for(const [v,t] of [['all','すべて'],['text','通常テキスト'],['dialogue','会話文'],['draft','下書き']])libraryFilter.add(new Option(t,v));
  libraryBox.insertBefore(libraryFilter,results);
  const renderLibrary=()=>{
    results.replaceChildren();
    const q=search.value.trim().toLowerCase();
    const items=library.filter(a=>(a.title||'').toLowerCase().includes(q)&&(libraryFilter.value==='all'||(libraryFilter.value==='draft'?!a.is_published:(a.lesson_type||'text')===libraryFilter.value)));
    if(!items.length)results.append(node('p','muted','該当する過去の教材はありません。'));
    items.forEach(a=>{
      const row=node('article','studio-library-row'), info=node('div');
      info.append(node('strong','',a.title||'無題'),node('small','muted', (a.student_input_enabled?'生徒入力型':a.lesson_type==='dialogue'?'会話文':'音読')+' · '+(a.is_published?'公開済み':'下書き')+' · '+(a.lesson_text||'').trim().split(/\s+/).filter(Boolean).length+' words'));
      const copy=btn('複製して編集',async()=>{
        if(!duplicate||!confirm('元の教材・音声・画像・練習設定を現在のクラスの非公開下書きとして複製します。配信日時と対象は改めて確認してください。'))return;
        copy.disabled=true;
        try{libraryBox.closest('dialog')?.close();await duplicate(a);}catch(e){err.textContent=e.message||String(e);}finally{copy.disabled=false;}
      });
      row.append(info);
      if(!a.student_input_enabled&&!editing){
        row.append(btn('本文を使用',()=>importReading({
          title:a.title||'無題',text:a.lesson_text||'',translation:a.lesson_translation||'',
          dialogue:a.lesson_type==='dialogue'?a.lesson_dialogue:null,lang:a.lesson_lang||'en-US',
          exclusions:a.score_exclusions||[],focus:window.CopeakFocus?.fromUrl(a.copeak_url||'',a.lesson_text||'')
        })));
      }
      row.append(copy);results.append(row);
    });
  };
  libraryFilter.addEventListener('change',renderLibrary);
  search.addEventListener('input',renderLibrary);
  const draftStatus=node('span','studio-draft-status');
  const draftRestore=btn('下書きを復元',()=>restoreDraft());
  const draftDiscard=btn('下書きを削除',()=>{if(confirm('この端末の未配信の入力内容を削除しますか？')){removeDraft();refreshDraft();}});
  modes.append(draftStatus,draftRestore,draftDiscard);
  const draftFields=['assignmentTitle','assignmentLessonType','assignmentStudentInputInstructions','assignmentText','assignmentTranslation','assignmentLang','assignmentRelease','assignmentDue','assignmentPublished','assignmentPracticeMode','assignmentModeLocked','assignmentPacedTargetWpm','assignmentVanishLevel','assignmentPassEnabled','assignmentPassAccuracy','assignmentPassWpm','assignmentScoreExclusions','assignmentYoutubeUrl','assignmentYoutubeStart','assignmentYoutubeEnd','assignmentYoutubeLoop'];
  const templateFields=['assignmentPracticeMode','assignmentModeLocked','assignmentPacedTargetWpm','assignmentVanishLevel','assignmentPassEnabled','assignmentPassAccuracy','assignmentPassWpm','assignmentLang'];
  const snapshot=ids=>Object.fromEntries(ids.map(id=>[id,$(id)?.type==='checkbox'?$(id).checked:$(id)?.value]));
  const read=k=>{try{return k?JSON.parse(localStorage.getItem(k)||'null'):null;}catch{return null;}};
  function write(k,data){try{if(!k)return false;localStorage.setItem(k,JSON.stringify(data));return true;}catch{return false;}}
  function apply(values,ids){for(const id of ids){const el=$(id);if(!el||!Object.hasOwn(values,id))continue;if(el.type==='checkbox')el.checked=Boolean(values[id]);else el.value=values[id]??'';el.dispatchEvent(new Event('change',{bubbles:true}));}}
  function refreshDraft(){const exists=!editing&&Boolean(read(draftKey));draftRestore.hidden=!exists;draftDiscard.hidden=!exists;draftStatus.textContent=exists?'端末に下書きあり':'';}
  function removeDraft(){clearTimeout(draftTimer);try{if(draftKey)localStorage.removeItem(draftKey);}catch{}}
  function storeDraft(){if(editing||!draftKey||editor.classList.contains('hidden'))return;const data=snapshot(draftFields);if(!['text','student_input'].includes(data.assignmentLessonType))return;if(!data.assignmentTitle&&!data.assignmentText)return;if(data.assignmentLessonType==='text')data.focus=window.CopeakFocus?.get('assignmentText',data.assignmentText.trim());if(write(draftKey,data)){draftStatus.textContent='端末に自動保存済み';draftRestore.hidden=false;draftDiscard.hidden=false;}}
  function restoreDraft(){const data=read(draftKey);if(!data||editing)return;if(!confirm('端末に保存したテキスト課題を復元しますか？ 添付ファイル・配信先は再確認してください。'))return;apply(data,draftFields);keepDue=true;window.CopeakFocus?.restore('assignmentText',data.focus||[]);simple=false;show(0);draftStatus.textContent='復元しました。添付ファイル・配信先を再確認してください。';}
  const template=node('section','studio-template');template.append(node('strong','','練習設定テンプレート'),node('small','muted','この端末に現在の練習・評価設定を保存し、次の課題に再利用できます。'));
  const templateRow=node('div','studio-template-actions');
  const templateSave=btn('現在の設定を保存',()=>{if(write(draftKey&&draftKey+':template',snapshot(templateFields)))templateStatus.textContent='設定を保存しました。';else templateStatus.textContent='設定を保存できませんでした。';});
  const templateApply=btn('保存した設定を適用',()=>{const data=read(draftKey&&draftKey+':template');if(data){apply(data,templateFields);templateStatus.textContent='設定を適用しました。';}else templateStatus.textContent='保存済みの設定がありません。';});
  const templateStatus=node('small','muted');templateRow.append(templateSave,templateApply);template.append(templateRow,templateStatus);main.append(template);
  editor.addEventListener('input',()=>{clearTimeout(draftTimer);draftTimer=setTimeout(storeDraft,400);});
  editor.addEventListener('change',()=>{clearTimeout(draftTimer);draftTimer=setTimeout(storeDraft,400);});
  $('assignmentTitle').placeholder='次の画面で教材名を使う場合は空欄で進めます';
  const field=id=>$(id)?.closest('.field');
  const card=id=>$(id)?.closest('.assignment-editor-sidebar-card');
  const mark=(el,n)=>{if(el)el.dataset.studioStep=n;};
  function classify(){
    [...main.children,...side.children].forEach(el=>mark(el,1));
    mark(field('assignmentTitle'),step===1?1:0);mark(field('assignmentLessonType'),0);mark(card('assignmentAudienceClass'),recipients?'unused':0);mark(card('assignmentClassList'),recipients?'unused':0);mark(audience,recipients?0:'unused');
    const schedule=side.querySelector('.assignment-schedule-grid')||main.querySelector('.assignment-schedule-grid');
    if(schedule){main.append(schedule);mark(schedule,0);}
    const translation=field('assignmentTranslation');
    if(translation.parentElement!==side)side.append(translation);
    const names=field('assignmentScoreExclusions');
    if(names.parentElement!==side)side.append(names);
    if($('assignmentPracticeModeCard').parentElement!==main)main.insertBefore($('assignmentPracticeModeCard'),template);
    mark(template,2);mark(names, $('assignmentLessonType').value==='student_input' ? 'unused' : 1);mark($('assignmentPracticeModeCard'),2);mark($('assignmentPassCriteriaCard'),2);
    // The media cards and their sibling panels must share the same wizard step.
    for (const id of ['assignmentMediaTools','assignmentYoutubePanel','assignmentAudioPanel','assignmentImagePanel']) mark($(id),3);
    mark(field('assignmentThumbnailInput'),3);
    mark(card('assignmentPublished'),0);mark(card('assignmentLang'),1);mark($('assignmentDeliverySafety'),4);
    mark(sources,1);publicLibrary.hidden=editing;
    if($('assignmentLessonType').value==='student_input'){mark(main.querySelector('.wt-teacher-library'),'unused');mark(field('assignmentTranslation'),'unused');}
    mark(preview,4);
  }
  const back=btn('← 戻る',()=>go(-1));
  const next=btn('次へ →',()=>go(1),'btn btn-primary');
  const actions=footer.querySelector('.editor-actions');actions.prepend(back);actions.append(next);
  const err=node('div','studio-error');err.setAttribute('role','alert');heading.after(err);
  function validate(n){
    if(n===0){

      const r=$('assignmentRelease').value,d=$('assignmentDue').value;
      if(!r||!d||new Date(d)<=new Date(r))return '公開日時と締切日時を確認してください。';
      if(recipients){try{recipients.plan()}catch(e){return e.message}}
      else if($('assignmentAudienceTargeted').checked&&!editor.querySelector('.assignment-target-student:checked'))return '配布する生徒を選択してください。';
    }
    if(n===1){
      if(!$('assignmentTitle').value.trim())return '教材タイトルを入力するか、教材を選んでください。';
      const type=$('assignmentLessonType').value;
      if(type==='dialogue'){
        const lines=[...editor.querySelectorAll('.assignment-dialogue-line')];
        if(lines.filter(l=>l.querySelector('.assignment-dialogue-speaker').value.trim()&&l.querySelector('.assignment-dialogue-text').value.trim()).length<2)return '話者とセリフを2行以上入力してください。';
      }else if(type==='self_intro')return '自己紹介教材は現在、画面内の下書き保存をご利用ください。';
      else if(type!=='student_input'&&!$('assignmentText').value.trim())return '音読する本文を入力してください。';
    }
    return '';
  }
  function go(dir){
    if(dir>0){const msg=validate(step);if(msg){err.textContent=msg;return;}}
    const route=simple?[0,1,4]:[0,1,2,3,4];show(route[route.indexOf(step)+dir]??step);
  }
  function drawPreview(){
    preview.replaceChildren();
    const passage=node('article','studio-passage');
    passage.append(node('small','muted','生徒向け教材プレビュー'),node('h3','',$('assignmentTitle').value));
    const dialogue=$('assignmentLessonType').value==='dialogue';
    const text=$('assignmentLessonType').value==='student_input'?($('assignmentStudentInputInstructions').value||'生徒が自分の英文を貼り付けて音読します。'):dialogue?[...editor.querySelectorAll('.assignment-dialogue-line')].map(l=>l.querySelector('.assignment-dialogue-speaker').value+': '+l.querySelector('.assignment-dialogue-text').value).join('\n'):$('assignmentText').value;
    passage.append(node('p','studio-body',text));
    if($('assignmentTranslation').value)passage.append(node('p','studio-body muted',$('assignmentTranslation').value));
    const thumb=$('assignmentThumbnailPreview');if(thumb?.src){const image=node('img','studio-thumb');image.src=thumb.src;image.alt='教材サムネイル';passage.prepend(image);}
    const summary=node('section','studio-summary');summary.append(node('h3','','配信設定'));
    const info=[['配信クラス',$('assignmentClassSummary').textContent],['対象',$('assignmentAudienceTargeted').checked?$('assignmentTargetSummary').textContent:'クラス全員'],['公開日時',$('assignmentRelease').value.replace('T',' ')],['締切',$('assignmentDue').value.replace('T',' ')],['公開',$('assignmentPublished').checked?'公開する':'非公開で保存'],['練習モード',$('assignmentPracticeMode').selectedOptions[0]?.textContent],['合格基準',$('assignmentPassEnabled').checked?'Accuracy '+($('assignmentPassAccuracy').value||'指定なし')+' / WPM '+($('assignmentPassWpm').value||'指定なし'):'なし'],['音声',$('assignmentAudio').files[0]?.name||$('assignmentAudioStatus').textContent],['画像',$('assignmentImage').files[0]?.name||$('assignmentImageStatus').textContent],['動画',$('assignmentYoutubeUrl').value||'なし']];
    if(recipients)info.splice(0,2,['配布先',recipients.summary()]);
    for(const [k,v] of info){const row=node('div','studio-summary-row');row.append(node('strong','',k),node('span','',v));summary.append(row);}
    preview.append(passage,summary);
  }
  function show(n){
    step=n;syncDates();err.textContent='';classify();
    editor.dataset.studioCurrent=String(n);
    const route=simple?[0,1,4]:[0,1,2,3,4];
    steps.replaceChildren();
    route.forEach((s,i)=>{const b=btn((i+1)+'  '+labels[s],()=>{if(s<n)show(s);else if(s===n) return;else go(1);},'studio-step');if(s===n)b.setAttribute('aria-current','step');b.disabled=s>n&&route[i-1]!==n;steps.append(b);});
    quick.setAttribute('aria-pressed',String(simple));advanced.setAttribute('aria-pressed',String(!simple));
    heading.textContent=hints[n];back.disabled=n===0;next.hidden=n===4;publish.hidden=n!==4;cancel.hidden=true; if(n===4&&!publish.disabled)publish.textContent=$('assignmentPublished').checked?(editing?'変更を保存':'課題を配信する'):'下書きとして保存';
    if(n===4){$('assignmentText').dispatchEvent(new Event('change',{bubbles:true}));drawPreview();}
    layout.scrollTop=0;
  }
  window.CopeakAssignmentStudio={
    open({distribution=null,isEditing=false,assignments=[],draftKey: key=null,duplicate: copy=null}={}){clearTimeout(draftTimer);recipients=distribution;editing=isEditing;keepDue=editing;draftKey=key;duplicate=copy;library=assignments.filter(a=>a.lesson_text||a.student_input_enabled);search.value='';libraryFilter.value='all';renderLibrary();libraryBox.open=false;simple=!editing;previousFocus=document.activeElement;backdrop.hidden=false;document.body.classList.add('studio-open');refreshDraft();show(0);if(!editing)chooseMode();},
    saved(){if(!editing)removeDraft();},
    mountClassSettings(){const host=$('studioClassSettingsHost');const notice=document.querySelector('.studio-class-settings');if(host&&notice)host.append(notice);},
    close(){clearTimeout(draftTimer);backdrop.hidden=true;document.body.classList.remove('studio-open');previousFocus?.focus();previousFocus=null;},
  };
  editor.addEventListener('keydown',e=>{if(e.key==='Escape'&&!publish.disabled){e.preventDefault();storeDraft();cancel.click();}if(e.key==='Tab'){const items=[...editor.querySelectorAll('button,input,select,textarea,summary,[tabindex]')].filter(el=>!el.disabled&&el.tabIndex>=0&&el.getClientRects().length);if(items.length&&e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items.at(-1).focus();}else if(items.length&&!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0].focus();}}});
  publish.addEventListener('click',e=>{if(step!==4){e.stopImmediatePropagation();return;}for(const n of [0,1]){const msg=validate(n);if(msg){e.stopImmediatePropagation();show(n);err.textContent=msg;return;}}},true);
  new MutationObserver(()=>{if(editor.classList.contains('hidden')&&!backdrop.hidden)window.CopeakAssignmentStudio.close();}).observe(editor,{attributes:true,attributeFilter:['class']});
  const notice=document.querySelector('.teacher-learning-notice-settings');
  if(notice){const settings=node('details','studio-class-settings');settings.append(node('summary','','クラス設定 · 学習状況のお知らせ'),notice);editor.before(settings);window.CopeakAssignmentStudio.mountClassSettings();}
})();
