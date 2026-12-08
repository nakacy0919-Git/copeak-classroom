/**
 * PicSpeak teacher editor - consolidated, single-pass layout.
 * Uses ORIGINAL live inputs and buttons from PicSpeak beta modules.
 * No authentication, saving, assessment or Copeak reading logic is changed here.
 * No dependency on psv1/psv3 legacy layout shells.
 */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const node = (tag, cls = '', text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const css = `
    #picSpeakBetaPanel.psv4-ready{padding:0!important;border:0!important;background:transparent!important;box-shadow:none!important;max-width:none!important}
    #picSpeakBetaPanel.psv4-ready .psl-teacher-section{display:block!important;border:0!important;padding:0!important;margin:0!important;background:transparent!important;box-shadow:none!important}
    #picSpeakBetaPanel.psv4-ready .psv-legacy-hidden{display:none!important}
    #picSpeakBetaPanel.psv4-ready .psl-teacher-section>.psv-legacy-hidden{display:none!important}
    #picSpeakBetaPanel .psv4-shell{--ink:#173d34;--brand:#07836b;--line:#d9e8e2;--muted:#677e77;font:inherit;color:var(--ink);max-width:1180px;margin:auto}
    #picSpeakBetaPanel .psv4-shell *,#picSpeakBetaPanel .psv4-shell *::before,#picSpeakBetaPanel .psv4-shell *::after{box-sizing:border-box}
    #picSpeakBetaPanel .psv4-shell [hidden],#picSpeakBetaPanel .psv4-shell .psv4-control[hidden]{display:none!important}
    #picSpeakBetaPanel .psv4-header{display:flex;align-items:center;gap:10px;margin:0 0 13px}
    #picSpeakBetaPanel .psv4-header h2{font-size:21px;line-height:1.3;font-weight:850;margin:0}
    #picSpeakBetaPanel .psv4-header p{font-size:12px;color:var(--muted);margin:3px 0 0}
    #picSpeakBetaPanel .psv4-grid{display:grid;grid-template-columns:minmax(0,1.02fr) minmax(0,1fr);gap:14px;align-items:start}
    #picSpeakBetaPanel .psv4-column{min-width:0;display:grid;gap:12px}
    #picSpeakBetaPanel .psv4-card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:17px 18px;min-width:0}
    #picSpeakBetaPanel .psv4-head{display:flex;align-items:center;gap:10px;margin:0 0 13px}
    #picSpeakBetaPanel .psv4-number{display:grid;place-items:center;background:#e5f6ef;color:#007b62;font-size:13px;font-weight:850;border-radius:9px;width:30px;height:30px;flex:0 0 30px}
    #picSpeakBetaPanel .psv4-title{font-size:15px;margin:0;font-weight:850}
    #picSpeakBetaPanel .psv4-description{font-size:11px;color:var(--muted);margin:2px 0 0}
    #picSpeakBetaPanel .psv4-controlrow{display:grid;grid-template-columns:minmax(0,165px) minmax(0,1fr);gap:10px;align-items:end}
    #picSpeakBetaPanel .psv4-statsrow{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}
    #picSpeakBetaPanel .psv4-control{display:flex!important;flex-direction:column!important;gap:5px!important;align-items:stretch!important;justify-content:start!important;min-width:0!important;width:100%!important;margin:0!important;height:auto!important;font-weight:750!important;font-size:12px!important;color:#35534b!important}
    #picSpeakBetaPanel .psv4-control input:not([type=checkbox]),#picSpeakBetaPanel .psv4-control select{background:#fff!important;border:1px solid #c6dbd1!important;border-radius:9px!important;box-shadow:none!important;min-height:42px!important;height:42px!important;padding:8px 11px!important;width:100%!important;min-width:0!important;max-width:100%!important;font-size:13px!important;color:#133b32!important;margin:0!important}
    #picSpeakBetaPanel .psv4-control :is(select,input):focus-visible,#picSpeakBetaPanel .psv4-shell button:focus-visible{outline:2px solid #079b79!important;outline-offset:2px!important}
    #picSpeakBetaPanel .psv4-fullfield{max-width:660px;margin-bottom:13px}
    #picSpeakBetaPanel .psv4-preview{margin:12px 0 0;overflow:hidden;border-radius:11px;border:1px solid #e0ebe6;background:#f2f7f5}
    #picSpeakBetaPanel .psv4-preview img{display:block;aspect-ratio:16/9;width:100%;object-fit:contain;max-height:265px;background:#edf3f0}
    #picSpeakBetaPanel .psv4-image-placeholder{min-height:166px;display:flex;align-items:center;justify-content:center;text-align:center;color:#668078;font-size:13px;padding:20px}
    #picSpeakBetaPanel .psv4-caption{padding:8px 11px;font-size:12px;color:#32594f;background:#fff;font-weight:700;overflow-wrap:anywhere}
    #picSpeakBetaPanel .psv4-flash-preview{padding:14px;background:#fff;display:grid;gap:11px}
    #picSpeakBetaPanel .psv4-flash-gallery{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
    #picSpeakBetaPanel .psv4-flash-item{display:flex;flex-direction:column;gap:6px;min-width:0;align-items:center}
    #picSpeakBetaPanel .psv4-flash-item img{width:100%;height:auto;max-height:115px;aspect-ratio:4/3;object-fit:contain;border-radius:8px;background:#f1f7f4;border:1px solid #e2ebe6}
    #picSpeakBetaPanel .psv4-flash-item span{color:#355a4f;font-size:11px;font-weight:650;overflow-wrap:anywhere;text-align:center}
    #picSpeakBetaPanel .psv4-flash-info{color:#52756a;font-size:12px;text-align:center;margin:0}
    #picSpeakBetaPanel .psv4-flash-empty{color:#668078;font-size:13px;text-align:center;padding:32px 8px}
    #picSpeakBetaPanel .psv4-conditions-help{font-size:11px;line-height:1.45;color:var(--muted);margin:10px 0 0}
    #picSpeakBetaPanel .psv4-class{max-width:380px}
    #picSpeakBetaPanel .psv4-tabs{display:grid;grid-template-columns:1fr 1fr;gap:5px;max-width:370px;padding:4px;border-radius:12px;border:1px solid #d2e5dd;background:#f2f6f4;margin:12px 0}
    #picSpeakBetaPanel .psv4-audience-button{border:0;border-radius:8px;padding:10px 12px;min-height:39px;background:transparent;color:#46665a;font-size:13px;font-weight:750;cursor:pointer}
    #picSpeakBetaPanel .psv4-audience-button[aria-pressed=true]{background:#087e69;color:#fff;box-shadow:0 1px 4px #16372a20}
    #picSpeakBetaPanel .psv4-recipient{border:1px solid #d9e9e2;background:#f8fbf9;border-radius:11px;padding:11px 12px}
    #picSpeakBetaPanel .psv4-recipientbar{display:flex;align-items:center;justify-content:space-between;margin:0 0 7px;gap:9px;font-size:12px;color:#42655b}
    #picSpeakBetaPanel .psv4-recipientbar strong{color:#007a63}
    #picSpeakBetaPanel .psv4-shell #pslRecipientList{border:1px solid #d9e5df!important;background:white!important;max-height:230px!important;min-height:0!important;height:auto!important;overflow-y:auto!important;border-radius:9px!important;padding:4px!important;margin:0!important}
    #picSpeakBetaPanel .psv4-shell #pslRecipientList label{display:flex!important;gap:10px!important;align-items:center!important;min-height:34px!important;padding:6px 9px!important;font-size:13px!important;font-weight:550!important;cursor:pointer!important;flex-direction:row!important}
    #picSpeakBetaPanel .psv4-shell #pslRecipientList input[type=checkbox]{height:17px!important;width:17px!important;min-width:17px!important;margin:0!important;accent-color:#058a72!important}
    #picSpeakBetaPanel .psv4-shell #pslRecipientStatus{font-size:11px!important;color:var(--muted)!important;margin:8px 0 0!important}
    #picSpeakBetaPanel .psv4-warning{border:1px solid #f3d2a4;color:#854d19;background:#fff7eb;border-radius:9px;padding:11px;font-size:12px;line-height:1.55}
    #picSpeakBetaPanel .psv4-hidden-holder{display:none!important}
    #picSpeakBetaPanel .psv4-dates{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
    #picSpeakBetaPanel .psv4-actions{display:flex;align-items:center;gap:9px;flex-wrap:wrap;padding:15px 0 10px}
    #picSpeakBetaPanel .psv4-actions button{padding:11px 18px!important;border-radius:9px!important;font-size:13px!important;font-weight:800!important;min-height:42px!important;cursor:pointer}
    #picSpeakBetaPanel .psv4-actions #pslSave{background:#fff!important;border:1px solid #b7d7cb!important;color:#086d59!important}
    #picSpeakBetaPanel .psv4-actions #psv4Publish{background:#087c67!important;border:1px solid #087c67!important;color:white!important}
    #picSpeakBetaPanel .psv4-actions #psv4Publish:disabled{cursor:not-allowed!important;opacity:.5!important}
    #picSpeakBetaPanel .psv4-actions #pslMessage{font-size:12px!important;flex:1 1 280px}
    #picSpeakBetaPanel .psv4-saved{border:1px solid var(--line);background:white;border-radius:14px;padding:17px 18px;margin-top:12px}
    #picSpeakBetaPanel .psv4-saved-header{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px}
    #picSpeakBetaPanel .psv4-saved-header h3{font-size:16px;margin:0;font-weight:850}
    #picSpeakBetaPanel .psv4-saved #pslList .psl-card{border:1px solid #e0eae5!important;background:#f9fbfa!important;border-radius:11px!important;padding:12px!important;margin:8px 0!important}
    #picSpeakBetaPanel .psv4-saved{border-color:#ead5df}
    #picSpeakBetaPanel .psl-list-class{background:#f8e8ef;color:#833b5d;padding:6px 12px;border-radius:20px;font-weight:750;font-size:12px}
    #picSpeakBetaPanel .psv4-saved #pslList .psl-assignment-card{display:grid;grid-template-columns:138px minmax(0,1fr) auto;align-items:center;gap:14px;background:#fff!important;border-color:#eadce4!important;padding:10px 12px!important}
    #picSpeakBetaPanel .psl-assignment-number{display:flex;gap:8px;align-items:center;justify-content:center;align-self:stretch;min-height:76px;border-radius:11px;background:#f5e0e9;color:#873b60;font-weight:800}
    #picSpeakBetaPanel .psl-assignment-number span{font-size:16px}
    #picSpeakBetaPanel .psl-assignment-number strong{font-size:34px;line-height:1;color:#873b60}
    #picSpeakBetaPanel .psl-assignment-main{min-width:0}
    #picSpeakBetaPanel .psl-assignment-heading{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
    #picSpeakBetaPanel .psl-assignment-heading strong{font-size:16px;color:#432d3b;overflow-wrap:anywhere}
    #picSpeakBetaPanel .psl-assignment-brand{border-radius:7px;background:#fae7ee;color:#994365;padding:7px 10px;font-weight:850;font-size:12px}
    #picSpeakBetaPanel .psl-assignment-meta{display:flex;align-items:center;flex-wrap:wrap;gap:5px 12px;margin-top:8px;font-size:12px;color:#75636d}
    #picSpeakBetaPanel .psl-assignment-status{border-radius:20px;padding:3px 8px;background:#f4ecf0;font-weight:750;color:#76576b}
    #picSpeakBetaPanel .psl-assignment-status[data-state="受付中"]{background:#e1f3e9;color:#216b46}
    #picSpeakBetaPanel .psl-assignment-card .psl-actions{justify-content:flex-end;margin:0}
    #picSpeakBetaPanel .psl-assignment-card .psl-actions button{font-size:12px;background:#f8e9f0;color:#823d5f;border:1px solid #efd5e1;padding:8px 10px}
    #picSpeakBetaPanel .psl-assignment-card .psl-actions button.danger{background:#fff;color:#ad234b;border-color:#e9c8d4}
    @media(max-width:900px){#picSpeakBetaPanel .psv4-saved #pslList .psl-assignment-card{grid-template-columns:100px minmax(0,1fr)}#picSpeakBetaPanel .psl-assignment-card .psl-actions{grid-column:2;justify-content:flex-start}}
    @media(max-width:520px){#picSpeakBetaPanel .psv4-saved #pslList .psl-assignment-card{grid-template-columns:65px minmax(0,1fr);gap:8px;padding:8px!important}#picSpeakBetaPanel .psl-assignment-number{flex-direction:column;gap:2px;min-height:62px}#picSpeakBetaPanel .psl-assignment-number strong{font-size:26px}#picSpeakBetaPanel .psl-assignment-card .psl-actions{grid-column:1/-1}#picSpeakBetaPanel .psv4-saved{padding:12px}}
    #picSpeakBetaPanel .psv4-grades{overflow:auto}
    @media(max-width:850px){#picSpeakBetaPanel .psv4-grid{grid-template-columns:1fr}#picSpeakBetaPanel .psv4-controlrow{grid-template-columns:minmax(0,145px) minmax(0,1fr)}}
    @media(max-width:520px){#picSpeakBetaPanel .psv4-card{padding:13px}#picSpeakBetaPanel .psv4-statsrow{grid-template-columns:1fr 1fr}#picSpeakBetaPanel .psv4-dates{grid-template-columns:1fr}#picSpeakBetaPanel .psv4-controlrow{grid-template-columns:1fr}}
  `;
  function install() {
    const panel=$('picSpeakBetaPanel');
    if (!panel || panel.classList.contains('psv4-ready')) return false;
    const section=panel.querySelector('.psl-teacher-section');
    if (!section || section.querySelector('.psv4-shell')) return false;
    const controls=['picSpeakBetaAssignmentTitle','pslMode','pslSnapshotCategory','picSpeakBetaTheme','picSpeakBetaLevel','picSpeakBetaDuration','pslPassPercent','pslPassSeconds','picSpeakBetaClass','pslAudience','pslStudentFilter','picSpeakBetaRelease','picSpeakBetaDue'];
    const other=['pslRecipientList','pslRecipientStatus','pslSave','pslNew','pslReload','pslMessage','pslList','pslGradebook'];
    if ([...controls,...other].some(id=>!$(id) || !panel.contains($(id)))) return false;
    // Cache live nodes before moving them into the detached new shell.
    const refs=new Map([...controls,...other,'picSpeakBetaImage'].map(id=>[id,$(id)]));
    const get=id=>refs.get(id);
    const wrappers=new Map();
    for (const id of controls){
      const el=get(id);
      const w=el.closest('label') || el.parentElement;
      if(!w || !panel.contains(w) ||
         w.querySelectorAll('input,select,textarea').length!==1 ||
         w.querySelector('input,select,textarea')!==el) {
        console.warn('PicSpeak consolidated layout skipped; unexpected field wrapper',id);
        return false;
      }
      wrappers.set(id,w);
    }
    // All structural safety checks above must succeed before any DOM relocation.
    const style=node('style');style.id='psv4LayoutStyle';style.textContent=css;document.head.append(style);
    const form=(where,id)=>{const w=wrappers.get(id);w.classList.add('psv4-control');where.append(w);return get(id);};
    const card=(where,num,title,desc)=>{const c=node('section','psv4-card');const h=node('div','psv4-head');const info=node('div');info.append(node('h3','psv4-title',title),node('p','psv4-description',desc));h.append(node('span','psv4-number',String(num)),info);c.append(h);where.append(c);return c;};
    const shell=node('section','psv4-shell');
    const heading=node('header','psv4-header');const info=node('div');info.append(node('h2','','PicSpeak 課題の作成・管理'),node('p','','教材・学習条件・配布先・公開期間を設定します。'));heading.append(info);shell.append(heading);
    const name=node('div','psv4-fullfield');form(name,'picSpeakBetaAssignmentTitle');shell.append(name);
    const grid=node('div','psv4-grid');const left=node('div','psv4-column'),right=node('div','psv4-column');grid.append(left,right);shell.append(grid);
    const lesson=card(left,1,'教材を選ぶ','練習モードと画像教材を指定');const lessonRow=node('div','psv4-controlrow');form(lessonRow,'pslMode');form(lessonRow,'pslSnapshotCategory');lesson.append(lessonRow);const themeRow=node('div');themeRow.style.marginTop='10px';form(themeRow,'picSpeakBetaTheme');lesson.append(themeRow);
    const preview=node('figure','psv4-preview');const previewImg=node('img');previewImg.alt='選択中のPicSpeak教材';previewImg.loading='eager';const placeholder=node('div','psv4-image-placeholder','教材を選択すると画像が表示されます');const flashPreview=node('div','psv4-flash-preview');flashPreview.hidden=true;preview.append(previewImg,placeholder,flashPreview);lesson.append(preview);
    const metrics=card(left,2,'学習条件','レベル・時間・合格ライン');const metricsRow=node('div','psv4-statsrow');['picSpeakBetaLevel','picSpeakBetaDuration','pslPassPercent','pslPassSeconds'].forEach(id=>form(metricsRow,id));metrics.append(metricsRow,node('p','psv4-conditions-help','画像描写は達成率（%）で合否を判定します。PIC FLASHはクリアタイム（秒）です。'));
    const delivery=card(right,3,'配布先','クラスと配布範囲を選択');const classWrap=node('div','psv4-class');form(classWrap,'picSpeakBetaClass');delivery.append(classWrap);
    const extra=node('details');extra.style.cssText='margin:10px 0;border:1px solid #d9e8e2;border-radius:10px;padding:10px';
    const extraSummary=node('summary','','他のクラスにも同時配信');extraSummary.style.cursor='pointer';extra.append(extraSummary);
    const extraList=node('div');extraList.id='psv4ExtraClasses';extraList.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:7px;margin-top:9px;max-height:240px;overflow:auto';extra.append(extraList);delivery.append(extra);
    const rebuildExtra=(reset=false)=>{
      const selected=new Set(reset?[]:Array.from(extraList.querySelectorAll('input:checked'),x=>x.value));
      extraList.replaceChildren();
      for(const o of get('picSpeakBetaClass').options){if(!o.value||o.value===get('picSpeakBetaClass').value||o.disabled)continue;
        const label=node('label');label.style.cssText='display:flex;align-items:center;gap:6px;font-size:12px';const cb=node('input');cb.type='checkbox';cb.value=o.value;cb.checked=selected.has(o.value);label.append(cb,document.createTextNode(o.textContent));extraList.append(label);}
      extraSummary.textContent='他のクラスにも同時配信（'+extraList.querySelectorAll('input:checked').length+'追加）';
    };
    extraList.addEventListener('change',()=>{extraSummary.textContent='他のクラスにも同時配信（'+extraList.querySelectorAll('input:checked').length+'追加）';});
    const hiddenHolder=node('div','psv4-hidden-holder');form(hiddenHolder,'pslAudience');form(hiddenHolder,'pslStudentFilter');hiddenHolder.append(get('pslNew'),get('pslReload'));delivery.append(hiddenHolder);
    const audience=get('pslAudience'),tabs=node('div','psv4-tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','配布範囲');
    const classBtn=node('button','psv4-audience-button','クラス全員'),targetBtn=node('button','psv4-audience-button','個別配布');
    for(const [button,value] of [[classBtn,'class'],[targetBtn,'targeted']]){button.type='button';button.dataset.audience=value;button.addEventListener('click',()=>{audience.value=value;audience.dispatchEvent(new Event('change',{bubbles:true}));syncAudience();});}tabs.append(classBtn,targetBtn);delivery.append(tabs);
    const recipientBox=node('div','psv4-recipient');const rb=node('div','psv4-recipientbar');rb.append(node('span','','配布する生徒（出席番号順）'));const counter=node('strong','','0名選択');rb.append(counter);recipientBox.append(rb,get('pslRecipientList'),get('pslRecipientStatus'));delivery.append(recipientBox);
    const warning=node('div','psv4-warning','クラス全員に配布します。公開前に配布先を必ず確認してください。');delivery.append(warning);
    const schedule=card(right,4,'公開日・締切','公開期間を設定');const dates=node('div','psv4-dates');form(dates,'picSpeakBetaRelease');form(dates,'picSpeakBetaDue');schedule.append(dates);
    const actions=node('div','psv4-actions');actions.append(get('pslSave'));
    const publish=node('button');publish.type='button';publish.id='psv4Publish';publish.textContent='Publish Assignment';publish.disabled=true;publish.title='まず下書きを保存してください';actions.append(publish,get('pslMessage'));shell.append(actions);
    const list=node('section','psv4-saved');const lh=node('div','psv4-saved-header');const listClass=node('span','psl-list-class','クラス未選択');listClass.id='pslListClass';listClass.setAttribute('aria-live','polite');lh.append(node('h3','','保存済みのPicSpeak課題'),listClass);list.append(lh,get('pslList'));const grades=node('div','psv4-grades');grades.append(get('pslGradebook'));list.append(grades);shell.append(list);
    section.append(shell);
    // Hide only obsolete beta presentation after relocating the original live nodes.
    // A single final shell is built; no intermediate versioned shells are created.
    for(const child of Array.from(section.children)){
      if(child!==shell)child.classList.add('psv-legacy-hidden');
    }
    for(let current=section;current!==panel;current=current.parentElement){
      const parent=current.parentElement;
      if(!parent || !panel.contains(parent))break;
      for(const child of Array.from(parent.children)){
        if(child!==current)child.classList.add('psv-legacy-hidden');
      }
    }
    const outerHeading=panel.previousElementSibling;
    if(outerHeading?.classList.contains('psw-ps-heading'))outerHeading.style.display='none';
    const mode=get('pslMode'),theme=get('picSpeakBetaTheme'),classSelect=get('picSpeakBetaClass'),recipients=get('pslRecipientList'),percent=wrappers.get('pslPassPercent'),seconds=wrappers.get('pslPassSeconds');
    // Display only: keep option values (lesson IDs and mode IDs) unchanged.
    const modeLabels={snapshot:'SNAPSHOT',mosaic:'MOSAIC',detective:'DETECTIVE',oralquest:'ORAL QUEST',story:'STORY',picflash:'PIC FLASH'};
    function shortenModeLabels(){
      for(const option of mode.options){
        const label=modeLabels[option.value];
        if(label && option.textContent!==label)option.textContent=label;
      }
    }
    function shortenNewLessonLabels(){
      for(const option of theme.options){
        const match=/^theme_l2_(\d{3})$/i.exec(option.value);
        if(!match)continue; // Keep legacy [301] and other mode titles intact.
        const number=String(Number(match[1]));
        const original=(option.textContent||'').trim();
        const name=original
          .replace(/^\[\s*theme_l2_\d{3}\s*\]\s*/i,'')
          .replace(/^theme_l2_\d{3}\s*/i,'')
          .replace(/^\[\s*\d{1,3}\s*\]\s*/,'')
          .trim();
        if(!name)continue;
        const label=`[${number}] ${name}`;
        if(option.textContent!==label)option.textContent=label;
      }
    }
    shortenModeLabels();shortenNewLessonLabels();
    // Preserve native <select> option values/IDs; change only the displayed class labels.
    function simplifyClasses(){
      const opts=Array.from(classSelect.options);const names=opts.map(o=>o.textContent.replace(/\s*[（(][0-9a-fA-F]{6,8}[)）]\s*$/,'').trim());const seen=new Map();
      opts.forEach((o,i)=>{const name=names[i];if(!name)return;const count=(seen.get(name)||0)+1;seen.set(name,count);const label=count>1?`${name}（別クラス ${count}）`:name;if(o.textContent!==label)o.textContent=label;});
    }
    const collator=new Intl.Collator('ja',{numeric:true,sensitivity:'base'});
    const seatNumber=label=>{const match=(label.textContent||'').match(/[（(]\s*(\d{1,3})\s*[)）]\s*$/);return match?Number(match[1]):Number.POSITIVE_INFINITY;};
    let sorting=false;
    function sortRecipients(){
      if(sorting)return;const labels=Array.from(recipients.children).filter(n=>n.matches?.('label'));
      const sorted=[...labels].sort((a,b)=>seatNumber(a)-seatNumber(b)||collator.compare(a.textContent,b.textContent));
      if(sorted.some((n,i)=>n!==labels[i])){sorting=true;recipients.append(...sorted);sorting=false;}
      counter.textContent=recipients.querySelectorAll('input[type=checkbox]:checked').length+'名選択';
    }
    function syncAudience(){const isTarget=audience.value!=='class';extra.hidden=isTarget||panel.dataset.pslEditing==='true';recipientBox.hidden=!isTarget;warning.hidden=isTarget;targetBtn.setAttribute('aria-pressed',String(isTarget));classBtn.setAttribute('aria-pressed',String(!isTarget));}
    function syncMetrics(){const flash=mode.value==='picflash';percent.hidden=flash;seconds.hidden=!flash;}
    // Teacher-only image previews. Original mode and theme IDs remain unchanged.
    const imageRoot='https://www.pic-speak-story.com/assets/images/';
    // A compact snapshot of the existing PicSpeak category catalogs, for preview only.
    // These values do not control game questions or scoring.
    const flashSamples={
      animals_and_bugs: {count:30, words:["animal","ant","bear"]},
      sea_animals: {count:12, words:["aquarium","crab","dolphin"]},
      fruits_and_vegetables: {count:28, words:["apple","banana","bean"]},
      foods_drinks_and_tastes: {count:59, words:["bacon","beef","bread"]},
      colors_and_shapes: {count:23, words:["black","blue","brown"]},
      body_parts_and_clothes: {count:31, words:["arm","body","ear"]},
      jobs_and_people: {count:27, words:["artist","astronaut","baker"]},
      family_and_pronouns: {count:20, words:["aunt","baby","brother"]},
      school_subjects_and_stationery: {count:38, words:["classmates","classroom","dictionary"]},
      school_clubs_and_events: {count:38, words:["classmates","classroom","dictionary"]},
      sports_and_hobbies: {count:50, words:["badminton","baseball","basketball"]},
      places_town_and_countries: {count:38, words:["bookstore","bus_stop","castle"]},
      nature_weather_and_environment: {count:39, words:["cloudy","desert","fall"]},
      daily_actions: {count:48, words:["brush_my_teeth","buy","call"]},
      feelings_and_adjectives: {count:42, words:["active","amazing","bad"]},
      time_events_and_misc: {count:68, words:["afternoon","always","birthday"]},
    };
    function pathFor(modeValue,id){
      if(modeValue==='snapshot'){
        if(/^theme_l2_\d{3}$/.test(id))return 'l2_'+id.slice(-3)+'.webp';
        if(/^(theme_)?\d{3,4}$/.test(id))return id.replace('theme_','')+'.webp';
      }
      if(modeValue==='mosaic' && /^mosaic_\d{3,4}$/.test(id))return 'mosaic/'+id.split('_')[1]+'.webp';
      if(modeValue==='detective' && /^detective_\d{3}$/.test(id))return 'detective/dete'+id.slice(-3)+'.webp';
      if(modeValue==='oralquest' && /^oq_\d{3}$/.test(id))return 'oralquest/oq'+id.slice(-3)+'.webp';
      // Every checked-in story1..story7 catalog points to this first-scene image pattern.
      if(modeValue==='story' && /^story\d{1,2}$/.test(id))return 'story/'+id+'_scene1.webp';
      return '';
    }
    let lastPreviewPath='',previewFailed='',lastFlashCategory='';
    function syncFlashPreview(id){
      // Do not rebuild the images on an unrelated settings change.
      if(id===lastFlashCategory)return;
      lastFlashCategory=id;
      flashPreview.replaceChildren();
      const data=Object.prototype.hasOwnProperty.call(flashSamples,id)?flashSamples[id]:null;
      if(!data){
        flashPreview.append(node('p','psv4-flash-empty',id?'この教材のプレビューは未登録です。':'教材を選択してください'));
        return;
      }
      const gallery=node('div','psv4-flash-gallery');
      for(const word of data.words){
        const item=node('div','psv4-flash-item');
        const img=node('img');
        img.alt=word.replaceAll('_',' ');
        img.loading='lazy';
        img.src=imageRoot+'picflash/'+word+'.webp';
        img.addEventListener('error',()=>{
          img.hidden=true;
          item.append(node('span','','画像を取得できません'));
        },{once:true});
        item.append(img,node('span','',word.replaceAll('_',' ')));
        gallery.append(item);
      }
      flashPreview.append(gallery,node('p','psv4-flash-info',`収録 ${data.count} 枚から代表3枚を表示（課題は10問）`));
    }
    function syncPreview(){
      const modeValue=mode.value,id=theme.value;
      if(modeValue==='picflash'){
        // PIC FLASH has a category of cards, not one main picture.
        previewImg.hidden=true;
        placeholder.hidden=true;
        flashPreview.hidden=false;
        syncFlashPreview(id);
        return;
      }
      flashPreview.hidden=true;
      if(lastFlashCategory){flashPreview.replaceChildren();lastFlashCategory='';}
      const path=pathFor(modeValue,id);
      if(path!==lastPreviewPath){lastPreviewPath=path;previewFailed='';previewImg.removeAttribute('src');}
      const show=Boolean(path && previewFailed!==path);
      previewImg.hidden=!show;placeholder.hidden=show;
      if(show && !previewImg.getAttribute('src'))previewImg.src=imageRoot+path;
      if(!show)placeholder.textContent=path?'プレビュー画像を取得できません':'教材を選択してください';
    }
    previewImg.addEventListener('error',()=>{previewFailed=lastPreviewPath;syncPreview();});
    // Publish through the same validated save handler, using the exact returned ID.
    function syncPublish(){
      publish.disabled=panel.dataset.pslPublished==='true'||get('pslSave').disabled||classSelect.disabled||theme.disabled||!classSelect.value||!theme.value;
      publish.title=publish.disabled?'教材と配布先の読込をお待ちください':'配布先を確認して公開します';
    }
    publish.addEventListener('click',()=>{if(!publish.disabled)panel.dispatchEvent(new Event('picspeak-publish-request'));});
    const saveButton=get('pslSave');
    function syncSaveLabel(){
      const text=(saveButton.textContent||'').trim();
      const label=text.includes('変更')?'変更を保存':'下書き保存';
      if(text!==label)saveButton.textContent=label;
    }
    new MutationObserver(syncSaveLabel).observe(saveButton,{childList:true,characterData:true,subtree:true});
    syncSaveLabel();
    new MutationObserver(syncPublish).observe(saveButton,{attributes:true,attributeFilter:['disabled']});
    new MutationObserver(syncPublish).observe(classSelect,{attributes:true,attributeFilter:['disabled']});
    new MutationObserver(syncPublish).observe(theme,{attributes:true,attributeFilter:['disabled']});
    const saved=get('pslList');new MutationObserver(syncPublish).observe(saved,{childList:true,subtree:false});
    for(const el of [mode,theme,get('picSpeakBetaLevel'),get('picSpeakBetaDuration'),get('picSpeakBetaAssignmentTitle'),classSelect,audience,get('pslPassPercent'),get('pslPassSeconds'),get('picSpeakBetaRelease'),get('picSpeakBetaDue')])el.addEventListener('change',()=>{syncPreview();syncMetrics();syncAudience();simplifyClasses();syncPublish();});
    get('picSpeakBetaAssignmentTitle').addEventListener('input',syncPublish);
    recipients.addEventListener('change',()=>{sortRecipients();syncPublish();});
    audience.addEventListener('change',syncAudience);
    new MutationObserver(()=>{sortRecipients();syncPublish();}).observe(recipients,{childList:true,subtree:false});
    new MutationObserver(()=>{simplifyClasses();rebuildExtra();syncPublish();}).observe(classSelect,{childList:true});
    classSelect.addEventListener('change',()=>rebuildExtra());
    panel.addEventListener('picspeak-edit-state',()=>{rebuildExtra(true);extra.open=false;syncAudience();syncPublish();});
    rebuildExtra();
    new MutationObserver(()=>{shortenNewLessonLabels();syncPreview();syncPublish();}).observe(theme,{childList:true});
    const oldImage=get('picSpeakBetaImage');if(oldImage)new MutationObserver(syncPreview).observe(oldImage,{attributes:true,attributeFilter:['src']});
    sortRecipients();syncAudience();syncMetrics();simplifyClasses();syncPreview();syncPublish();
    panel.classList.add('psv4-ready');
    return true;
  }
  let finished=false;
  function boot(){
    if(finished)return;
    const p=$('picSpeakBetaPanel');
    if(p?.classList.contains('psv4-ready')){finished=true;return;}
    if(install()){finished=true;return;}
    if(++boot.attempts>=120){
      finished=true;
      console.warn('PicSpeak consolidated layout not applied: expected beta fields not found; existing editor preserved.');
      return;
    }
    setTimeout(boot,100);
  }
  boot.attempts=0;
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(boot,500));else setTimeout(boot,500);
})();
