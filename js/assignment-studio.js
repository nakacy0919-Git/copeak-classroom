/* Assignment Studio: progressively disclose the existing form without duplicating its fields. */
(() => {
  const $ = id => document.getElementById(id);
  const editor = $('assignmentEditor');
  if (!editor) return;
  const main = editor.querySelector('.assignment-editor-main');
  const side = editor.querySelector('.assignment-editor-sidebar');
  const layout = editor.querySelector('.assignment-editor-layout');
  const footer = editor.querySelector('.assignment-editor-bottom');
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
  head.append(top,modes,steps,heading);editor.prepend(head);
  editor.setAttribute('role','dialog');editor.setAttribute('aria-modal','true');editor.setAttribute('aria-labelledby','studioTitle');
  const preview=node('section','studio-preview');layout.append(preview);
  const publicLibrary=btn('📚 Copeak Library ｜ 通常教材・English Patterns・RealTalk',async()=>{
    try{const {openPublicLibrary}=await import('./copeak-public-library.mjs?v=20261222-reading1');
      openPublicLibrary(item=>{
        if(([...editor.querySelectorAll('.assignment-dialogue-text')].some(el=>el.value.trim())||$('assignmentTranslation').value.trim()||$('assignmentText').value.trim()||$('assignmentTitle').value.trim())&&!confirm('入力済みのタイトル・本文・和訳を選択した教材に置き換えますか？'))return false;
        if(![...$('assignmentLang').options].some(o=>o.value===item.lang))$('assignmentLang').add(new Option(item.lang,item.lang));
        apply({assignmentTitle:item.title,assignmentLessonType:item.dialogue?'dialogue':'text',assignmentText:item.dialogue?'':item.text,assignmentTranslation:item.translation,assignmentLang:item.lang,assignmentScoreExclusions:item.exclusions.join('\n')},['assignmentTitle','assignmentLessonType','assignmentText','assignmentTranslation','assignmentLang','assignmentScoreExclusions']);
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
        show(0);storeDraft();return true;
      });
    }catch(e){err.textContent='教材ライブラリを開けませんでした。再度お試しください。';}
  },'btn cpl-launch');
  const libraryBox=node('details','studio-library');libraryBox.append(node('summary','','過去の課題から教材を選択'));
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
        try{await duplicate(a);}catch(e){err.textContent=e.message||String(e);}finally{copy.disabled=false;}
      });
      row.append(info,copy);results.append(row);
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
  function restoreDraft(){const data=read(draftKey);if(!data||editing)return;if(!confirm('端末に保存したテキスト課題を復元しますか？ 添付ファイル・配信先は再確認してください。'))return;apply(data,draftFields);window.CopeakFocus?.restore('assignmentText',data.focus||[]);simple=false;show(0);draftStatus.textContent='復元しました。添付ファイル・配信先を再確認してください。';}
  const template=node('section','studio-template');template.append(node('strong','','練習設定テンプレート'),node('small','muted','この端末に現在の練習・評価設定を保存し、次の課題に再利用できます。'));
  const templateRow=node('div','studio-template-actions');
  const templateSave=btn('現在の設定を保存',()=>{if(write(draftKey&&draftKey+':template',snapshot(templateFields)))templateStatus.textContent='設定を保存しました。';else templateStatus.textContent='設定を保存できませんでした。';});
  const templateApply=btn('保存した設定を適用',()=>{const data=read(draftKey&&draftKey+':template');if(data){apply(data,templateFields);templateStatus.textContent='設定を適用しました。';}else templateStatus.textContent='保存済みの設定がありません。';});
  const templateStatus=node('small','muted');templateRow.append(templateSave,templateApply);template.append(templateRow,templateStatus);main.append(template);
  editor.addEventListener('input',()=>{clearTimeout(draftTimer);draftTimer=setTimeout(storeDraft,400);});
  editor.addEventListener('change',()=>{clearTimeout(draftTimer);draftTimer=setTimeout(storeDraft,400);});
  const field=id=>$(id)?.closest('.field');
  const card=id=>$(id)?.closest('.assignment-editor-sidebar-card');
  const mark=(el,n)=>{if(el)el.dataset.studioStep=n;};
  function classify(){
    [...main.children,...side.children].forEach(el=>mark(el,1));
    mark(field('assignmentTitle'),0);mark(field('assignmentLessonType'),0);mark(card('assignmentAudienceClass'),0);mark(card('assignmentClassList'),0);
    const schedule=side.querySelector('.assignment-schedule-grid')||main.querySelector('.assignment-schedule-grid');
    if(schedule){main.append(schedule);mark(schedule,0);}
    mark(template,2);mark(field('assignmentScoreExclusions'), $('assignmentLessonType').value==='student_input' ? 'unused' : 2);mark($('assignmentPracticeModeCard'),2);mark($('assignmentPassCriteriaCard'),2);
    // The media cards and their sibling panels must share the same wizard step.
    for (const id of ['assignmentMediaTools','assignmentYoutubePanel','assignmentAudioPanel','assignmentImagePanel']) mark($(id),3);
    mark(field('assignmentThumbnailInput'),3);
    mark(card('assignmentPublished'),0);mark(card('assignmentLang'),1);mark($('assignmentDeliverySafety'),4);
    if(!libraryBox.isConnected)main.prepend(libraryBox);mark(libraryBox,0);if(!publicLibrary.isConnected)main.prepend(publicLibrary);mark(publicLibrary,editing?'unused':0);
    if($('assignmentLessonType').value==='student_input'){mark(main.querySelector('.wt-teacher-library'),'unused');mark(field('assignmentTranslation'),'unused');}
    mark(preview,4);
  }
  const back=btn('← 戻る',()=>go(-1));
  const next=btn('次へ →',()=>go(1),'btn btn-primary');
  const actions=footer.querySelector('.editor-actions');actions.prepend(back);actions.append(next);
  const err=node('div','studio-error');err.setAttribute('role','alert');heading.after(err);
  function validate(n){
    if(n===0){
      if(!$('assignmentTitle').value.trim())return '教材タイトルを入力してください。';
      const r=$('assignmentRelease').value,d=$('assignmentDue').value;
      if(!r||!d||new Date(d)<=new Date(r))return '公開日時と締切日時を確認してください。';
      if($('assignmentAudienceTargeted').checked&&!editor.querySelector('.assignment-target-student:checked'))return '配布する生徒を選択してください。';
    }
    if(n===1){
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
    for(const [k,v] of info){const row=node('div','studio-summary-row');row.append(node('strong','',k),node('span','',v));summary.append(row);}
    preview.append(passage,summary);
  }
  function show(n){
    step=n;err.textContent='';classify();
    editor.dataset.studioCurrent=String(n);
    const route=simple?[0,1,4]:[0,1,2,3,4];
    steps.replaceChildren();
    route.forEach((s,i)=>{const b=btn((i+1)+'  '+labels[s],()=>{if(s<n)show(s);else if(s===n) return;else go(1);},'studio-step');if(s===n)b.setAttribute('aria-current','step');b.disabled=s>n&&route[i-1]!==n;steps.append(b);});
    quick.setAttribute('aria-pressed',String(simple));advanced.setAttribute('aria-pressed',String(!simple));
    heading.textContent=hints[n];back.disabled=n===0;next.hidden=n===4;publish.hidden=n!==4;cancel.hidden=true; if(n===4&&!publish.disabled)publish.textContent=$('assignmentPublished').checked?(editing?'変更を保存':'課題を配信する'):'下書きとして保存';
    if(n===4)drawPreview();
    layout.scrollTop=0;
  }
  window.CopeakAssignmentStudio={
    open({isEditing=false,assignments=[],draftKey: key=null,duplicate: copy=null}={}){clearTimeout(draftTimer);editing=isEditing;draftKey=key;duplicate=copy;library=assignments.filter(a=>a.lesson_text||a.student_input_enabled);search.value='';libraryFilter.value='all';renderLibrary();libraryBox.open=false;simple=!editing;previousFocus=document.activeElement;backdrop.hidden=false;document.body.classList.add('studio-open');refreshDraft();show(0);},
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
