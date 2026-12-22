import {mountAudience,saveGroups} from './studio-audience.mjs?v=class22';
let distribution=null;
async function assignmentRoster(id){
  const sb=getClient('teacher');
  const [members,numbers]=await Promise.all([
    sb.from('class_members').select('student_id,profiles!class_members_student_id_fkey(id,display_name)').eq('class_id',id),
    sb.from('class_roster').select('linked_student_id,student_number').eq('class_id',id)
  ]);
  if(members.error||numbers.error)throw members.error||numbers.error;
  const no=new Map(numbers.data.map(r=>[r.linked_student_id,r.student_number]));
  return members.data.filter(r=>r.profiles).map(r=>({id:r.student_id,label:[no.get(r.student_id),r.profiles.display_name||'名前未登録'].filter(Boolean).join('　')})).sort((a,b)=>a.label.localeCompare(b.label,'ja',{numeric:true}));
}
import { insertWithFreshNumbers, nextStoredNumber, isNumberConflict } from './assignment-number-save.mjs?v=20261207';
import { openWritingGallery } from './writing-gallery.mjs?v=20261209-marks';
import { reviewDeliveryUrl } from './launch-safety.js';
import { buildTeacherPracticeUrl } from './teacher-reading-practice.mjs?v=20261117-focus';
import './scoring-exclusions.js?v=studio22';
import { fetchGradebookSubmissions } from './gradebook-submissions.mjs';
import { buildSubmissionStatus, sortSubmissionStatus, STATUS_LABELS, STATUS_ORDER } from './teacher-submission-status.mjs';
import { bestMetricMap, effectiveMetric, countAttempts } from './shared-gradebook.mjs?v=20261117';
import { assignmentNumber, assignmentLabel, nextClassNumber, targetsStudent } from './assignment-labels.mjs';
import { evaluatePassCriteria, buildPassingAttemptMap } from './pass-criteria.mjs';
import { sortClassAssignments } from './assignment-order.mjs';
import { openDeadlineNotice } from './assignment-deadline-notice.mjs';
import { getAssignmentAudioState } from './assignment-audio-state.mjs';
import { initializeThumbnailEditor, restoreThumbnailEditor, assignmentThumbnailForSave, uploadThumbnailToR2, hydrateThumbnailCards, thumbnailUrl } from './assignment-thumbnail.mjs?v=20261120-r2-tiny';
import { LEARNING_NOTICE_MODES, normalizeLearningNoticeMode } from './student-learning-health.mjs?v=20261119-modes';
import { createTeacherAssignmentCollapseStore } from './teacher-assignment-collapse.mjs';
import { groupTeacherAssignments, normalizeAssignmentFilter, normalizeAssignmentSort, isAssignmentGroupCollapsed, moveTeacherAssignmentWithinGroup } from './teacher-assignment-groups.mjs';
import {
  requireUser,
  getClient,
  signOut,
  pct
} from './supabase.js';

import {
  demoAssignments,
  demoStudents,
  demoSubmissions  
} from './data.js';

import {
  showConfirmModal,
  showInfoModal
} from './ui.js';

const $ =
  s => document.querySelector(s);


let ctx;

let classes = [];

let selectedClass = null;
let classOrderSupported = true;

let students = [];
let submissionRoster = [];

let assignments = [];

let submissions = [];

let manualScores = [];
let preservedPasses = [];

let readingRankings = [];

let activeReadingRankAssignmentId =
  null;


// ==========================================
// PROJECTOR LEADERBOARD v5
// ==========================================

let leaderboardVisibleMetrics =
  new Set([
    'accuracy',
    'wpm',
    'practice'
  ]);


let leaderboardHiddenStudentIds =
  new Set();


let leaderboardStudentFilterOpen =
  false;


let gradebookDefaultMetric =
  localStorage.getItem(
    'copeak_gradebook_default_metric'
  ) ||
  'accuracy';


let gradebookMetricMode = gradebookDefaultMetric;
let gradebookAudienceMode = 'class';

let editingAssignmentId = null;

// Teacher-only local preference: per-class, per-assignment, never written to Supabase.
const assignmentCollapseStore = createTeacherAssignmentCollapseStore((() => {
  try { return window.localStorage; } catch { return null; }
})());

// Teacher-only list display preferences; no Supabase/Gradebook changes.
let assignmentFilter = 'active';
let assignmentSort = 'manual';
let assignmentSearch = '';
let assignmentSearchGroupState = { active: false, ended: false };

$('#signOut').onclick =
  signOut;

// ==========================================
// PLATFORM ADMIN ACCESS
// ==========================================

async function loadPlatformAdminAccess() {

  const link =
    $('#adminDashboardLink');


  if (
    !link ||
    !ctx ||
    ctx.demo
  ) {

    return;
  }


  const sb =
    getClient(
      'teacher'
    );


  const {
    data,
    error
  } =
    await sb
      .from(
        'platform_admins'
      )
      .select(
        'user_id'
      )
      .eq(
        'user_id',
        ctx.user.id
      )
      .maybeSingle();


  if (error) {

    console.warn(
      '[Platform Admin Access]',
      error
    );

    return;
  }


  link.classList
    .toggle(
      'hidden',
      !data
    );
}



// ==========================================
// DATE
// 日本時間でも日付がズレない形
// ==========================================

function localDateValue(
  date = new Date()
) {

  const y =
    date.getFullYear();

  const m =
    String(
      date.getMonth() + 1
    ).padStart(2, '0');

  const d =
    String(
      date.getDate()
    ).padStart(2, '0');


  return `${y}-${m}-${d}`;
}

// ==========================================
// LOCAL DATE + TIME
// datetime-local用
// ==========================================

function localDateTimeValue(
  date = new Date()
) {

  const y =
    date.getFullYear();

  const m =
    String(
      date.getMonth() + 1
    ).padStart(2, '0');

  const d =
    String(
      date.getDate()
    ).padStart(2, '0');

  const h =
    String(
      date.getHours()
    ).padStart(2, '0');

  const min =
    String(
      date.getMinutes()
    ).padStart(2, '0');

  const sec =
    String(
      date.getSeconds()
    ).padStart(2, '0');


  return (
    `${y}-${m}-${d}` +
    `T${h}:${min}:${sec}`
  );
}


function parseLocalDateTime(
  value
) {

  if (!value) {
    return null;
  }


  const [
    datePart,
    timePart = '00:00:00'
  ] =
    value.split('T');


  const [
    year,
    month,
    day
  ] =
    datePart
      .split('-')
      .map(Number);


  const [
    hour = 0,
    minute = 0,
    second = 0
  ] =
    timePart
      .split(':')
      .map(Number);


  return new Date(
    year,
    month - 1,
    day,
    hour,
    minute,
    second
  );
}


function assignmentDateTimeLabel(
  value
) {

  if (!value) {
    return '—';
  }


  const date =
    new Date(value);


  const y =
    date.getFullYear();

  const m =
    String(
      date.getMonth() + 1
    ).padStart(2, '0');

  const d =
    String(
      date.getDate()
    ).padStart(2, '0');

  const h =
    String(
      date.getHours()
    ).padStart(2, '0');

  const min =
    String(
      date.getMinutes()
    ).padStart(2, '0');

  const sec =
    String(
      date.getSeconds()
    ).padStart(2, '0');


  return (
    `${y}/${m}/${d} ` +
    `${h}:${min}:${sec}`
  );
}

function addDays(
  date,
  days
) {

  const result =
    new Date(date);

  result.setDate(
    result.getDate() +
    days
  );

  return result;
}


// ==========================================
// LATEST SUBMISSION
// ==========================================

function latestMap(
  rows
) {

  const map =
    new Map();


  rows
    .slice()
    .sort(
      (a, b) =>
        new Date(
          a.submitted_at
        ) -
        new Date(
          b.submitted_at
        )
    )
    .forEach(
      row => {

        map.set(
          `${row.student_id}|${row.assignment_id}`,
          row
        );

      }
    );


  return map;
}

// ==========================================
// BEST SUBMISSION
// Accuracy最高記録
// ==========================================

function bestSubmissionMap(rows) { return bestMetricMap(rows, "accuracy"); }

// ==========================================
// ATTEMPT COUNT
// 音読回数
// ==========================================

function attemptCountMap(rows) { return countAttempts(rows); }

// ==========================================
// PUBLISHED ASSIGNMENTS
// ==========================================

function manualScoreMap(
  rows
) {

  const map =
    new Map();

  rows.forEach(
    row => {

      map.set(
        `${row.student_id}|${row.assignment_id}`,
        row
      );

    }
  );

  return map;
}

function visibleAssignments(audience = 'class') {
  return assignments.filter(a => a.is_published !== false &&
    (audience === 'targeted' ? a.audience_type === 'targeted' : a.audience_type !== 'targeted'))
    .sort((a, b) => audience === 'targeted'
      ? Number(a.week_no) - Number(b.week_no)
      : (assignmentNumber(a) || 0) - (assignmentNumber(b) || 0));
}

// ==========================================
// ASSIGNMENT MANAGEMENT
// ==========================================

function nextWeekNumber() {

  if (!assignments.length) {
    return 1;
  }

  return Math.max(
    ...assignments.map(
      assignment =>
        Number(
          assignment.week_no || 0
        )
    )
  ) + 1;
}


function assignmentDateLabel(value) {

  if (!value) {
    return '—';
  }

  return localDateValue(
    new Date(value)
  );
}



let submissionStatusDialog = null;
function openSubmissionStatus(assignment) {
  // Use the same current class and authorized teacher data as the Gradebook.
  const rows = buildSubmissionStatus(assignment, students, submissions, manualScores, preservedPasses, submissionRoster);
  const base = evaluatePassCriteria(assignment, null, null);
  if (submissionStatusDialog?.open) submissionStatusDialog.close();
  submissionStatusDialog?.remove();
  const previousFocus = document.activeElement;
  const dialog = document.createElement('dialog');
  submissionStatusDialog = dialog;
  dialog.className = 'tss-dialog';
  dialog.setAttribute('aria-labelledby', 'tss-heading');
  const counts = Object.fromEntries(STATUS_ORDER.map(status => [status, rows.filter(row => row.status === status).length]));
  const complete = counts.passed;
  const target = [base.targets.accuracy == null ? '' : 'Accuracy ' + base.targets.accuracy + '%', base.targets.wpm == null ? '' : 'WPM ' + base.targets.wpm].filter(Boolean).join(' / ');
  dialog.innerHTML = `
    <div class="tss-shell">
      <header class="tss-header">
        <div><div class="tss-kicker">ASSIGNMENT STATUS · ${esc(selectedClass?.name || '')}</div>
        <h2 id="tss-heading">${esc(assignment.title)}</h2>
        <p>対象 ${rows.length}名 · 完了 ${complete}名 · 未完了 ${rows.length-complete}名</p></div>
        <button type="button" class="tss-close" aria-label="閉じる">×</button>
      </header>
      <div class="tss-progress" role="progressbar" aria-label="課題完了率" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${rows.length ? Math.round(complete/rows.length*100) : 0}">
        <span style="width:${rows.length ? complete/rows.length*100 : 0}%"></span>
      </div>
      <p class="tss-hint">${base.configured ? '合格基準：'+esc(target)+'。あと少し：同一の音読でAccuracyは基準まで5ポイント以内、WPMは10以内（設定項目のみ）。' : '合格基準なし：提出完了を緑色で表示します。'} 合否は保存済み課題の基準を使用します。</p>
      <div class="tss-summary" aria-label="状態で絞り込む">
        ${STATUS_ORDER.map(status => `<button type="button" data-tss-filter="${status}" class="tss-summary-card tss-${status}" aria-pressed="false"><span>${STATUS_LABELS[status]}</span><strong>${counts[status]}<small> 名</small></strong></button>`).join('')}
      </div>
      <div class="tss-controls">
        <button type="button" data-tss-filter="all" aria-pressed="true">全員</button>
        <button type="button" data-tss-filter="incomplete" aria-pressed="false">未完了のみ (${rows.length-complete})</button>
        <button type="button" data-tss-filter="no-record" aria-pressed="false">提出記録なし</button>
        <label>並べ替え <select class="tss-sort"><option value="status">状態順（未トライから）</option><option value="number">出席番号順</option><option value="attempts-desc">挑戦回数の多い順</option><option value="attempts-asc">挑戦回数の少ない順</option><option value="accuracy-desc">Accuracyの高い順</option><option value="accuracy-asc">Accuracyの低い順</option><option value="wpm-desc">WPMの高い順</option><option value="latest">最終提出の新しい順</option></select></label>
        <label>検索 <input type="search" class="tss-search" placeholder="名前・出席番号"></label>
      </div>
      <div class="tss-result-count" aria-live="polite"></div>
      <div class="tss-student-grid"></div>
    </div>`;
  let personalTexts = new Map();
  let filter = 'all';
  function refresh() {
    const query = dialog.querySelector('.tss-search').value.normalize('NFKC').trim().toLocaleLowerCase();
    const filtered = rows.filter(row =>
      (filter === 'all' || (filter === 'incomplete' ? row.status !== 'passed' : filter === 'no-record' ? !row.hasRecord && row.status !== 'passed' : row.status === filter)) &&
      (!query || [row.student.display_name, row.student.student_number].join(' ').normalize('NFKC').toLocaleLowerCase().includes(query)));
    const sorted = sortSubmissionStatus(filtered, dialog.querySelector('.tss-sort').value);
    dialog.querySelectorAll('[data-tss-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.tssFilter === filter)));
    dialog.querySelector('.tss-result-count').textContent = sorted.length + '名を表示';
    dialog.querySelector('.tss-student-grid').innerHTML = sorted.length ? sorted.map(row => `
      <article class="tss-student tss-${row.status}">
        <div class="tss-student-heading"><span>No. ${esc(row.student.student_number || '—')}</span><strong>${esc(row.student.display_name || '名前未登録')}</strong></div>
        <div class="tss-student-status">${esc(row.label)}${row.legacyPassed ? '（旧基準）' : ''}</div>
        <div class="tss-metrics"><span>挑戦 <b>${row.attempts}回</b></span><span>Accuracy <b>${row.accuracy == null ? '—' : esc(row.accuracy)+'%'}</b></span><span>WPM <b>${row.wpm == null ? '—' : esc(row.wpm)}</b></span></div>
        ${assignment.student_input_enabled ? '<details><summary>生徒の英文</summary><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(personalTexts.get(row.student.id || row.student.student_id) || '未登録')+'</p></details>' : ''}
        <div class="tss-last">最終提出：${row.last ? esc(new Date(row.last).toLocaleString('ja-JP')) : '—'}${row.manualOnly ? ' · 手入力記録あり' : ''}</div>
      </article>`).join('') : '<p class="tss-empty">該当する生徒はいません。</p>';
  }
  dialog.addEventListener('click', event => {
    const button = event.target.closest('[data-tss-filter]');
    if (button) { filter = button.dataset.tssFilter; refresh(); }
    if (event.target.closest('.tss-close')) dialog.close();
  });
  dialog.querySelector('.tss-sort').addEventListener('change', refresh);
  dialog.querySelector('.tss-search').addEventListener('input', refresh);
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (submissionStatusDialog === dialog) submissionStatusDialog = null;
    if (previousFocus?.isConnected) previousFocus.focus({preventScroll:true});
  }, {once:true});
  document.body.append(dialog);
  refresh();
  dialog.showModal();
  if (assignment.student_input_enabled && !ctx?.demo) getClient('teacher').from('assignment_student_texts').select('student_id,lesson_text').eq('assignment_id',assignment.id).then(({data,error})=>{if(error){dialog.querySelector('.tss-hint').append(' · 英文の取得に失敗しました。');return;}personalTexts=new Map((data||[]).map(row=>[row.student_id,row.lesson_text]));if(dialog.isConnected)refresh();});
}

function renderAssignmentManager() {
  const root = $('#assignmentManagementList');
  if (!root) return;
  const now = Date.now();
  const groups = groupTeacherAssignments(assignments, { now, query: assignmentSearch, sort: assignmentSort });
  for (const [filter, id] of [['all','assignmentCountAll'],['active','assignmentCountActive'],['ended','assignmentCountEnded']]) {
    const counter = document.getElementById(id);
    if (counter) counter.textContent = String(groups.counts[filter]);
  }
  document.querySelectorAll('[data-assignment-filter]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.assignmentFilter === assignmentFilter));
  });
  const selector = $('#assignmentListSort');
  if (selector && selector.value !== assignmentSort) selector.value = assignmentSort;

  if (!assignments.length) {
    root.innerHTML = '<div class="assignment-manager-empty"><strong>課題はまだありません</strong><span>New Assignmentから教材を登録してください。</span></div>';
    return;
  }

  const counts = new Map();
  for (const item of submissions) counts.set(item.assignment_id, (counts.get(item.assignment_id) || 0) + 1);
  const paths = {
    book:'<path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zm0 0v14"/>',
    calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
    users:'<path d="M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m19 0v-2a4 4 0 0 0-3-4"/><circle cx="9.5" cy="7" r="4"/><path d="M16 3a4 4 0 0 1 0 8"/>',
    up:'<path d="M12 20V4m-7 7 7-7 7 7"/>',
    down:'<path d="M12 4v16m-7-7 7 7 7-7"/>',
    mic:'<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-3 0h6"/>',
    edit:'<path d="m16 3 5 5-12 12-6 1 1-6L16 3zm-2 2 5 5"/>',
    more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    chevron:'<path d="m6 9 6 6 6-6"/>',
    eye:'<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',
    trash:'<path d="M3 6h18M9 6V3h6v3m4 0-1 15H6L5 6m5 4v7m4-7v7"/>'
  };
  const icon = name => `<svg class="ta-icon" aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
  const canReorder = classOrderSupported && assignmentSort === 'manual' && !assignmentSearch.trim();
  const preferences = assignmentCollapseStore.read(selectedClass?.id);
  const visible = [];

  function card(item, index, peers, isEnded) {
    const id = esc(item.id);
    const published = item.is_published !== false;
    const release = new Date(item.release_at).getTime();
    const scheduled = Number.isFinite(release) && release > now;
    const status = isEnded ? '終了' : !published ? '下書き' : scheduled ? '公開予定' : '受付中';
    const statusClass = isEnded ? 'ended' : !published ? 'draft' : scheduled ? 'scheduled' : 'active';
    const audio = getAssignmentAudioState(item);
    const warning = audio.status === 'expired' ? 'モデル音声の利用期限（14日）が切れています。Editから再登録してください。'
      : audio.status === 'expiring' ? 'モデル音声の利用期限が3日以内です。' : '';
    const study = item.audience_type === 'targeted';
    const number = study ? '自習教材' : assignmentNumber(item) || item.week_no;
    const moveUpDisabled = !canReorder || index === 0 ? 'disabled' : '';
    const moveDownDisabled = !canReorder || index === peers.length - 1 ? 'disabled' : '';
    return `
      <article class="teacher-assignment-card ta-redesign ta-compact-card">
        <div class="teacher-assignment-week ${study ? 'ta-study-number' : ''}">
          ${study ? '<strong class="assignment-study-label">自習教材</strong>' : `<span>No.</span><strong>${esc(number)}</strong>`}
        </div>
        <div class="teacher-assignment-main">
          <div class="teacher-assignment-heading">
            <div class="ta-heading-copy">
              <div class="ta-thumbnail-title">
                <img class="ta-thumbnail" data-assignment-thumb-id="${id}" data-thumb-key="${esc(item.thumbnail_object_key || '')}" src="${thumbnailUrl(item.thumbnail_data_url)}" alt="" loading="lazy">
                <button type="button" class="teacher-assignment-title tss-title-button" data-assignment-action="submissions" data-assignment-id="${id}" title="課題の提出状況を見る">${esc(item.title)}</button>
              </div>
              <div class="teacher-assignment-meta">
                <span>${icon('book')}${esc(item.category || 'Reading')}</span>
                <span>${icon('calendar')}${esc(assignmentDateTimeLabel(item.release_at))} ～ ${esc(assignmentDateTimeLabel(item.due_at))}</span>
                <span>${icon('users')}${counts.get(item.id) || 0}件の提出記録</span>
                 <button type="button" class="tss-open-button" data-assignment-action="submissions" data-assignment-id="${id}">${icon('users')} 提出状況</button>
                <span class="assignment-publish-badge ${published ? 'published' : 'draft'}">${published ? '公開中' : '非公開'}</span>
                <span class="ta-status-badge ta-status-${statusClass}">${status}</span>
              </div>
              ${warning ? `<div class="ta-audio-warning" role="status">⚠ ${esc(warning)}</div>` : ''}
            </div>
            <div class="ta-card-controls" role="group" aria-label="${esc(item.title)} の操作">
              <div class="ta-reorder" role="group" aria-label="順番を変更">
                <button type="button" class="ta-card-icon-button ta-arrow" aria-label="上に移動" title="上に移動" data-assignment-action="move-up" data-assignment-id="${id}" ${moveUpDisabled}>${icon('up')}</button>
                <button type="button" class="ta-card-icon-button ta-arrow" aria-label="下に移動" title="下に移動" data-assignment-action="move-down" data-assignment-id="${id}" ${moveDownDisabled}>${icon('down')}</button>
              </div>
              <button type="button" class="ta-card-icon-button" aria-label="課題を編集" title="課題を編集・期限を延長" data-assignment-action="edit" data-assignment-id="${id}">${icon('edit')}</button>
              <button type="button" class="ta-card-icon-button" aria-label="課題を複製" title="課題を複製" data-assignment-action="duplicate" data-assignment-id="${id}">${icon('copy')}</button>
              <button type="button" class="ta-card-icon-button ta-card-delete" aria-label="課題を削除" title="課題を削除（確認あり）" data-assignment-action="delete" data-assignment-id="${id}">${icon('trash')}</button>
              <details class="ta-more">
                <summary class="ta-card-icon-button ta-more-trigger" aria-label="その他の操作" title="音読・締切カード・公開設定">${icon('more')}</summary>
                <div class="ta-more-panel" role="group" aria-label="その他の操作">
                  <button type="button" data-assignment-action="practice" data-assignment-id="${id}" ${!String(item.lesson_text || '').trim() ? 'disabled' : ''}>${icon('mic')} 自分で音読</button>
                  <button type="button" data-assignment-action="deadline" data-assignment-id="${id}">${icon('calendar')} 締切カード</button>
                  <button type="button" data-assignment-action="toggle" data-assignment-id="${id}">${icon('eye')} ${published ? 'Unpublish（非公開）' : 'Publish（公開）'}</button>
                </div>
              </details>
            </div>
          </div>
        </div>
      </article>`;
  }

  function group(kind, rows) {
    const isEnded = kind === 'ended';
    const title = isEnded ? '終了した課題' : '受付中の課題';
    const collapsed = assignmentSearch.trim()
      ? assignmentSearchGroupState[kind] === true
      : isAssignmentGroupCollapsed(kind, preferences);
    const countText = assignmentSearch.trim() ? `${rows.length} / ${groups.counts[kind]}件` : `${groups.counts[kind]}件`;
    if (!collapsed) visible.push(...rows);
    return `
      <section class="ta-assignment-group ta-group-${kind}" aria-label="${title}">
        <button type="button" class="ta-group-toggle" data-assignment-group-toggle="${kind}" aria-expanded="${!collapsed}" aria-controls="ta-group-${kind}-cards">
          <span class="ta-group-dot" aria-hidden="true">${isEnded ? '✓' : '●'}</span>
          <span class="ta-group-title">${title} <span class="ta-group-count">(${countText})</span></span>
          <span class="ta-group-hint">${collapsed ? 'クリックして再表示' : 'クリックして折りたたむ'}</span>
          ${icon('chevron')}
        </button>
        <div class="ta-group-cards" id="ta-group-${kind}-cards" ${collapsed ? 'hidden' : ''}>
          ${rows.length ? rows.map((item, index) => card(item, index, rows, isEnded)).join('') : '<p class="ta-group-empty">該当する課題はありません。</p>'}
        </div>
      </section>`;
  }

  root.innerHTML = [
    assignmentFilter === 'ended' ? '' : group('active', groups.active),
    group('ended', groups.ended)
  ].join('');
  // Never sign R2 thumbnail URLs for cards hidden inside a closed group.
  if (!ctx?.demo && visible.length) void hydrateThumbnailCards(visible, getClient('teacher'), root);
}

// Class-local display ordering. Assignment IDs and Gradebook numbers stay fixed.
async function moveAssignmentDisplayOrder(assignmentId, direction) {
  if (!selectedClass || !classOrderSupported) return;
  const previous = sortClassAssignments(assignments);
  const next = moveTeacherAssignmentWithinGroup(previous, assignmentId, direction);
  if (next.every((item, i) => item.id === previous[i]?.id)) return;

  if (ctx.demo) {
    assignments = next.map((assignment, i) => ({
      ...assignment, class_display_order: i + 1
    }));
    render();
    return;
  }

  const { error } = await getClient('teacher').rpc('reorder_class_assignments', {
    p_class_id: selectedClass.id,
    p_assignment_ids: next.map(item => item.id)
  });
  if (error) throw error;
  await loadClass(selectedClass.id);
  render();
}

// ==========================================
// SUMMARY
// ==========================================

function renderSummary() {

  const best =
    bestSubmissionMap(
      submissions
    );

  const manual =
    manualScoreMap(
      manualScores
    );

  const activeAssignments =
    visibleAssignments();

  const released =
    activeAssignments.filter(
      assignment =>
        new Date(
          assignment.release_at
        ) <=
        new Date()
    );


  let done = 0;

  const values = [];


  students.forEach(
    student => {

      released.forEach(
        assignment => {

          const key =
            `${student.id}|${assignment.id}`;

          if (
            manual.has(key) ||
            best.has(key)
          ) {
            done++;
          }

        }
      );


      activeAssignments.forEach(
        assignment => {

          const key =
            `${student.id}|${assignment.id}`;

          const manualRow =
            manual.get(key);

          const result =
            best.get(key);


          const accuracy = effectiveMetric(manualRow, result, 'accuracy');
          if (accuracy !== null) values.push(accuracy);

        }
      );

    }
  );


  const possible =
    students.length *
    released.length;


  $('#studentCount').textContent =
    students.length;

  $('#assignmentCount').textContent =
    activeAssignments.length;

  $('#submissionRate').textContent =
    possible
      ? `${Math.round(
          done /
          possible *
          100
        )}%`
      : '—';

  $('#classAverage').textContent =
    values.length
      ? `${Math.round(
          values.reduce(
            (a, b) =>
              a + b,
            0
          ) /
          values.length
        )}%`
      : '—';
}

function bestWpmSubmissionMap(rows) { return bestMetricMap(rows, "wpm"); }

function bestComprehensionSubmissionMap(rows) { return bestMetricMap(rows, "comprehension"); }

function gradebookMetricLabel(
  metric
) {

  if (metric === 'wpm') {
    return 'WPM';
  }

  if (
    metric ===
    'comprehension'
  ) {
    return 'Reading Performance';
  }

  if (metric === 'all') {
    return 'All';
  }

  return 'Accuracy';
}


function updateGradebookDefaultLabel() {

  const label =
    $('#gradebookDefaultLabel');


  if (label) {

    label.textContent =
      `Default: ${gradebookMetricLabel(
        gradebookDefaultMetric
      )}`;
  }


  const button =
    $('#setGradebookDefault');


  if (button) {

    const isCurrentDefault =
      gradebookMetricMode ===
      gradebookDefaultMetric;


    button.textContent =
      isCurrentDefault
        ? '★ デフォルト'
        : '☆ デフォルトに設定';
  }
}

function ensureGradebookControls() {
  const galleryButton = $('#writingGalleryButton');
  if (galleryButton) {
    galleryButton.disabled = !assignments.some(a=>a.student_input_enabled);
    galleryButton.onclick = () => openWritingGallery({
      assignments, className: selectedClass?.name || '',
      rosterFor: a => sortSubmissionStatus(buildSubmissionStatus(a,students,submissions,[],preservedPasses,submissionRoster),'number'),
      fetchTexts: async (id,ids) => {
        if(ctx?.demo)return [];
        const {data,error}=await getClient('teacher').from('assignment_student_texts').select('student_id,lesson_text,focus_ranges').eq('assignment_id',id).in('student_id',ids);
        if(error)throw error;
        return data||[];
      }
    });
  }


  const tableWrap =
    $('#gradeBody')
      ?.closest(
        '.table-wrap'
      );


  if (!tableWrap) {
    return;
  }


  let controls =
    $('#gradebookControls');


  if (!controls) {

    controls =
      document.createElement(
        'div'
      );


    controls.id =
      'gradebookControls';

    controls.className =
      'gradebook-controls';


    controls.innerHTML =
      `
        <div class="gradebook-audience-tabs" role="tablist" aria-label="成績表の種類">
  <button type="button" class="gradebook-audience-tab" role="tab" id="gradebookClassTab">クラス課題</button>
  <button type="button" class="gradebook-audience-tab" role="tab" id="gradebookIndividualTab">個別自習教材</button>
</div>
<div class="gradebook-view-control">

          <span class="tiny muted">
            表示
          </span>

          <select
            id="gradebookMetricMode"
            class="input">

            <option value="accuracy">
              Accuracy
            </option>

            <option value="wpm">
              WPM
            </option>

            <option value="comprehension">
              Reading Performance
            </option>

            <option value="all">
              All
            </option>

          </select>

          <button
            id="setGradebookDefault"
            type="button"
            class="btn btn-sm btn-light">

            ☆ デフォルトに設定

          </button>

          <span
            id="gradebookDefaultLabel"
            class="tiny muted">
          </span>

        </div>


        <button
          id="exportGradebookCsv"
          type="button"
          class="btn btn-light">

          CSV Export

        </button>
      `;


    tableWrap.insertAdjacentElement(
      'beforebegin',
      controls
    );
    if (galleryButton) controls.querySelector('.gradebook-audience-tabs').append(galleryButton);


    for (const [id, mode] of [['gradebookClassTab', 'class'], ['gradebookIndividualTab', 'targeted']]) {
  document.getElementById(id)?.addEventListener('click', () => {
    gradebookAudienceMode = mode;
    renderTable();
  });
}
$('#gradebookMetricMode')?.addEventListener(
        'change',
        event => {

          gradebookMetricMode =
            event.target.value;


          renderTable();
        }
      );


    $('#exportGradebookCsv')
      ?.addEventListener(
        'click',
        exportGradebookCsv
      );

    $('#setGradebookDefault')
      ?.addEventListener(
        'click',
        () => {

          gradebookDefaultMetric =
            gradebookMetricMode;


          localStorage.setItem(
            'copeak_gradebook_default_metric',
            gradebookDefaultMetric
          );


          updateGradebookDefaultLabel();
        }
      );
  }


  for (const [id, mode] of [['gradebookClassTab', 'class'], ['gradebookIndividualTab', 'targeted']]) {
  const button = document.getElementById(id);
  if (button) {
    button.classList.toggle('active', gradebookAudienceMode === mode);
    button.setAttribute('aria-selected', String(gradebookAudienceMode === mode));
  }
}
const select = $('#gradebookMetricMode');


  if (select) {
    select.value =
      gradebookMetricMode;
  }


  const hint =
    tableWrap
      .nextElementSibling;


  if (
    hint &&
    hint.classList
      ?.contains(
        'muted'
      )
  ) {

    hint.textContent =
      (gradebookAudienceMode === 'class'
 ? 'クラス課題のみを集計します。個別自習教材は平均・提出率に含めません。'
 : '個別自習教材の記録です。配布対象外の生徒は「対象外」と表示します。') + ' Accuracy/WPMは各項目の最高記録です。PASSには1回の音読で設定された基準を同時達成する必要があります。旧ルールでの合格は保護し、完了扱いにします。今後の新規合格は1回の音読で基準を同時達成する方式です。Reading Performanceは別指標です。';
  }
}





function csvEscape(
  value
) {

  const text =
    String(
      value ??
      ''
    );


  return `"${text.replace(
    /"/g,
    '""'
  )}"`;
}


function assignmentPassResult(assignment, passingAttempts, key) {
  const base = evaluatePassCriteria(assignment, null, null);
  const record = passingAttempts.get(key);
  return {
    ...base,
    configured: base.configured || Boolean(record?.legacy_pass),
    passed: Boolean(record?.legacy_pass) || (base.configured && Boolean(record)),
    legacyPassed: Boolean(record?.legacy_pass)
  };
}

function exportGradebookCsv() {
const activeAssignments = visibleAssignments(gradebookAudienceMode);
const passingAttempts = buildPassingAttemptMap(activeAssignments, submissions, preservedPasses);


  const bestAccuracy =
    bestSubmissionMap(
      submissions
    );


  const bestWpm =
    bestWpmSubmissionMap(
      submissions
    );


  const bestComp =
    bestComprehensionSubmissionMap(
      submissions
    );


  const manual =
    manualScoreMap(
      manualScores
    );


  const attempts =
    attemptCountMap(
      submissions
    );


  const headers = [
    'Student No.',
    'Student'
  ];


  activeAssignments.forEach(
    assignment => {
const label = assignment.audience_type === 'targeted' ? `自習教材 ${assignment.title}` : `#${assignmentNumber(assignment) || assignment.week_no}`;
headers.push(`${label} Accuracy`, `${label} WPM`, `${label} Reading Performance`, `${label} Reads`, `${label} Pass`
      );

    }
  );


  const rows =
    students.map(
      student => {

        const row = [
          student.student_number ||
            '',
          student.display_name ||
            ''
        ];


        activeAssignments.forEach(assignment => {
if (gradebookAudienceMode === 'targeted' && !targetsStudent(assignment, student.id)) {
  row.push('', '', '', '', '');
  return;
}
const key = `${student.id}|${assignment.id}`;


            const manualRow =
              manual.get(key);


            const accuracyResult =
              bestAccuracy.get(key);

            const wpmResult =
              bestWpm.get(key);

            const compResult =
              bestComp.get(key);


            const accuracy = effectiveMetric(manualRow, accuracyResult, 'accuracy') ?? '';
            const wpm = effectiveMetric(manualRow, wpmResult, 'wpm') ?? '';
            const comprehension = effectiveMetric(manualRow, compResult, 'comprehension') ?? '';


            const passResultCsv =
              assignmentPassResult(assignment, passingAttempts, key);


            row.push(
              accuracy,
              wpm,
              comprehension,
              attempts.get(key) ||
                0,
              passResultCsv.configured
                ? (
                    passResultCsv.passed
                      ? (passResultCsv.legacyPassed ? 'PASS (previous rule)' : 'PASS')
                      : 'NOT YET'
                  )
                : ''
            );

          }
        );


        return row;
      }
    );


  const csv =
    [
      headers,
      ...rows
    ]
      .map(
        row =>
          row
            .map(csvEscape)
            .join(',')
      )
      .join(
        "\r\n"
      );


  const blob =
    new Blob(
      [
        '\uFEFF',
        csv
      ],
      {
        type:
          'text/csv;charset=utf-8'
      }
    );


  const url =
    URL.createObjectURL(
      blob
    );


  const link =
    document.createElement(
      'a'
    );


  link.href =
    url;


  link.download =
    gradebookAudienceMode === 'targeted' ? 'copeak-individual-study.csv' : 'copeak-gradebook.csv';


  document.body.appendChild(
    link
  );


  link.click();

  link.remove();


  URL.revokeObjectURL(
    url
  );
}

function renderTable() {
ensureGradebookControls();
const activeAssignments = visibleAssignments(gradebookAudienceMode);
const passingAttempts = buildPassingAttemptMap(activeAssignments, submissions, preservedPasses);


  const bestAccuracy =
    bestSubmissionMap(
      submissions
    );


  const bestWpm =
    bestWpmSubmissionMap(
      submissions
    );


  const bestComp =
    bestComprehensionSubmissionMap(
      submissions
    );


  const manual =
    manualScoreMap(
      manualScores
    );


  const attempts =
    attemptCountMap(
      submissions
    );


  const query =
    $('#studentSearch')
      .value
      .trim()
      .toLowerCase();


  const visibleStudents =
    students.filter(
      student =>
        student.display_name
          .toLowerCase()
          .includes(query)
        ||
        String(
          student.student_number ||
          ''
        ).includes(query)
    );


  $('#gradeHead').innerHTML =
    `
      <tr>

        <th>Student</th>

        ${
          activeAssignments
            .map(assignment => {
              const pass = evaluatePassCriteria(assignment, null, null);
              const criteria = pass.configured
                ? [
                    pass.targets.accuracy === null ? null : `Accuracy ≥${pass.targets.accuracy}%`,
                    pass.targets.wpm === null ? null : `WPM ≥${pass.targets.wpm}`
                  ].filter(Boolean).join(' · ')
                : '';
              const heading = assignment.audience_type === 'targeted'
                ? `自習教材：${esc(assignment.title)}`
                : `#${assignmentNumber(assignment) || assignment.week_no}`;
              const tooltip = `${assignment.title || '課題'}${criteria ? `\n合格基準：${criteria}` : '\n合格基準：未設定'}`;
              return `<th title="${esc(tooltip)}">${heading}</th>`;
            })
            .join('')
        }

        <th>Reads</th>
        <th>Done</th>
        <th>Avg.</th>

      </tr>
    `;


  $('#gradeBody').innerHTML =
    visibleStudents
      .map(
        student => {

          let done = 0;
          let totalReads = 0;

          let aSum = 0;
          let aCount = 0;

          let wSum = 0;
          let wCount = 0;

          let cSum = 0;
          let cCount = 0;


          const cells = activeAssignments.map(assignment => {
if (gradebookAudienceMode === 'targeted' && !targetsStudent(assignment, student.id)) {
  return '<td class="gradebook-not-assigned" title="この生徒には配布されていません">対象外</td>';
}
const key = `${student.id}|${assignment.id}`;


                  const manualRow =
                    manual.get(key);


                  const aResult =
                    bestAccuracy.get(key);

                  const wResult =
                    bestWpm.get(key);

                  const cResult =
                    bestComp.get(key);


                  const accuracy = effectiveMetric(manualRow, aResult, 'accuracy');
                  const wpm = effectiveMetric(manualRow, wResult, 'wpm');
                  const comprehension = effectiveMetric(manualRow, cResult, 'comprehension');


                  const reads =
                    attempts.get(key) ||
                    0;


                  totalReads +=
                    reads;


                  const passResult = assignmentPassResult(assignment, passingAttempts, key);
                  if (passResult.configured ? passResult.passed :
                      (accuracy !== null || wpm !== null || comprehension !== null)) {
                    done++;
                  }


                  if (accuracy !== null) {
                    aSum += accuracy;
                    aCount++;
                  }


                  if (wpm !== null) {
                    wSum += wpm;
                    wCount++;
                  }


                  if (
                    comprehension !== null
                  ) {
                    cSum += comprehension;
                    cCount++;
                  }


                  const detail =
                    `Accuracy ${
                      accuracy === null
                        ? '—'
                        : `${accuracy}%`
                    } / WPM ${
                      wpm === null
                        ? '—'
                        : wpm
                    } / Reading Performance ${
                      comprehension === null
                        ? '—'
                        : `${comprehension}/100`
                    } / Reads ${reads}`;


                  const passHtml =
                    passResult.passed

                      ? `
                          <div
                            class="grade-pass-badge"
                            title="${passResult.legacyPassed ? '旧基準で取得済みの合格を保護しています' : '1回の音読でAccuracyとWPMの設定基準を同時にクリア'}">

                            ✓ PASS

                          </div>
                        `

                      : '';

                  const metricButton =
                    (
                      metric,
                      label,
                      value
                    ) => {

                      return `
                        <button
                          type="button"
                          class="grade grade-score-edit ${
                            value === null
                              ? 'missing'
                              : ''
                          }"
                          data-metric-edit="1"
                          data-metric="${metric}"
                          data-student-id="${student.id}"
                          data-assignment-id="${assignment.id}"
                          data-current-value="${
                            value === null
                              ? ''
                              : value
                          }"
                          title="${esc(
                            `${detail} / ${label}をクリックして修正`
                          )}">

                          ${
                            label
                              ? `${label} `
                              : ''
                          }${
                            value === null
                              ? '—'
                              : value
                          }

                        </button>
                      `;
                    };


                  let display =
                    '';


                  if (
                    gradebookMetricMode ===
                    'wpm'
                  ) {

                    display =
                      metricButton(
                        'wpm',
                        '',
                        wpm
                      );

                  } else if (
                    gradebookMetricMode ===
                    'comprehension'
                  ) {

                    display =
                      metricButton(
                        'comprehension',
                        '',
                        comprehension
                      );

                  } else if (
                    gradebookMetricMode ===
                    'all'
                  ) {

                    display =
                      `
                        <div class="grade-metric-stack">

                          ${metricButton(
                            'accuracy',
                            'A',
                            accuracy
                          )}

                          ${metricButton(
                            'wpm',
                            'W',
                            wpm
                          )}

                          ${metricButton(
                            'comprehension',
                            'RP',
                            comprehension
                          )}

                        </div>
                      `;

                  } else {

                    display =
                      metricButton(
                        'accuracy',
                        '',
                        accuracy
                      );
                  }


                  return `
                    <td
                      title="${esc(
                        detail
                      )}">

                      ${display}

                      ${passHtml}

                      <div class="tiny muted">
                        ${reads}
                        read${reads === 1 ? '' : 's'}
                      </div>

                    </td>
                  `;
                }
              )
              .join('');


          const avgA =
            aCount
              ? Math.round(
                  aSum /
                  aCount
                )
              : null;


          const avgW =
            wCount
              ? Math.round(
                  wSum /
                  wCount
                )
              : null;


          const avgC =
            cCount
              ? Math.round(
                  cSum /
                  cCount
                )
              : null;


          const average =
            gradebookMetricMode ===
              'wpm'

              ? (
                  avgW ??
                  '—'
                )

              : gradebookMetricMode ===
                  'comprehension'

                ? (
                    avgC === null
                      ? '—'
                      : `${avgC}%`
                  )

                : gradebookMetricMode ===
                    'all'

                  ? `A ${
                      avgA ?? '—'
                    } / W ${
                      avgW ?? '—'
                    } / C ${
                      avgC ?? '—'
                    }`

                  : (
                      avgA === null
                        ? '—'
                        : `${avgA}%`
                    );


          return `
            <tr>

              <td>

                <span class="gradebook-student-number">
                  ${esc(
                    student.student_number ||
                    '—'
                  )}
                </span>

                <strong>
                  ${esc(
                    student.display_name
                  )}
                </strong>

              </td>

              ${cells}

              <td>
                <strong>
                  ${totalReads}
                </strong>
              </td>

              <td>
                <strong>
                  ${done}/${gradebookAudienceMode === 'targeted' ? activeAssignments.filter(assignment => targetsStudent(assignment, student.id)).length : activeAssignments.length}
                </strong>
              </td>

              <td>
                <strong>
                  ${average}
                </strong>
              </td>

            </tr>
          `;

        }
      )
      .join('');
}


// ==========================================
// ASSIGNMENT READING LEADERBOARD
// ==========================================

function teacherRankStudent(
  studentId
) {

  return students.find(
    student =>
      student.id ===
      studentId
  ) ||
  null;
}


function teacherRankBadge(
  value
) {

  const rank =
    Number(value);


  if (
    !Number.isFinite(rank) ||
    rank <= 0
  ) {

    return '—';
  }


  if (rank === 1) {
    return '🥇';
  }


  if (rank === 2) {
    return '🥈';
  }


  if (rank === 3) {
    return '🥉';
  }


  return `#${Math.round(rank)}`;
}


function teacherRankableAssignments() {

  const rankIds =
    new Set(
      readingRankings.map(
        row =>
          row.assignment_id
      )
    );


  return assignments
    .filter(
      assignment =>
        assignment
          .is_published !==
          false &&
        rankIds.has(
          assignment.id
        )
    )
    .sort(
      (a, b) =>
        Number(
          b.week_no || 0
        ) -
        Number(
          a.week_no || 0
        )
    );
}


function leaderboardColumn(
  sourceRows,
  title,
  icon,
  rankKey,
  valueKey,
  formatter
) {

  const rows =
    sourceRows
      .filter(
        row =>
          row[rankKey] !==
            null &&
          row[rankKey] !==
            undefined
      )
      .sort(
        (a, b) =>
          Number(
            a[rankKey]
          ) -
          Number(
            b[rankKey]
          )
      )
      .slice(
        0,
        5
      );


  const items =
    rows.length

      ? rows
          .map(
            row => {

              const student =
                teacherRankStudent(
                  row.student_id
                );


              const name =
                student
                  ?.display_name ||
                'Student';


              const number =
                student
                  ?.student_number

                  ? `No.${student.student_number}`

                  : '';


              return `
                <div class="teacher-rank-row">

                  <div class="teacher-rank-place">

                    ${teacherRankBadge(
                      row[rankKey]
                    )}

                  </div>

                  <div class="teacher-rank-student">

                    <strong>
                      ${esc(name)}
                    </strong>

                    <span>
                      ${esc(number)}
                    </span>

                  </div>

                  <div class="teacher-rank-score">

                    ${formatter(
                      row[valueKey]
                    )}

                  </div>

                </div>
              `;
            }
          )
          .join('')

      : `
          <div class="teacher-rank-empty">
            まだ記録がありません。
          </div>
        `;


  return `
    <div class="teacher-rank-column">

      <div class="teacher-rank-column-title">

        <span>
          ${icon}
        </span>

        <strong>
          ${title}
        </strong>

      </div>

      ${items}

    </div>
  `;
}


function leaderboardPresentationActive() {

  const root =
    $('#classReadingLeaderboard');


  return Boolean(
    root &&
    (
      document.fullscreenElement ===
        root ||
      document.body.classList.contains(
        'leaderboard-presenting'
      )
    )
  );
}


async function toggleLeaderboardPresentation() {

  const root =
    $('#classReadingLeaderboard');


  if (!root) {
    return;
  }


  const active =
    leaderboardPresentationActive();


  if (active) {

    if (
      document.fullscreenElement &&
      typeof document.exitFullscreen ===
        'function'
    ) {

      try {
        await document.exitFullscreen();
      } catch (error) {

        console.warn(
          '[Copeak Classroom] fullscreen exit failed',
          error
        );
      }
    }


    document.body.classList.remove(
      'leaderboard-presenting'
    );


    root.dataset.rankSignature =
      '';


    renderClassLeaderboard();

    return;
  }


  document.body.classList.add(
    'leaderboard-presenting'
  );


  root.dataset.rankSignature =
    '';


  renderClassLeaderboard();


  if (
    typeof root.requestFullscreen ===
    'function'
  ) {

    try {

      await root.requestFullscreen({
        navigationUI:
          'hide'
      });

    } catch (error) {

      // requestFullscreen非対応・拒否時も
      // fixedレイアウトの投影モードは維持する。
      console.warn(
        '[Copeak Classroom] native fullscreen unavailable',
        error
      );
    }
  }
}


function leaderboardStudentOptions(
  rows
) {

  const map =
    new Map();


  rows.forEach(
    row => {

      if (
        map.has(
          row.student_id
        )
      ) {
        return;
      }


      const student =
        teacherRankStudent(
          row.student_id
        );


      map.set(
        row.student_id,
        {
          id:
            row.student_id,

          name:
            student
              ?.display_name ||
            'Student',

          number:
            student
              ?.student_number ||
            ''
        }
      );
    }
  );


  return [
    ...map.values()
  ].sort(
    (a, b) => {

      const numberA =
        Number(
          a.number
        );

      const numberB =
        Number(
          b.number
        );


      if (
        Number.isFinite(numberA) &&
        Number.isFinite(numberB) &&
        numberA !== numberB
      ) {

        return numberA -
          numberB;
      }


      return String(
        a.name
      ).localeCompare(
        String(
          b.name
        ),
        'ja'
      );
    }
  );
}


function renderClassLeaderboard() {

  const metricsSection =
    $('#classAverage')
      ?.closest(
        'section'
      );


  if (!metricsSection) {
    return;
  }


  let root =
    $('#classReadingLeaderboard');


  if (!root) {

    root =
      document.createElement(
        'section'
      );


    root.id =
      'classReadingLeaderboard';


    root.className =
      'paper section class-reading-leaderboard';


    metricsSection
      .insertAdjacentElement(
        'afterend',
        root
      );
  }


  const rankAssignments =
    teacherRankableAssignments();


  if (!rankAssignments.length) {

    root.innerHTML = `
      <div class="panel-title">

        <div>

          <div class="eyebrow">
            ASSIGNMENT LEADERBOARD
          </div>

          <h2>
            課題別 Reading Ranking
          </h2>

        </div>

      </div>


      <div class="teacher-rank-empty">
        順位を表示できる公開済み課題はまだありません。
      </div>
    `;


    return;
  }


  if (
    !rankAssignments.some(
      assignment =>
        assignment.id ===
        activeReadingRankAssignmentId
    )
  ) {

    activeReadingRankAssignmentId =
      rankAssignments[0].id;
  }


  const selectedAssignment =
    rankAssignments.find(
      assignment =>
        assignment.id ===
        activeReadingRankAssignmentId
    ) ||
    rankAssignments[0];


  const selectedRows =
    readingRankings.filter(
      row =>
        row.assignment_id ===
        selectedAssignment.id
    );


  const filterStudents =
    leaderboardStudentOptions(
      selectedRows
    );


  const visibleRows =
    selectedRows.filter(
      row =>
        !leaderboardHiddenStudentIds
          .has(
            row.student_id
          )
    );


  const totalStudents =
    Math.max(
      0,
      Number(
        selectedRows[0]
          ?.total_students
      ) || 0
    );


  const submittedStudents =
    selectedRows.filter(
      row =>
        Number(
          row.total_attempts
        ) > 0
    ).length;


  const hiddenCount =
    filterStudents.filter(
      student =>
        leaderboardHiddenStudentIds
          .has(
            student.id
          )
    ).length;


  const visibleMetricCount =
    Math.max(
      1,
      leaderboardVisibleMetrics
        .size
    );


  const isPresenting =
    leaderboardPresentationActive();


  const signature =
    [
      selectedAssignment.id,
      totalStudents,
      submittedStudents,
      JSON.stringify(
        selectedRows
      ),
      [
        ...leaderboardVisibleMetrics
      ]
        .sort()
        .join(','),
      [
        ...leaderboardHiddenStudentIds
      ]
        .sort()
        .join(','),
      leaderboardStudentFilterOpen
        ? 'filter-open'
        : 'filter-closed',
      isPresenting
        ? 'presenting'
        : 'normal',
      rankAssignments
        .map(
          assignment =>
            `${assignment.id}:${assignment.week_no}:${assignment.title}`
        )
        .join('|')
    ].join('::');


  if (
    root.dataset
      .rankSignature ===
    signature
  ) {

    return;
  }


  root.dataset.rankSignature =
    signature;


  const options =
    rankAssignments
      .map(
        assignment => `
          <option
            value="${assignment.id}"
            ${
              assignment.id ===
              selectedAssignment.id
                ? 'selected'
                : ''
            }>

            ${esc(assignmentLabel(assignment))} — ${esc(
              assignment.title
            )}

          </option>
        `
      )
      .join('');


  const audienceLabel =
    selectedAssignment
      .audience_type ===
      'targeted'

      ? '個別自習教材' : 'クラス課題';


  const metricToggle =
    (
      key,
      icon,
      label
    ) => {

      const active =
        leaderboardVisibleMetrics
          .has(
            key
          );


      const lastActive =
        active &&
        leaderboardVisibleMetrics
          .size ===
          1;


      return `
        <button
          type="button"
          class="
            teacher-rank-display-toggle
            ${active ? 'active' : ''}
          "
          data-rank-metric="${key}"
          ${lastActive ? 'disabled' : ''}>

          <span>
            ${icon}
          </span>

          ${label}

        </button>
      `;
    };


  const studentCheckboxes =
    filterStudents
      .map(
        student => {

          const hidden =
            leaderboardHiddenStudentIds
              .has(
                student.id
              );


          return `
            <label class="teacher-rank-student-option">

              <input
                type="checkbox"
                data-rank-student-id="${esc(
                  student.id
                )}"
                ${hidden ? '' : 'checked'}>

              <span class="teacher-rank-student-option-number">
                ${
                  student.number
                    ? `No.${esc(
                        student.number
                      )}`
                    : '—'
                }
              </span>

              <strong>
                ${esc(
                  student.name
                )}
              </strong>

            </label>
          `;
        }
      )
      .join('');


  const columns = [];


  if (
    leaderboardVisibleMetrics
      .has(
        'accuracy'
      )
  ) {

    columns.push(
      leaderboardColumn(
        visibleRows,
        'Accuracy',
        '🎯',
        'accuracy_rank',
        'best_accuracy',
        value =>
          value === null ||
          value === undefined

            ? '—'

            : `${
                Number(
                  value
                ).toFixed(1)
              }%`
      )
    );
  }


  if (
    leaderboardVisibleMetrics
      .has(
        'wpm'
      )
  ) {

    columns.push(
      leaderboardColumn(
        visibleRows,
        'WPM',
        '⚡',
        'wpm_rank',
        'best_wpm',
        value =>
          value === null ||
          value === undefined

            ? '—'

            : Math.round(
                Number(
                  value
                )
              )
      )
    );
  }


  if (
    leaderboardVisibleMetrics
      .has(
        'practice'
      )
  ) {

    columns.push(
      leaderboardColumn(
        visibleRows,
        'Practice',
        '🔥',
        'practice_rank',
        'total_attempts',
        value =>
          `${
            Math.max(
              0,
              Number(value) ||
              0
            )
          } reads`
      )
    );
  }


  root.innerHTML = `
    <div class="panel-title teacher-rank-main-title">

      <div>

        <div class="eyebrow">
          ASSIGNMENT LEADERBOARD
        </div>

        <h2>
          ${
            isPresenting
              ? `${esc(assignmentLabel(selectedAssignment))} ${esc(
                  selectedAssignment.title
                )}`
              : '課題別 Reading Ranking'
          }
        </h2>

        <p class="muted">
          ${
            isPresenting
              ? 'READING LEADERBOARD'
              : '課題を選択してTop 5を確認します。'
          }
        </p>

      </div>


      <button
        type="button"
        class="
          btn
          ${
            isPresenting
              ? 'btn-danger'
              : 'btn-dark'
          }
          teacher-rank-present-button
        "
        data-rank-present>

        ${
          isPresenting
            ? '✕ 投影を終了'
            : '🖥 投影モード'
        }

      </button>

    </div>


    <div class="teacher-rank-toolbar">

      <div class="reading-rank-picker ranking-picker-v4 teacher-rank-picker-compact">

        <div class="reading-rank-picker-icon">
          📊
        </div>


        <label class="reading-rank-picker-copy">

          <span>
            ランキングを見る課題
          </span>


          <div class="reading-rank-select-wrap">

            <select
              class="reading-rank-select"
              data-teacher-rank-select>

              ${options}

            </select>

          </div>

        </label>

      </div>


      <div class="teacher-rank-view-controls">

        ${metricToggle(
          'accuracy',
          '🎯',
          'Accuracy'
        )}

        ${metricToggle(
          'wpm',
          '⚡',
          'WPM'
        )}

        ${metricToggle(
          'practice',
          '🔥',
          'Practice'
        )}


        <details
          class="teacher-rank-student-filter"
          ${
            leaderboardStudentFilterOpen
              ? 'open'
              : ''
          }>

          <summary>

            👤 生徒

            ${
              hiddenCount
                ? `<b>${hiddenCount}人非表示</b>`
                : ''
            }

          </summary>


          <div class="teacher-rank-student-menu">

            <div class="teacher-rank-student-menu-head">

              <div>

                <strong>
                  表示する生徒
                </strong>

                <span>
                  チェックを外すと投影画面から非表示になります。
                </span>

              </div>

              ${
                hiddenCount
                  ? `
                    <button
                      type="button"
                      data-rank-reset-students>
                      全員表示
                    </button>
                  `
                  : ''
              }

            </div>


            <div class="teacher-rank-student-list">
              ${studentCheckboxes}
            </div>

          </div>

        </details>

      </div>

    </div>


    <div class="teacher-rank-meta-bar">

      <strong>
        ${esc(assignmentLabel(selectedAssignment))}
      </strong>

      <span class="teacher-rank-meta-title">
        ${esc(
          selectedAssignment.title
        )}
      </span>

      <span>
        ${audienceLabel}
      </span>

      <span>
        対象 ${totalStudents}人
      </span>

      <span class="submitted">
        提出 ${submittedStudents}/${totalStudents}
      </span>

      ${
        hiddenCount
          ? `
            <span class="teacher-rank-hidden-count">
              非表示 ${hiddenCount}人
            </span>
          `
          : ''
      }

    </div>


    <div
      class="
        teacher-rank-grid
        metrics-${visibleMetricCount}
      ">

      ${columns.join('')}

    </div>


    ${
      submittedStudents === 0

        ? `
          <div class="teacher-rank-no-submissions">

            <strong>
              まだ提出はありません。
            </strong>

            <span>
              最初の結果が保存されるとランキングが表示されます。
            </span>

          </div>
        `

        : ''
    }
  `;


  root
    .querySelector(
      '[data-teacher-rank-select]'
    )
    ?.addEventListener(
      'change',
      event => {

        activeReadingRankAssignmentId =
          event.target.value;


        root.dataset.rankSignature =
          '';


        renderClassLeaderboard();
      }
    );


  root
    .querySelectorAll(
      '[data-rank-metric]'
    )
    .forEach(
      button => {

        button.addEventListener(
          'click',
          () => {

            const metric =
              button.dataset
                .rankMetric;


            if (
              leaderboardVisibleMetrics
                .has(
                  metric
                )
            ) {

              if (
                leaderboardVisibleMetrics
                  .size <= 1
              ) {
                return;
              }


              leaderboardVisibleMetrics
                .delete(
                  metric
                );

            } else {

              leaderboardVisibleMetrics
                .add(
                  metric
                );
            }


            root.dataset.rankSignature =
              '';


            renderClassLeaderboard();
          }
        );
      }
    );


  const studentDetails =
    root.querySelector(
      '.teacher-rank-student-filter'
    );


  studentDetails
    ?.addEventListener(
      'toggle',
      () => {

        leaderboardStudentFilterOpen =
          studentDetails.open;
      }
    );


  root
    .querySelectorAll(
      '[data-rank-student-id]'
    )
    .forEach(
      checkbox => {

        checkbox.addEventListener(
          'change',
          () => {

            const studentId =
              checkbox.dataset
                .rankStudentId;


            if (
              checkbox.checked
            ) {

              leaderboardHiddenStudentIds
                .delete(
                  studentId
                );

            } else {

              leaderboardHiddenStudentIds
                .add(
                  studentId
                );
            }


            leaderboardStudentFilterOpen =
              true;


            root.dataset.rankSignature =
              '';


            renderClassLeaderboard();
          }
        );
      }
    );


  root
    .querySelector(
      '[data-rank-reset-students]'
    )
    ?.addEventListener(
      'click',
      event => {

        event.preventDefault();


        leaderboardHiddenStudentIds
          .clear();


        leaderboardStudentFilterOpen =
          true;


        root.dataset.rankSignature =
          '';


        renderClassLeaderboard();
      }
    );


  root
    .querySelector(
      '[data-rank-present]'
    )
    ?.addEventListener(
      'click',
      toggleLeaderboardPresentation
    );
}


document.addEventListener(
  'fullscreenchange',
  () => {

    const root =
      $('#classReadingLeaderboard');


    if (!root) {
      return;
    }


    if (
      document.fullscreenElement !==
      root
    ) {

      document.body.classList.remove(
        'leaderboard-presenting'
      );
    }


    root.dataset.rankSignature =
      '';


    renderClassLeaderboard();
  }
);


document.addEventListener(
  'keydown',
  event => {

    if (
      event.key !==
      'Escape'
    ) {
      return;
    }


    if (
      document.fullscreenElement
    ) {
      return;
    }


    if (
      !document.body.classList.contains(
        'leaderboard-presenting'
      )
    ) {
      return;
    }


    document.body.classList.remove(
      'leaderboard-presenting'
    );


    const root =
      $('#classReadingLeaderboard');


    if (root) {

      root.dataset.rankSignature =
        '';


      renderClassLeaderboard();
    }
  }
);

function render() {

  renderSummary();

  renderClassLeaderboard();

  renderTable();

  renderAssignmentManager();

  renderLearningNoticeSettings();

  $('#classTitle').textContent =
    selectedClass?.name ||
    'Class';


  $('#classCode').textContent =
    selectedClass?.class_code ||
    'DEMO32';
}


// ==========================================
// ESCAPE
// ==========================================

function esc(
  value = ''
) {

  return String(
    value
  ).replace(
    /[&<>'"]/g,

    char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    })[char]
  );
}


// ==========================================
// SEARCH
// ==========================================

async function saveManualMetric(
  studentId,
  assignmentId,
  metric,
  value
) {

  const {
    error
  } =
    await getClient(
      'teacher'
    )
      .rpc(
        'set_manual_metric',
        {

          p_assignment_id:
            assignmentId,

          p_student_id:
            studentId,

          p_metric:
            metric,

          p_value:
            value

        }
      );


  if (error) {
    throw error;
  }


  let row =
    manualScores.find(
      item =>
        item.student_id ===
          studentId &&
        item.assignment_id ===
          assignmentId
    );


  if (!row) {

    row = {
      student_id:
        studentId,

      assignment_id:
        assignmentId,

      score:
        null,

      wpm:
        null,

      comprehension:
        null
    };


    manualScores.push(
      row
    );
  }


  const field =
    metric === 'accuracy'
      ? 'score'
      : metric;


  row[field] =
    value;
  row.updated_at = new Date().toISOString();
  if (metric === 'comprehension') row.score_version = 'wcpm-v1';


  if (
    row.score === null &&
    row.wpm === null &&
    row.comprehension === null
  ) {

    manualScores =
      manualScores.filter(
        item =>
          item !== row
      );
  }


  render();
}


function beginManualMetricEdit(
  button
) {

  const studentId =
    button.dataset.studentId;


  const assignmentId =
    button.dataset.assignmentId;


  const metric =
    button.dataset.metric;


  const current =
    button.dataset.currentValue ||
    '';


  const input =
    document.createElement(
      'input'
    );


  input.type =
    'number';

  input.min =
    '0';

  input.step =
    '1';


  if (
    metric === 'accuracy' ||
    metric === 'comprehension'
  ) {

    input.max =
      '100';
  }


  input.value =
    current;

  input.className =
    'grade-score-input';


  button.replaceWith(
    input
  );


  input.focus();

  input.select();


  let finished =
    false;


  const finish =
    async save => {

      if (finished) {
        return;
      }


      finished =
        true;


      if (!save) {

        renderTable();

        return;
      }


      const raw =
        input.value.trim();


      const value =
        raw === ''
          ? null
          : Math.round(
              Number(raw)
            );


      const invalidPercent =
        (
          metric === 'accuracy' ||
          metric === 'comprehension'
        ) &&
        value !== null &&
        (
          value < 0 ||
          value > 100
        );


      const invalidWpm =
        metric === 'wpm' &&
        value !== null &&
        value < 0;


      if (
        value !== null &&
        (
          !Number.isFinite(
            value
          ) ||
          invalidPercent ||
          invalidWpm
        )
      ) {

        finished =
          false;

        input.focus();

        input.select();

        return;
      }


      input.disabled =
        true;


      try {

        await saveManualMetric(
          studentId,
          assignmentId,
          metric,
          value
        );

      } catch (
        error
      ) {

        console.error(
          error
        );


        await showInfoModal({

          badge:
            'Error',

          badgeType:
            'danger',

          title:
            'スコアを保存できませんでした',

          message:
            error.message ||
            String(error)

        });


        renderTable();
      }
    };


  input.addEventListener(
    'keydown',
    event => {

      if (
        event.key ===
        'Enter'
      ) {

        event.preventDefault();

        finish(true);
      }


      if (
        event.key ===
        'Escape'
      ) {

        event.preventDefault();

        finish(false);
      }
    }
  );


  input.addEventListener(
    'blur',
    () => {

      finish(true);
    }
  );
}


$('#gradeBody')
  ?.addEventListener(
    'click',
    event => {

      const button =
        event.target.closest(
          '[data-metric-edit]'
        );


      if (!button) {
        return;
      }


      beginManualMetricEdit(
        button
      );
    }
  );


// ==========================================
// SEARCH
// ==========================================
$('#studentSearch').oninput =
  renderTable;


// ==========================================
// COPY CODE
// ==========================================

$('#copyCode').onclick =
  async () => {

    await navigator
      .clipboard
      .writeText(
        $('#classCode')
          .textContent
      );


    $('#copyCode').textContent =
      'Copied!';


    setTimeout(
      () => {

        $('#copyCode').textContent =
          'Copy';

      },
      1200
    );
  };


// ==========================================
// CREATE FIRST CLASS
// ==========================================

async function createFirstClass() {

  const school =
    $('#schoolName')
      .value
      .trim();


  const name =
    $('#newClassName')
      .value
      .trim();


  const msg =
    $('#onboardMsg');


  msg.textContent =
    '';


  if (!school) {

    msg.textContent =
      'Schoolを入力してください。';

    return;
  }


  if (!name) {

    msg.textContent =
      'Classを入力してください。';

    return;
  }


  const sb =
    getClient(
  'teacher'
);


try {

    /*
     * 初回Teacherはschool_idを持っていない可能性があるため、
     * 先にSchoolを作成してプロフィールへ設定する。
     */

    const {
      data: schoolRow,
      error: schoolError
    } =
      await sb
        .from(
          'schools'
        )
        .insert({
          name: school
        })
        .select()
        .single();


    if (schoolError) {

      throw schoolError;
    }


    const {
      error: profileError
    } =
      await sb
        .from(
          'profiles'
        )
        .update({
          school_id:
            schoolRow.id
        })
        .eq(
          'id',
          ctx.user.id
        );


    if (profileError) {

      throw profileError;
    }


    const {
      data: classId,
      error: classError
    } =
      await sb
        .rpc(
          'create_teacher_class',
          {

            p_name:
              name,

            p_academic_year:
              new Date()
                .getFullYear()

          }
        );


    if (classError) {

      throw classError;
    }


    if (classId) {

      localStorage.setItem(
        'copeak_teacher_class_id',
        classId
      );
    }


    location.reload();


  } catch (error) {

    console.error(
      '[Create First Class]',
      error
    );


    await showInfoModal({

      badge:
        'Error',

      badgeType:
        'danger',

      title:
        'クラスを作成できませんでした',

      message:
        error.message ||
        String(error)

    });
  }
}
// ==========================================
// YOUTUBE CLIP
// URL / TIME PARSER
// ==========================================

function extractYoutubeVideoId(
  value
) {

  const input =
    String(
      value || ''
    ).trim();


  if (!input) {
    return null;
  }


  // ========================================
  // Video IDそのものが入力された場合
  // 11文字
  // ========================================

  if (
    /^[A-Za-z0-9_-]{11}$/.test(
      input
    )
  ) {

    return input;
  }


  try {

    const url =
      new URL(
        input
      );


    const host =
      url.hostname
        .toLowerCase()
        .replace(
          /^www\./,
          ''
        );


    // ======================================
    // youtu.be/VIDEO_ID
    // ======================================

    if (
      host ===
      'youtu.be'
    ) {

      const id =
        url.pathname
          .split('/')
          .filter(Boolean)[0];


      return (
        /^[A-Za-z0-9_-]{11}$/.test(
          id || ''
        )
          ? id
          : null
      );
    }


    // ======================================
    // youtube.com
    // ======================================

    if (
      host ===
        'youtube.com' ||
      host.endsWith(
        '.youtube.com'
      )
    ) {

      // ------------------------------------
      // watch?v=VIDEO_ID
      // ------------------------------------

      const watchId =
        url.searchParams.get(
          'v'
        );


      if (
        /^[A-Za-z0-9_-]{11}$/.test(
          watchId || ''
        )
      ) {

        return watchId;
      }


      // ------------------------------------
      // /shorts/VIDEO_ID
      // /embed/VIDEO_ID
      // /live/VIDEO_ID
      // ------------------------------------

      const parts =
        url.pathname
          .split('/')
          .filter(Boolean);


      const supportedPaths =
        new Set([
          'shorts',
          'embed',
          'live'
        ]);


      if (
        parts.length >=
          2 &&
        supportedPaths.has(
          parts[0]
        ) &&
        /^[A-Za-z0-9_-]{11}$/.test(
          parts[1]
        )
      ) {

        return parts[1];
      }
    }


  } catch {

    return null;
  }


  return null;
}


// ==========================================
// YOUTUBE TIME
//
// 45      → 45
// 0:45    → 45
// 1:20    → 80
// 1:02:30 → 3750
// ==========================================

function parseYoutubeTimeToSeconds(
  value
) {

  const text =
    String(
      value ?? ''
    ).trim();


  if (!text) {

    return null;
  }


  // ========================================
  // 秒だけ
  // ========================================

  if (
    /^\d+$/.test(
      text
    )
  ) {

    return Number(
      text
    );
  }


  // ========================================
  // mm:ss
  // hh:mm:ss
  // ========================================

  if (
    !/^\d+:\d{1,2}(?::\d{1,2})?$/.test(
      text
    )
  ) {

    return null;
  }


  const parts =
    text
      .split(':')
      .map(Number);


  if (
    parts.some(
      part =>
        !Number.isFinite(
          part
        )
    )
  ) {

    return null;
  }


  // ========================================
  // mm:ss
  // ========================================

  if (
    parts.length ===
    2
  ) {

    const [
      minutes,
      seconds
    ] =
      parts;


    if (
      seconds >=
      60
    ) {

      return null;
    }


    return (
      minutes *
        60 +
      seconds
    );
  }


  // ========================================
  // hh:mm:ss
  // ========================================

  if (
    parts.length ===
    3
  ) {

    const [
      hours,
      minutes,
      seconds
    ] =
      parts;


    if (
      minutes >=
        60 ||
      seconds >=
        60
    ) {

      return null;
    }


    return (
      hours *
        3600 +
      minutes *
        60 +
      seconds
    );
  }


  return null;
}


function updateAssignmentYoutubePreview() {

  const input =
    $('#assignmentYoutubeUrl');

  const preview =
    $('#assignmentYoutubePreview');

  const frame =
    $('#assignmentYoutubePreviewFrame');


  if (
    !input ||
    !preview ||
    !frame
  ) {
    return;
  }


  const url =
    input.value
      .trim();


  if (!url) {

    preview.classList.add(
      'hidden'
    );

    frame.src =
      'about:blank';

    delete frame.dataset.videoId;

    return;
  }


  const videoId =
    extractYoutubeVideoId(
      url
    );


  if (!videoId) {

    preview.classList.add(
      'hidden'
    );

    frame.src =
      'about:blank';

    delete frame.dataset.videoId;

    return;
  }


  if (
    frame.dataset.videoId !==
    videoId
  ) {

    frame.src =
      `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&playsinline=1`;

    frame.dataset.videoId =
      videoId;
  }


  preview.classList.remove(
    'hidden'
  );
}

function previewAssignmentYoutubeClip() {

  const url =
    $('#assignmentYoutubeUrl')
      ?.value
      ?.trim() ||
    '';

  const startValue =
    $('#assignmentYoutubeStart')
      ?.value
      ?.trim() ||
    '';

  const endValue =
    $('#assignmentYoutubeEnd')
      ?.value
      ?.trim() ||
    '';

  const frame =
    $('#assignmentYoutubePreviewFrame');

  const preview =
    $('#assignmentYoutubePreview');

  const status =
    $('#assignmentYoutubeStatus');


  if (
    !frame ||
    !preview
  ) {
    return;
  }


  const videoId =
    extractYoutubeVideoId(url);

  if (!videoId) {

    if (status) {
      status.textContent =
        '有効なYouTube URLを入力してください。';
    }

    return;
  }


  const startSeconds =
    parseYoutubeTimeToSeconds(
      startValue
    );

  const endSeconds =
    parseYoutubeTimeToSeconds(
      endValue
    );


  if (
    startSeconds === null ||
    endSeconds === null
  ) {

    if (status) {
      status.textContent =
        'Start と End を入力してください。例：1:25 / 2:10';
    }

    return;
  }


  if (endSeconds <= startSeconds) {

    if (status) {
      status.textContent =
        'End Time は Start Time より後にしてください。';
    }

    return;
  }


  const loop =
    $('#assignmentYoutubeLoop')
      ?.checked ??
    true;


  const params =
    new URLSearchParams({
      rel: '0',
      playsinline: '1',
      autoplay: '1',
      start: String(startSeconds),
      end: String(endSeconds)
    });


  if (loop) {

    params.set(
      'loop',
      '1'
    );

    params.set(
      'playlist',
      videoId
    );
  }


  frame.src =
    `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;

  frame.dataset.videoId =
    videoId;

  preview.classList.remove(
    'hidden'
  );


  if (status) {
    status.textContent =
      `▶ ${startValue} 〜 ${endValue} をプレビュー再生中`;
  }
}


// ==========================================
// READ YOUTUBE CLIP FROM FORM
// ==========================================

function getYoutubeClipFromForm() {

  const url =
    $('#assignmentYoutubeUrl')
      ?.value
      ?.trim() ||
    '';


  const startValue =
    $('#assignmentYoutubeStart')
      ?.value
      ?.trim() ||
    '';


  const endValue =
    $('#assignmentYoutubeEnd')
      ?.value
      ?.trim() ||
    '';


  const loop =
    $('#assignmentYoutubeLoop')
      ?.checked ??
    true;


  // ========================================
  // YouTubeを使用しない教材
  // ========================================

  if (!url) {

    return {
      enabled:
        false,

      url:
        null,

      videoId:
        null,

      startSeconds:
        null,

      endSeconds:
        null,

      loop:
        false
    };
  }


  // ========================================
  // VIDEO ID
  // ========================================

  const videoId =
    extractYoutubeVideoId(
      url
    );


  if (!videoId) {

    throw new Error(
      '有効なYouTube URLを入力してください。'
    );
  }


  // ========================================
  // START
  // ========================================

  const startSeconds =
    startValue
      ? parseYoutubeTimeToSeconds(
          startValue
        )
      : 0;


  if (
    startValue &&
    startSeconds ===
      null
  ) {

    throw new Error(
      'YouTubeのStart Timeを確認してください。例：45 または 0:45'
    );
  }


  // ========================================
  // END
  // ========================================

  const endSeconds =
    endValue
      ? parseYoutubeTimeToSeconds(
          endValue
        )
      : null;


  if (
    endValue &&
    endSeconds ===
      null
  ) {

    throw new Error(
      'YouTubeのEnd Timeを確認してください。例：80 または 1:20'
    );
  }


  // ========================================
  // START / END RANGE
  // ========================================

  if (
    endSeconds !==
      null &&
    endSeconds <=
      startSeconds
  ) {

    throw new Error(
      'YouTubeのEnd TimeはStart Timeより後にしてください。'
    );
  }


  return {

    enabled:
      true,

    url,

    videoId,

    startSeconds,

    endSeconds,

    loop
  };
}
// ==========================================
// NEW ASSIGNMENT FORM
// ==========================================

function restoreAssignmentDialogueForm(
  dialogue = []
) {

  const container =
    $('#assignmentDialogueLines');

  if (!container) {
    return;
  }

  let lines =
    [
      ...container.querySelectorAll(
        '.assignment-dialogue-line'
      )
    ];

  lines
    .slice(2)
    .forEach(
      line =>
        line.remove()
    );

  lines =
    [
      ...container.querySelectorAll(
        '.assignment-dialogue-line'
      )
    ];

  lines.forEach(
    line => {

      const speaker =
        line.querySelector(
          '.assignment-dialogue-speaker'
        );

      const dialogueText =
        line.querySelector(
          '.assignment-dialogue-text'
        );

      if (speaker) {
        speaker.value = '';
      }

      if (dialogueText) {
        dialogueText.value = '';
      }

    }
  );

  const savedDialogue =
    Array.isArray(dialogue)
      ? dialogue
      : [];

  savedDialogue.forEach(
    (item, index) => {

      if (index >= 2) {
        $('#addAssignmentDialogueLine')
          ?.click();
      }

      const currentLines =
        [
          ...container.querySelectorAll(
            '.assignment-dialogue-line'
          )
        ];

      const line =
        currentLines[index];

      if (!line) {
        return;
      }

      const speaker =
        line.querySelector(
          '.assignment-dialogue-speaker'
        );

      const dialogueText =
        line.querySelector(
          '.assignment-dialogue-text'
        );

      if (speaker) {
        speaker.value =
          item?.speaker || '';
      }

      if (dialogueText) {
        dialogueText.value =
          item?.text || '';
      }

    }
  );
}

function resetAssignmentOcr() {

  if (
    assignmentOcrPreviewUrl
  ) {

    URL.revokeObjectURL(
      assignmentOcrPreviewUrl
    );

    assignmentOcrPreviewUrl =
      null;
  }


  assignmentOcrQueueUrls
    .forEach(
      url => {
        URL.revokeObjectURL(
          url
        );
      }
    );


  assignmentOcrQueueUrls =
    [];

  assignmentOcrFiles =
    [];


  const input =
    $('#assignmentOcrImageInput');

  if (input) {
    input.value =
      '';
  }


  const queue =
    $('#assignmentOcrQueue');

  if (queue) {
    queue.innerHTML =
      '';
  }


  const preview =
    $('#assignmentOcrPreview');

  if (preview) {

    preview.removeAttribute(
      'src'
    );

    preview.classList.add(
      'hidden'
    );
  }


  const result =
    $('#assignmentOcrResult');

  if (result) {
    result.value =
      '';
  }


  const resultWrap =
    $('#assignmentOcrResultWrap');

  if (resultWrap) {
    resultWrap.classList.add(
      'hidden'
    );
  }


  const panel =
    $('#assignmentOcrPanel');

  if (panel) {
    panel.classList.add(
      'hidden'
    );
  }


  const status =
    $('#assignmentOcrStatus');

  if (status) {

    status.style.color =
      '';

    status.textContent =
      '印刷された英語教科書のページを撮影または選択してください。';
  }


  const summary =
    $('#assignmentOcrOrderSummary');

  if (summary) {
    summary.textContent =
      '画像を選択してください。';
  }


  const runButton =
    $('#assignmentOcrRun');

  if (runButton) {

    runButton.disabled =
      true;

    runButton.textContent =
      '🔍 この順番で読み取る';
  }
}

function updateAssignmentPassCriteriaState() {

  const enabled =
    $('#assignmentPassEnabled')
      ?.checked ===
    true;


  [
    '#assignmentPassAccuracy',
    '#assignmentPassWpm'
  ]
    .forEach(
      selector => {

        const input =
          $(selector);


        if (input) {
          input.disabled =
            !enabled;
        }
      }
    );


  $('#assignmentPassCriteriaFields')
    ?.classList
    .toggle(
      'is-disabled',
      !enabled
    );
}

// ==========================================
// CROSS-POSTING UI
// ==========================================

function renderAssignmentClassTargets(
  selectedIds = []
) {

  const root =
    $('#assignmentClassList');

  const summary =
    $('#assignmentClassSummary');


  if (
    !root ||
    !summary ||
    !selectedClass
  ) {
    return;
  }


  const selectedSet =
    new Set(
      [
        selectedClass.id,
        ...(selectedIds || [])
      ]
        .filter(Boolean)
    );


  const targeted =
    $('#assignmentAudienceTargeted')
      ?.checked === true;


  root.replaceChildren();
  const bulk = document.createElement('label');
  bulk.style.cssText='display:flex;align-items:center;gap:9px;padding:10px;border-radius:9px;background:#eff6ff;font-weight:700';
  const all=document.createElement('input');all.type='checkbox';all.id='assignmentAllClasses';all.disabled=targeted||classes.length<=1;
  bulk.append(all,document.createTextNode('全クラスを一括選択 / 解除'));root.append(bulk);
  all.addEventListener('change',()=>{root.querySelectorAll('.assignment-class-target:not(:disabled)').forEach(input=>{input.checked=all.checked;});updateAssignmentClassSummary();});


  classes.forEach(
    classItem => {

      const primary =
        classItem.id ===
        selectedClass.id;


      const checked =
        primary ||
        (
          !targeted &&
          selectedSet.has(
            classItem.id
          )
        );


      const disabled =
        primary ||
        targeted;


      const label =
        document.createElement(
          'label'
        );


      label.style.cssText =
        [
          'display:flex',
          'align-items:center',
          'gap:9px',
          'padding:9px 10px',
          'border:1px solid #e5e7eb',
          'border-radius:9px',
          `background:${primary ? '#f0fdf4' : '#ffffff'}`,
          `cursor:${disabled ? 'default' : 'pointer'}`
        ].join(';');


      const input =
        document.createElement(
          'input'
        );


      input.type =
        'checkbox';


      input.className =
        'assignment-class-target';


      input.value =
        classItem.id;


      input.checked =
        checked;


      input.disabled =
        disabled;


      const textWrap =
        document.createElement(
          'span'
        );


      textWrap.style.cssText =
        [
          'display:flex',
          'flex-direction:column',
          'gap:2px',
          'min-width:0'
        ].join(';');


      const name =
        document.createElement(
          'strong'
        );


      name.style.cssText =
        [
          'font-size:13px',
          'line-height:1.3'
        ].join(';');


      name.textContent =
        classItem.name ||
        'Class';


      textWrap.appendChild(
        name
      );
      if (classItem.teacher_id && classItem.teacher_id !== ctx?.user?.id) {
        const sharedLabel = document.createElement('small');
        sharedLabel.textContent = '共同担当クラス';
        sharedLabel.style.color = '#475569';
        textWrap.appendChild(sharedLabel);
      }


      if (primary) {

        const primaryLabel =
          document.createElement(
            'small'
          );


        primaryLabel.style.cssText =
          [
            'color:#15803d',
            'font-weight:700'
          ].join(';');


        primaryLabel.textContent =
          'Primary Class';


        textWrap.appendChild(
          primaryLabel
        );
      }


      label.append(
        input,
        textWrap
      );


      root.appendChild(
        label
      );
    }
  );


  updateAssignmentClassSummary();
}


function getSelectedAssignmentClassIds() {

  if (!selectedClass) {
    return [];
  }


  const ids =
    new Set([
      selectedClass.id
    ]);


  document
    .querySelectorAll(
      '.assignment-class-target:checked'
    )
    .forEach(
      input => {

        if (
          input.value
        ) {

          ids.add(
            input.value
          );
        }
      }
    );


  return [
    ...ids
  ];
}


function updateAssignmentClassSummary() {

  const summary =
    $('#assignmentClassSummary');


  if (
    !summary ||
    !selectedClass
  ) {
    return;
  }


  const targeted =
    $('#assignmentAudienceTargeted')
      ?.checked === true;


  const all=$('#assignmentAllClasses');
  if(all){const choices=[...document.querySelectorAll('.assignment-class-target:not(:disabled)')];const checked=choices.filter(x=>x.checked).length;all.checked=choices.length>0&&checked===choices.length;all.indeterminate=checked>0&&checked<choices.length;}

  if (targeted) {

    summary.textContent =
      '個別配布ではPrimary Classのみ使用します。';

    return;
  }


  const ids =
    getSelectedAssignmentClassIds();


  const names =
    classes
      .filter(
        classItem =>
          ids.includes(
            classItem.id
          )
      )
      .map(
        classItem =>
          classItem.name
      );


  summary.textContent =
    `${ids.length}クラス選択` +
    (
      names.length
        ? ` · ${names.join(' + ')}`
        : ''
    );
}


// ==========================================
// PRACTICE MODE UI
// ==========================================

function updateAssignmentPracticeModeState() {

  const mode =
    $('#assignmentPracticeMode')
      ?.value ||
    'free';


  const lock =
    $('#assignmentModeLocked');


  if (lock) {

    lock.disabled =
      mode ===
      'free';


    if (
      mode ===
      'free'
    ) {

      lock.checked =
        false;
    }
  }


  $('#assignmentPacedSettings')
    ?.classList
    .toggle(
      'hidden',
      mode !==
      'paced'
    );


  $('#assignmentVanishSettings')
    ?.classList
    .toggle(
      'hidden',
      mode !==
      'vanish'
    );


  $('#assignmentShadowingNotice')
    ?.classList
    .toggle(
      'hidden',
      mode !==
      'shadowing'
    );
}


// COPEAK_DELIVERY_SAFETY_V1
function previewAssignmentDelivery() {
  const dialogueMode = $('#assignmentLessonType')?.value === 'dialogue';
  const dialogue = dialogueMode ? getAssignmentDialogueFromForm() : [];

  const english = dialogueMode
    ? dialogue.map(line => line.text || '').filter(Boolean).join('\n')
    : ($('#assignmentText')?.value || '').trim();

  const japanese = ($('#assignmentTranslation')?.value || '').trim();
  const title = ($('#assignmentTitle')?.value || '').trim()
    || 'Reading Assignment';

  const previous = editingAssignmentId
    ? assignments.find(item => item.id === editingAssignmentId)
    : null;

  const url = new URL(
    previous?.copeak_url ||
    window.COPEAK_CONFIG?.copeakBaseUrl ||
    'https://copeak.pic-speak-story.com/'
  );

  const p = url.searchParams;

  p.set('classroom_assignment',
    editingAssignmentId || '00000000-0000-0000-0000-000000000000');
  p.set('source', 'copeak-classroom');
  p.set('classroom_origin', location.origin);

  const mode = $('#assignmentPracticeMode')?.value || 'free';
  p.set('practice_mode', mode);
  p.set('mode_locked', $('#assignmentModeLocked')?.checked ? '1' : '0');

  if (mode === 'paced') {
    p.set('paced_target_wpm',
      $('#assignmentPacedTargetWpm')?.value || '120');
  }

  if (mode === 'vanish') {
    p.set('vanish_level',
      $('#assignmentVanishLevel')?.value || '3');
  }

  p.set('title', title);
  p.set('eng', english);
  p.delete('focus');
  const previewFocus = dialogueMode ? [] : window.CopeakFocus.get('assignmentText', english);
  if (previewFocus.length) p.set('focus', JSON.stringify(previewFocus));
  const previewExclusions = globalThis.CopeakScoreExclusions.safeList($('#assignmentScoreExclusions')?.value || '');
  if (previewExclusions.length) p.set('score_exclusions', JSON.stringify(previewExclusions));
  p.set('jpn', japanese);
  p.set('lang', $('#assignmentLang')?.value || 'en-US');

  if (dialogueMode && dialogue.length) {
    p.set('type', 'dialogue');
    p.set('dialogue', JSON.stringify(dialogue));
  }

  const hasAudio = Boolean(
    $('#assignmentAudio')?.files?.length ||
    previous?.audio_object_key ||
    previous?.audio_url
  );

  const hasImage = Boolean(
    $('#assignmentImage')?.files?.length ||
    previous?.image_object_key
  );

  const reserve =
    150 + (hasAudio ? 1800 : 0) + (hasImage ? 1800 : 0);

  return {
    ...reviewDeliveryUrl(url, reserve),
    englishCount: english.length,
    japaneseCount: japanese.length
  };
}

function updateAssignmentDeliveryStatus() {
  const status = $('#assignmentDeliveryStatus');
  const stats = $('#assignmentDeliveryStats');

  if (!status || !stats) return;

  try {
    const d = previewAssignmentDelivery();
    status.dataset.health=d.tooLong?"stop":d.omitJapanese||d.warning?"warn":"ok";

    stats.textContent =
      '英語 ' + d.englishCount.toLocaleString('ja-JP') +
      '文字 ／ 日本語訳 ' +
      d.japaneseCount.toLocaleString('ja-JP') +
      '文字 ／ 配信データ約 ' +
      d.full.toLocaleString('ja-JP') + '文字';

    if (d.tooLong) {
      status.textContent =
        '⛔ 配信サイズの上限を超えています。日本語訳を送らなくても開けないおそれがあります。英文を複数の課題に分けてください。';
      status.style.color = '#b91c1c';
    } else if (d.omitJapanese) {
      status.textContent =
        '⚠ 配信データが重いため、生徒の音読画面には日本語訳を送らず、教材を開きやすくします。日本語訳は保存されます。';
      status.style.color = '#92400e';
    } else if (d.warning) {
      status.textContent =
        '⚠ 配信データがやや重めです。一部の端末では開きにくくなる場合があります。';
      status.style.color = '#92400e';
    } else {
      status.textContent =
        '✓ 配信サイズ OK　軽量です。';
      status.style.color = '#166534';
    }
  } catch (error) {
    status.dataset.health='stop';
    status.textContent =
      '配信状態を確認できませんでした。教材の入力内容をご確認ください。';
    status.style.color = '#b91c1c';
    console.warn('[Copeak Classroom] delivery preview failed', error);
  }
}

function ensureAssignmentDeliveryPanel() {
  if ($('#assignmentDeliverySafety')) return;

  const field = $('#assignmentTranslation')?.closest('.field');
  if (!field) return;

  field.insertAdjacentHTML('afterend',
    '<section id="assignmentDeliverySafety" ' +
    'style="border:1px solid #cbd5e1;border-radius:12px;padding:14px;margin-top:12px;background:#f8fafc">' +
    '<strong>🛡 教材の配信チェック</strong>' +
    '<p id="assignmentDeliveryStats" style="font-size:13px;color:#475569;margin:9px 0 6px"></p>' +
    '<p id="assignmentDeliveryStatus" role="status" aria-live="polite" style="font-size:14px;line-height:1.6;margin:0"></p>' +
    '<small style="display:block;margin-top:8px;color:#64748b">日本語訳は削除されません。音声・画像の容量そのものは配信リンクの長さに含まれません。</small>' +
    '</section>'
  );
}
let assignmentEditorRefreshVersion = 0;

async function refreshAssignmentClassTargets(version, primaryId) {
  if (ctx?.demo) return;
  const { data, error } = await getClient('teacher').from('classes').select('*').order('created_at');
  if (error) throw error;
  if (version !== assignmentEditorRefreshVersion || selectedClass?.id !== primaryId || $('#assignmentEditor')?.classList.contains('hidden')) return;
  const selectedIds = getSelectedAssignmentClassIds();
  classes = data || [];
  if (!classes.some(item => item.id === primaryId)) throw new Error('現在のクラスへのアクセス権限がありません。');
  renderAssignmentClassTargets(selectedIds);distribution?.draw();
}

function openAssignmentEditor(
  assignment = null
) {
  const refreshVersion = ++assignmentEditorRefreshVersion;
  const primaryId = selectedClass?.id;

  document.getElementById('nameReport')?.remove();
  resetAssignmentOcr();
  initializeThumbnailEditor();
  restoreThumbnailEditor(assignment, ctx?.demo ? null : getClient('teacher'));

  editingAssignmentId =
    assignment?.id ||
    null;
  const submissionButton = $('#assignmentEditorSubmissionStatus');
  if (submissionButton) {
    submissionButton.disabled = !assignment?.id;
    submissionButton.title = assignment?.id ? '保存済み課題の提出状況を見る' : '課題を保存してから提出状況を確認できます';
  }


  const release =
    assignment

      ? new Date(
          assignment.release_at
        )

      : new Date();


  if(!assignment) release.setMinutes(Math.floor(release.getMinutes()/15)*15,0,0);
  const due =
    assignment

      ? new Date(
          assignment.due_at
        )

      : addDays(
          release,
          6
        );


 
  $('#assignmentCategory').value =
    assignment?.category ||
    'Reading';


  $('#assignmentTitle').value =
    assignment?.title ||
    '';


  const editorAudienceType =
    assignment?.audience_type ===
      'targeted'
      ? 'targeted'
      : 'class';


  $('#assignmentAudienceClass').checked =
    editorAudienceType ===
    'class';


  $('#assignmentAudienceTargeted').checked =
    editorAudienceType ===
    'targeted';


  $('#assignmentTargetPanel')
    .classList
    .toggle(
      'hidden',
      editorAudienceType !==
      'targeted'
    );


  renderAssignmentTargetStudents(
    editorAudienceType ===
      'targeted'
      ? assignment?.target_student_ids ||
        []
      : []
  );


  // ========================================
  // CROSS-POSTING INITIAL STATE
  // ========================================

  renderAssignmentClassTargets(

    assignment?.class_ids ||

    [
      assignment?.class_id ||
      selectedClass?.id
    ]

  );


  // ========================================
  // PRACTICE MODE INITIAL STATE
  // ========================================

  const editorPracticeMode =
    [
      'reading',
      'paced',
      'vanish',
      'shadowing'
    ]
      .includes(
        assignment?.practice_mode
      )

      ? assignment.practice_mode

      : 'free';


  $('#assignmentPracticeMode').value =
    editorPracticeMode;


  $('#assignmentModeLocked').checked =
    assignment?.mode_locked ===
    true;


  $('#assignmentPacedTargetWpm').value =
    assignment?.paced_target_wpm ??
    120;


  $('#assignmentVanishLevel').value =
    assignment?.vanish_level ??
    3;


  updateAssignmentPracticeModeState();

  const editorLessonType = assignment?.student_input_enabled ? 'student_input' :
    assignment?.lesson_type ===
      'dialogue'
      ? 'dialogue'
      : 'text';

  $('#assignmentLessonType').value =
    editorLessonType;
  $('#assignmentStudentInputInstructions').value = assignment?.student_input_instructions || '';
  $('#assignmentLessonType').disabled = Boolean(assignment?.student_input_enabled);
  $('#assignmentLessonType').querySelector('option[value=student_input]').disabled = Boolean(assignment?.id && !assignment.student_input_enabled);

  window.CopeakSelfIntro?.restore(selectedClass?.id, null);

  restoreAssignmentDialogueForm(
    assignment?.lesson_dialogue ||
    []
  );

  const editorIsDialogue =
    editorLessonType ===
    'dialogue';

  $('#assignmentTextEditor')
    .classList
    .toggle(
      'hidden',
      editorIsDialogue || editorLessonType === 'student_input'
    );

  $('#assignmentDialogueEditor')
    .classList
    .toggle(
      'hidden',
      !editorIsDialogue
    );

  $('#assignmentText').value =
    assignment?.lesson_text ||
    '';
  window.CopeakFocus.restore('assignmentText', editorIsDialogue ? [] : window.CopeakFocus.fromUrl(assignment?.copeak_url || '', ($('#assignmentText')?.value || '').trim()));
  $('#assignmentScoreExclusions').value =
    Array.isArray(assignment?.score_exclusions)
      ? assignment.score_exclusions.join('\n')
      : '';


  $('#assignmentTranslation').value =
    assignment?.lesson_translation ||
    '';

  const audioInput =
    $('#assignmentAudio');

  if (audioInput) {
    audioInput.value = '';
  }

  const audioStatus =
    $('#assignmentAudioStatus');

  const removeAudioButton =
    $('#removeAssignmentAudio');

  const hasRegisteredAudio =
    Boolean(
      assignment?.audio_object_key ||
      assignment?.audio_url ||
      assignment?.audio_file_name
    );

  if (audioStatus) {
    const modelAudioState = getAssignmentAudioState(assignment);
    const expired = modelAudioState.status === 'expired';
    audioStatus.style.color = expired ? '#b45309' : hasRegisteredAudio ? '#15803d' : '';
    audioStatus.textContent = expired
      ? `⚠ 利用期限切れ: ${assignment?.audio_file_name || 'Audio File'} — MP3/WAVを再アップロードしてください。`
      : modelAudioState.status === 'expiring'
        ? `⚠ 利用期限が近づいています: ${assignment?.audio_file_name || 'Audio File'}`
        : hasRegisteredAudio
          ? `✓ 登録済み: ${assignment?.audio_file_name || 'Audio File'}`
          : 'MP3 / WAV · Max 5 MB · Cloud copy expires after 14 days';
  }

  if (removeAudioButton) {

    removeAudioButton.classList.toggle(
      'hidden',
      !hasRegisteredAudio
    );
  }

  const imageInput =
    $('#assignmentImage');


  if (imageInput) {
    imageInput.value =
      '';
  }


  resetAssignmentImagePreview();


  const imageStatus =
    $('#assignmentImageStatus');


  const removeImageButton =
    $('#removeAssignmentImage');


  const hasRegisteredImage =
    Boolean(
      assignment?.image_object_key ||
      assignment?.image_file_name
    );


  if (imageStatus) {

    imageStatus.style.color =
      hasRegisteredImage
        ? '#15803d'
        : '';


    imageStatus.textContent =
      hasRegisteredImage

        ? `✓ 登録済み: ${
            assignment?.image_file_name ||
            'Support Image'
          }`

        : 'PNG / JPG / WebP · Max 5 MB · 縦長・正方形・横長すべて対応';
  }


  if (removeImageButton) {

    removeImageButton
      .classList
      .toggle(
        'hidden',
        !hasRegisteredImage
      );
  }


  $('#assignmentYoutubeUrl').value =
  assignment?.youtube_url ||
  '';


$('#assignmentYoutubeStart').value =
  assignment?.youtube_start_seconds !==
    null &&
  assignment?.youtube_start_seconds !==
    undefined

    ? String(
        assignment.youtube_start_seconds
      )

    : '';


$('#assignmentYoutubeEnd').value =
  assignment?.youtube_end_seconds !==
    null &&
  assignment?.youtube_end_seconds !==
    undefined

    ? String(
        assignment.youtube_end_seconds
      )

    : '';


$('#assignmentYoutubeLoop').checked =
  assignment
    ? assignment.youtube_loop !== false
    : true;

  $('#assignmentLang').value =
    assignment?.lesson_lang ||
    'en-US';


  $('#assignmentRelease').value =
  localDateTimeValue(
    release
  );


$('#assignmentDue').value =
  localDateTimeValue(
    due
  );


    $('#assignmentPassAccuracy').value =
    assignment?.pass_accuracy ??
    '';


  $('#assignmentPassWpm').value =
    assignment?.pass_wpm ??
    '';

const passEnabledForEditor =
    assignment

      ? (
          assignment.pass_enabled === true ||
          (
            assignment.pass_enabled === undefined &&
            (
              assignment.pass_accuracy != null ||
              assignment.pass_wpm != null
            )
          )
        )

      : false;


  $('#assignmentPassEnabled').checked =
    passEnabledForEditor;


  updateAssignmentPassCriteriaState();

$('#assignmentPublished').checked =
    assignment
      ? assignment.is_published !== false
      : true;


  $('#assignmentMsg').textContent =
    '';


  $('#publishAssignment').textContent =
    editingAssignmentId
      ? 'Save Changes'
      : 'Publish Assignment';

  $('#assignmentStudentInputEditor').classList.toggle('hidden', editorLessonType !== 'student_input');
  $('#assignmentOcrImport').classList.toggle('hidden', editorLessonType === 'student_input');
  window.CopeakSelfIntro?.syncLessonType();

  $('#assignmentEditor')
    .classList
    .remove(
      'hidden'
    );
  ensureAssignmentDeliveryPanel();
  updateAssignmentDeliveryStatus();


  $('#assignmentHint')
    .classList
    .add(
      'hidden'
    );


  const audienceHost=$('#studioAudience');
  distribution=editingAssignmentId||ctx?.demo?null:mountAudience({
    host:audienceHost,primary:selectedClass.id,classes:()=>classes,roster:assignmentRoster
  });
  window.CopeakAssignmentStudio?.open({distribution,isEditing: Boolean(editingAssignmentId), assignments, draftKey: ctx?.user?.id && selectedClass?.id ? `copeak-studio:${ctx.user.id}:${selectedClass.id}` : null, duplicate: a => duplicateAssignment(a, {studio: true})});
  setTimeout(() => $('#assignmentTitle')?.focus(), 150);
  if (!ctx?.demo) {
    refreshAssignmentClassTargets(refreshVersion, primaryId).catch(error => {
      if (refreshVersion !== assignmentEditorRefreshVersion || selectedClass?.id !== primaryId) return;
      console.warn('[Copeak Classroom] class targets refresh failed:', error);
      const summary = $('#assignmentClassSummary');
      if (summary) summary.textContent = '最新のクラス一覧を取得できませんでした。画面を再読み込みしてください。';
    });
  }
}

// ==========================================
// CLOSE EDITOR
// ==========================================

function closeAssignmentEditor() {

  ++assignmentEditorRefreshVersion;
  resetAssignmentOcr();

  editingAssignmentId =
    null;


  $('#assignmentEditor')
    .classList
    .add(
      'hidden'
    );


  $('#assignmentHint')
    .classList
    .remove(
      'hidden'
    );


  $('#publishAssignment').textContent =
    'Publish Assignment';


  $('#assignmentMsg').textContent =
    '';
}

// ==========================================
// RELEASE DATE → DUE +6
// ==========================================

function updateDueDate() {

  const releaseValue =
    $('#assignmentRelease')
      .value;


  if (!releaseValue) {
    return;
  }


  const release =
    parseLocalDateTime(
      releaseValue
    );


  if (!release) {
    return;
  }


  const due =
    addDays(
      release,
      6
    );


  $('#assignmentDue').value =
    localDateTimeValue(
      due
    );
}

// ==========================================
// ASSIGNMENT AUDIO
// MP3 / WAV → R2
// ==========================================

const MAX_ASSIGNMENT_AUDIO_SIZE =
  5 * 1024 * 1024;


function getSelectedAssignmentAudio() {

  return (
    $('#assignmentAudio')
      ?.files?.[0] ||
    null
  );
}


function getAssignmentAudioContentType(
  file
) {

  const fileName =
    String(
      file?.name || ''
    )
      .trim()
      .toLowerCase();


  return fileName.endsWith('.wav')
    ? 'audio/wav'
    : 'audio/mpeg';
}


function validateAssignmentAudio(
  file
) {

  if (!file) {
    return;
  }


  const fileName =
    String(
      file.name || ''
    )
      .trim()
      .toLowerCase();


  const supported =
    fileName.endsWith('.mp3') ||
    fileName.endsWith('.wav');


  if (!supported) {

    throw new Error(
      'MP3またはWAVファイルを選択してください。'
    );
  }


  if (
    file.size >
    MAX_ASSIGNMENT_AUDIO_SIZE
  ) {

    throw new Error(
      '音声ファイルは5 MB以下にしてください。'
    );
  }
}

async function uploadAssignmentAudio(
  file
) {

  validateAssignmentAudio(
    file
  );


    const contentType =
    getAssignmentAudioContentType(
      file
    );

const sb =
    getClient(
      'teacher'
    );


  const {
    data: {
      session
    },
    error:
      sessionError
  } =
    await sb
      .auth
      .getSession();


  if (
    sessionError ||
    !session?.access_token
  ) {

    throw new Error(
      'Teacherのログイン情報を確認できません。'
    );
  }


  const signResponse =
    await fetch(
      '/api/r2-upload-url',
      {
        method:
          'POST',

        headers: {

          'Content-Type':
            'application/json',

          'X-Supabase-Access-Token':
            session.access_token

        },

        body:
          JSON.stringify({

            fileName:
              file.name,

            contentType:
              contentType,

            fileSize:
              file.size

          })
      }
    );


  let signed = {};

  try {

    signed =
      await signResponse.json();

  } catch {

    signed = {};

  }


  if (
    !signResponse.ok ||
    !signed.uploadUrl ||
    !signed.objectKey
  ) {

    throw new Error(
      signed.error ||
      '音声ファイルのアップロード準備に失敗しました。'
    );
  }


  const uploadResponse =
    await fetch(
      signed.uploadUrl,
      {
        method:
          'PUT',

        headers: {
          'Content-Type':
            contentType
        },

        body:
          file
      }
    );


  if (
    !uploadResponse.ok
  ) {

    throw new Error(
      `Audio upload failed (${uploadResponse.status}).`
    );
  }


  return {

    objectKey:
      signed.objectKey,

    audioExpiresAt:
      signed.audioExpiresAt,

    contentType:
      signed.contentType || contentType,

    fileName:
      file.name,

    fileSize:
      file.size

  };
}

// ==========================================
// ASSIGNMENT SUPPORT IMAGE
// PNG / JPG / WEBP → R2
// ==========================================

const MAX_ASSIGNMENT_IMAGE_SIZE =
  5 * 1024 * 1024;


let assignmentImagePreviewUrl =
  null;


function getSelectedAssignmentImage() {

  return (
    $('#assignmentImage')
      ?.files?.[0] ||
    null
  );
}


function getAssignmentImageContentType(
  file
) {

  const name =
    String(
      file?.name || ''
    )
      .trim()
      .toLowerCase();


  if (
    name.endsWith(
      '.png'
    )
  ) {
    return 'image/png';
  }


  if (
    name.endsWith(
      '.webp'
    )
  ) {
    return 'image/webp';
  }


  return 'image/jpeg';
}


function validateAssignmentImage(
  file
) {

  if (!file) {
    return;
  }


  const name =
    String(
      file.name || ''
    )
      .trim()
      .toLowerCase();


  const supported =
    name.endsWith('.png') ||
    name.endsWith('.jpg') ||
    name.endsWith('.jpeg') ||
    name.endsWith('.webp');


  if (!supported) {

    throw new Error(
      'PNG・JPG・WebP画像を選択してください。'
    );
  }


  if (
    file.size >
    MAX_ASSIGNMENT_IMAGE_SIZE
  ) {

    throw new Error(
      '画像ファイルは5 MB以下にしてください。'
    );
  }
}


function resetAssignmentImagePreview() {

  if (
    assignmentImagePreviewUrl
  ) {

    URL.revokeObjectURL(
      assignmentImagePreviewUrl
    );

    assignmentImagePreviewUrl =
      null;
  }


  const preview =
    $('#assignmentImagePreview');

  const wrap =
    $('#assignmentImagePreviewWrap');


  if (preview) {
    preview.removeAttribute(
      'src'
    );
  }


  wrap
    ?.classList
    .add(
      'hidden'
    );
}


function updateAssignmentImagePreview(
  file
) {

  resetAssignmentImagePreview();


  if (!file) {
    return;
  }


  assignmentImagePreviewUrl =
    URL.createObjectURL(
      file
    );


  const preview =
    $('#assignmentImagePreview');

  const wrap =
    $('#assignmentImagePreviewWrap');


  if (preview) {

    preview.src =
      assignmentImagePreviewUrl;
  }


  wrap
    ?.classList
    .remove(
      'hidden'
    );
}


async function uploadAssignmentImage(
  file
) {

  validateAssignmentImage(
    file
  );


  const contentType =
    getAssignmentImageContentType(
      file
    );


  const sb =
    getClient(
      'teacher'
    );


  const {
    data: {
      session
    },
    error:
      sessionError
  } =
    await sb
      .auth
      .getSession();


  if (
    sessionError ||
    !session?.access_token
  ) {

    throw new Error(
      'Teacherのログイン情報を確認できません。'
    );
  }


  const signResponse =
    await fetch(
      '/api/r2-upload-url',
      {
        method:
          'POST',

        headers: {

          'Content-Type':
            'application/json',

          'X-Supabase-Access-Token':
            session.access_token

        },

        body:
          JSON.stringify({

            fileName:
              file.name,

            contentType,

            fileSize:
              file.size

          })
      }
    );


  let signed = {};


  try {

    signed =
      await signResponse.json();

  } catch {

    signed = {};
  }


  if (
    !signResponse.ok ||
    !signed.uploadUrl ||
    !signed.objectKey ||
    signed.mediaKind !==
      'image'
  ) {

    throw new Error(
      signed.error ||
      '画像のアップロード準備に失敗しました。'
    );
  }


  const uploadResponse =
    await fetch(
      signed.uploadUrl,
      {
        method:
          'PUT',

        headers: {
          'Content-Type':
            contentType
        },

        body:
          file
      }
    );


  if (
    !uploadResponse.ok
  ) {

    throw new Error(
      `Image upload failed (${uploadResponse.status}).`
    );
  }


  return {

    objectKey:
      signed.objectKey,

    contentType:
      signed.contentType ||
      contentType,

    fileName:
      file.name,

    fileSize:
      file.size

  };
}


async function removeAssignmentImage() {

  if (
    !editingAssignmentId
  ) {
    return;
  }


  const assignment =
    assignments.find(
      item =>
        item.id ===
        editingAssignmentId
    );


  if (!assignment) {
    return;
  }


  const ok =
    await showConfirmModal({

      badge:
        'Remove Image',

      badgeType:
        'danger',

      title:
        '補助画像を削除しますか？',

      message:
        'この課題から登録済みの補助画像を解除します。',

      confirmText:
        '画像を削除',

      cancelText:
        'Cancel',

      confirmVariant:
        'danger'

    });


  if (!ok) {
    return;
  }


  const {
    error
  } =
    await getClient(
      'teacher'
    )
      .from(
        'assignments'
      )
      .update({

        image_object_key:
          null,

        image_file_name:
          null,

        image_size_bytes:
          null,

        image_content_type:
          null

      })
      .eq(
        'id',
        editingAssignmentId
      );


  if (error) {
    throw error;
  }


  Object.assign(
    assignment,
    {

      image_object_key:
        null,

      image_file_name:
        null,

      image_size_bytes:
        null,

      image_content_type:
        null

    }
  );


  $('#removeAssignmentImage')
    ?.classList
    .add(
      'hidden'
    );


  const status =
    $('#assignmentImageStatus');


  if (status) {

    status.style.color =
      '';

    status.textContent =
      'PNG / JPG / WebP · Max 5 MB · 縦長・正方形・横長すべて対応';
  }


  resetAssignmentImagePreview();
}


// ==========================================
// CREATE ASSIGNMENT
// ==========================================

// ==========================================
// REMOVE ASSIGNMENT AUDIO
// ==========================================

async function removeAssignmentAudio() {

  if (!editingAssignmentId) {
    return;
  }

  const assignment =
    assignments.find(
      item =>
        item.id ===
        editingAssignmentId
    );

  if (!assignment) {
    return;
  }

  const ok =
    await showConfirmModal({

      badge:
        'Remove Audio',

      badgeType:
        'danger',

      title:
        '登録済みMP3を削除しますか？',

      message:
        `「${assignment.audio_file_name || 'Audio File'}」をこの課題から削除します。

生徒はこの音声を利用できなくなります。`,

      confirmText:
        'MP3を削除',

      cancelText:
        'Cancel',

      confirmVariant:
        'danger'

    });

  if (!ok) {
    return;
  }

  const button =
    $('#removeAssignmentAudio');

  if (button) {
    button.disabled = true;
  }

  try {

    const {
      data,
      error
    } =
      await getClient(
        'teacher'
      )
        .from(
          'assignments'
        )
        .update({

          audio_url: null,
          audio_object_key: null,
          audio_expires_at: null,
          audio_file_name: null,
          audio_size_bytes: null

        })
        .eq(
          'id',
          assignment.id
        )
        .select(
          'id'
        )
        .single();

    if (error) {
      throw error;
    }

    if (!data?.id) {
      throw new Error(
        'MP3を削除できませんでした。'
      );
    }

    assignment.audio_url = null;
    assignment.audio_object_key = null;
    assignment.audio_expires_at = null;
    assignment.audio_file_name = null;
    assignment.audio_size_bytes = null;

    const input =
      $('#assignmentAudio');

    if (input) {
      input.value = '';
    }

    const status =
      $('#assignmentAudioStatus');

    if (status) {

      status.style.color =
        '#15803d';

      status.textContent =
        '✓ 登録済みMP3を削除しました';
    }

    if (button) {
      button.classList.add(
        'hidden'
      );
    }

  } finally {

    if (button) {
      button.disabled = false;
    }
  }
}

async function saveAssignment() {
  if ($('#assignmentLessonType')?.value === 'self_intro') {
    $('#assignmentMsg').textContent = 'Self-Introductionの正式登録はまだ未公開です。画面内の「下書きを保存」を使用してください。';
    return;
  }

  if (!selectedClass) {
    return;
  }


  const existingAssignment =
  editingAssignmentId

    ? assignments.find(
        assignment =>
          assignment.id ===
          editingAssignmentId
      )

    : null;


const week =
  existingAssignment

    ? Number(
        existingAssignment.week_no
      )

    : nextWeekNumber();

  const category =
    $('#assignmentCategory').value;


  const title =
    $('#assignmentTitle')
      .value
      .trim();


  const studentInput = $('#assignmentLessonType').value === 'student_input';
  if (existingAssignment && Boolean(existingAssignment.student_input_enabled) !== studentInput) { $('#assignmentMsg').textContent = '保存済み課題の生徒入力型設定は変更できません。新しい課題を作成してください。'; return; }
  const lessonType =
    $('#assignmentLessonType').value ===
      'dialogue'
      ? 'dialogue'
      : 'text';


  const lessonDialogue =
    lessonType === 'dialogue'
      ? getAssignmentDialogueFromForm()
      : [];


  const lessonText = studentInput ? '' :
    lessonType === 'dialogue'

      ? lessonDialogue
          .map(
            item =>
              item.text
          )
          .filter(Boolean)
          .join('\n')

      : $('#assignmentText')
          .value
          .trim();

  let scoreExclusions;
  try {
    scoreExclusions = globalThis.CopeakScoreExclusions.validateList($('#assignmentScoreExclusions')?.value || '');
  } catch (error) {
    $('#assignmentMsg').textContent = error.message;
    return;
  }

  const translation =
    $('#assignmentTranslation')
      .value
      .trim();
const audioFile =
  getSelectedAssignmentAudio();

const imageFile =
  getSelectedAssignmentImage();

let youtubeClip =
  null;

  const language =
    $('#assignmentLang').value;


  const releaseValue =
    $('#assignmentRelease').value;


  const dueValue =
    $('#assignmentDue').value;


  const published =
    $('#assignmentPublished').checked;


  const msg =
    $('#assignmentMsg');


  // ========================================
  // PRACTICE POLICY SAVE VALUES
  // ========================================

  const requestedPracticeMode =
    $('#assignmentPracticeMode')
      ?.value ||
    'free';


  const practiceMode =
    [
      'free',
      'reading',
      'paced',
      'vanish',
      'shadowing'
    ]
      .includes(
        requestedPracticeMode
      )

      ? requestedPracticeMode

      : 'free';


  const modeLocked =
    practiceMode !== 'free' &&
    $('#assignmentModeLocked')
      ?.checked === true;


  const pacedTargetWpm =
    practiceMode === 'paced'

      ? Number(
          $('#assignmentPacedTargetWpm')
            ?.value
        )

      : null;


  const vanishLevel =
    practiceMode === 'vanish'

      ? Number(
          $('#assignmentVanishLevel')
            ?.value
        )

      : null;


  if (
    practiceMode === 'paced' &&
    (
      !Number.isInteger(
        pacedTargetWpm
      ) ||
      pacedTargetWpm < 40 ||
      pacedTargetWpm > 300
    )
  ) {

    msg.textContent =
      'PacedのTarget WPMは40〜300で設定してください。';

    return;
  }


  if (
    practiceMode === 'vanish' &&
    (
      !Number.isInteger(
        vanishLevel
      ) ||
      vanishLevel < 1 ||
      vanishLevel > 5
    )
  ) {

    msg.textContent =
      'Vanish Levelは1〜5で設定してください。';

    return;
  }


  const existingAudio =
    Boolean(
      existingAssignment?.audio_object_key ||
      existingAssignment?.audio_url
    );


  if (studentInput && practiceMode === 'shadowing') { $('#assignmentMsg').textContent = '生徒入力型課題では共通音声を使用するShadowing固定モードは指定できません。自由練習などを選択してください。'; return; }
  if (
    practiceMode === 'shadowing' &&
    !audioFile &&
    !existingAudio
  ) {

    msg.textContent =
      'Shadowing課題にはAudioファイルを登録してください。';

    return;
  }

  msg.style.color =
    '#b91c1c';
  const optionalNumber =
    selector => {

      const raw =
        $(selector)
          ?.value
          ?.trim() ||
        '';


      if (raw === '') {
        return null;
      }


      return Number(raw);
    };


  const passAccuracy =
    optionalNumber(
      '#assignmentPassAccuracy'
    );


  const passWpm =
    optionalNumber(
      '#assignmentPassWpm'
    );

const passEnabled =
    $('#assignmentPassEnabled')
      ?.checked ===
    true;


  if (
    passEnabled &&
    passAccuracy === null &&
    passWpm === null
  ) {

    msg.textContent =
      '合格基準を使用する場合は、AccuracyまたはWPMを設定してください。';

    return;
  }

  if (
    passAccuracy !== null &&
    (
      !Number.isFinite(passAccuracy) ||
      passAccuracy < 0 ||
      passAccuracy > 100
    )
  ) {

    msg.textContent =
      'Accuracyの合格基準は0〜100で入力してください。';

    return;
  }


  if (
    passWpm !== null &&
    (
      !Number.isFinite(passWpm) ||
      passWpm < 0
    )
  ) {

    msg.textContent =
      'WPMの合格基準は0以上で入力してください。';

    return;
  }

let groups;
  try{groups=distribution?.plan()}catch(e){msg.textContent=e.message;return}
  const audienceType =
    groups ? (groups[0].students.length?'targeted':'class') :
    $('#assignmentAudienceTargeted')
      ?.checked === true
      ? 'targeted'
      : 'class';


  const targetStudentIds = groups ? groups[0].students :
    audienceType === 'targeted'
      ? [
          ...document.querySelectorAll(
            '.assignment-target-student:checked'
          )
        ]
          .map(
            input =>
              input.value
          )
          .filter(Boolean)
      : [];


  if (
    audienceType === 'targeted' &&
    targetStudentIds.length === 0
  ) {

    msg.textContent =
      '配布する生徒を1人以上選択してください。';

    return;
  }

try {

  validateAssignmentAudio(
    audioFile
  );

} catch (
  error
) {

  msg.textContent =
    error.message ||
    'MP3 / WAVファイルを確認してください。';

  return;
}

try {

  validateAssignmentImage(
    imageFile
  );

} catch (
  error
) {

  msg.textContent =
    error.message ||
    '画像ファイルを確認してください。';

  return;
}


try {

  youtubeClip =
    getYoutubeClipFromForm();


  const youtubeStatus =
    $('#assignmentYoutubeStatus');


  if (
    youtubeStatus &&
    youtubeClip.enabled
  ) {

    youtubeStatus.style.color =
      '#15803d';


    const start =
      youtubeClip.startSeconds ?? 0;


    const end =
      youtubeClip.endSeconds;


    youtubeStatus.textContent =
      end !== null
        ? `✓ YouTube Clip: ${start}s → ${end}s${youtubeClip.loop ? ' · Loop ON' : ''}`
        : `✓ YouTube: ${start}sから再生${youtubeClip.loop ? ' · Loop ON' : ''}`;
  }


  if (
    youtubeStatus &&
    !youtubeClip.enabled
  ) {

    youtubeStatus.style.color =
      '';


    youtubeStatus.textContent =
      'YouTube URLを貼り、再生する区間を指定してください。';
  }

} catch (
  error
) {

  msg.textContent =
    error.message ||
    'YouTube設定を確認してください.';


  const youtubeStatus =
    $('#assignmentYoutubeStatus');


  if (youtubeStatus) {

    youtubeStatus.style.color =
      '#b91c1c';

    youtubeStatus.textContent =
      error.message ||
      'YouTube設定を確認してください。';
  }


  return;
}

  if (!title) {

    msg.textContent =
      'Titleを入力してください。';

    return;
  }


  if (
    lessonType === 'dialogue'
  ) {

    if (
      lessonDialogue.length < 2
    ) {

      msg.textContent =
        'Dialogueは2つ以上のセリフを入力してください。';

      return;
    }


    const incompleteDialogueLine =
      lessonDialogue.find(
        item =>
          !item.speaker ||
          !item.text
      );


    if (incompleteDialogueLine) {

      msg.textContent =
        'DialogueのSpeakerとTextを両方入力してください。';

      return;
    }
  }

  if (!studentInput && !lessonText) {

    msg.textContent =
      '音読するEnglish Textを入力してください。';

    return;
  }
  if (!studentInput && published && previewAssignmentDelivery().tooLong) {
    msg.textContent = '文章量が多すぎるため公開できません。英文を分割するか、Publish nowをOFFにして下書き保存してください。';
    return;
  }


  if (
    !releaseValue ||
    !dueValue
  ) {

    msg.textContent =
      'Release DateとDue Dateを入力してください。';

    return;
  }


  const release =
  parseLocalDateTime(
    releaseValue
  );


const due =
  parseLocalDateTime(
    dueValue
  );

  if (
  !release ||
  !due ||
  Number.isNaN(
    release.getTime()
  ) ||
  Number.isNaN(
    due.getTime()
  )
) {

  msg.textContent =
    'ReleaseとDeadlineの日時を確認してください。';

  return;
}

  if (due < release) {

    msg.textContent =
      'Due DateはRelease Date以降にしてください。';

    return;
  }


  const isEditing =
    Boolean(
      editingAssignmentId
    );


  if (isEditing) {

    const submissionCount =
      submissions.filter(
        submission =>
          submission.assignment_id ===
          editingAssignmentId
      ).length;


    if (
      submissionCount > 0
    ) {

      const proceed =
  await showConfirmModal({

    badge:
      'Edit Assignment',

    badgeType:
      'danger',

    title:
      '提出済みの課題を編集しますか？',

    message:
      `この課題にはすでに${submissionCount}件の提出があります。

教材内容を変更すると、過去の提出時の教材と現在の教材内容が異なる可能性があります。

変更を続けますか？`,

    confirmText:
      'Continue Editing',

    cancelText:
      'Cancel',

    confirmVariant:
      'danger'

  });


      if (!proceed) {
        return;
      }
    }
  }


  const button =
    $('#publishAssignment');


  button.disabled =
    true;


  button.textContent =
    'Saving...';

const audioStatus =
  $('#assignmentAudioStatus');


let uploadedAudio =
  null;

let uploadedImage =
  null;

  let thumbnailValue;
  try { thumbnailValue = await assignmentThumbnailForSave(); }
  catch (error) { msg.textContent = error.message || 'サムネイルの圧縮に失敗しました'; button.disabled=false; button.textContent='Save Assignment'; return; }

  const row = {
    practice_mode:
      practiceMode,

    mode_locked:
      modeLocked,

    paced_target_wpm:
      pacedTargetWpm,

    vanish_level:
      vanishLevel,


    title,
    // The old data-URL field is kept only as a legacy read fallback.
    // New image bytes are never written to Supabase.
    category,

    week_no: week,
gradebook_no: audienceType === 'targeted' ? null : (existingAssignment?.audience_type !== 'targeted' && existingAssignment?.gradebook_no != null ? Number(existingAssignment.gradebook_no) : nextClassNumber(assignments, existingAssignment?.class_id || selectedClass.id)),
release_at:
      release.toISOString(),

    due_at:
      due.toISOString(),

    is_published:
      published,

    audience_type:
      audienceType,

    student_input_enabled: studentInput,
    student_input_instructions: studentInput ? $('#assignmentStudentInputInstructions').value.trim() : null,
    lesson_type:
      lessonType,

    lesson_dialogue:
      lessonType === 'dialogue'
        ? lessonDialogue
        : null,
    lesson_text:
      lessonText,
    copeak_url: window.CopeakFocus.withUrl(existingAssignment?.copeak_url, window.COPEAK_CONFIG.copeakBaseUrl, lessonType === 'text' ? window.CopeakFocus.get('assignmentText', lessonText) : [], lessonText),

    score_exclusions:
      scoreExclusions,

    lesson_translation:
  translation ||
  null,

lesson_lang:
  language,

pass_accuracy:
  passAccuracy,

pass_wpm:
  passWpm,

// Preserve historical pass_comprehension in the database; exclude it from PASS.

pass_enabled:
  passEnabled,


youtube_url:
  youtubeClip?.enabled
    ? youtubeClip.url
    : null,

youtube_video_id:
  youtubeClip?.enabled
    ? youtubeClip.videoId
    : null,

youtube_start_seconds:
  youtubeClip?.enabled
    ? youtubeClip.startSeconds
    : null,

youtube_end_seconds:
  youtubeClip?.enabled
    ? youtubeClip.endSeconds
    : null,

youtube_loop:
  youtubeClip?.enabled
    ? youtubeClip.loop
    : false
  };


  // Keep timing with the existing lesson URL, avoiding new database columns.
  if (row.copeak_url && (audioFile || existingAssignment?.lesson_text !== lessonText || lessonType !== 'text' || studentInput || !/^en(?:-|$)/i.test(language || 'en-US'))) {
    const u = new URL(row.copeak_url, window.COPEAK_CONFIG.copeakBaseUrl); u.searchParams.delete('audio_sync'); row.copeak_url = u.href;
  }
  let pendingCreatedId = null;
  try {
    if (thumbnailValue instanceof File) {
      button.textContent = 'Uploading thumbnail...';
      const cover = await uploadThumbnailToR2(thumbnailValue, getClient('teacher'));
      row.thumbnail_object_key = cover.objectKey;
      row.thumbnail_size_bytes = cover.size;
      row.thumbnail_data_url = null;
      button.textContent = 'Saving...';
    } else if (thumbnailValue === null) {
      row.thumbnail_object_key = null;
      row.thumbnail_size_bytes = null;
      row.thumbnail_data_url = null;
    }
if (audioFile) {

  if (audioStatus) {

    audioStatus.style.color =
      '#2563eb';

    audioStatus.textContent =
      `Uploading ${audioFile.name}...`;
  }


  button.textContent =
    'Uploading audio...';


  const syncJob = !studentInput && lessonType === 'text' && /^en(?:-|$)/i.test(language || 'en-US') && lessonText && window.CopeakAudioSync
    ? window.CopeakAudioSync.prepare({text:lessonText,blob:audioFile,analyze:true,onStatus:m=>{if(audioStatus)audioStatus.textContent=m}}).catch(()=>null) : Promise.resolve(null);
  uploadedAudio =
    await uploadAssignmentAudio(
      audioFile
    );
  button.textContent = 'Analyzing audio…';
  const timing = await syncJob;
  if (timing) { try { const u = new URL(row.copeak_url || window.COPEAK_CONFIG.copeakBaseUrl); u.searchParams.set('audio_sync',window.CopeakAudioSync.pack(timing)); row.copeak_url = u.href; } catch {} }


  Object.assign(
    row,
    {

      audio_object_key:
        uploadedAudio.objectKey,

      audio_expires_at:
        uploadedAudio.audioExpiresAt,

      audio_file_name:
        uploadedAudio.fileName,

      audio_size_bytes:
        uploadedAudio.fileSize,

      audio_url:
        null

    }
  );


  if (audioStatus) {

    audioStatus.style.color =
      '#15803d';

    audioStatus.textContent =
      `✓ ${uploadedAudio.fileName} uploaded${timing && row.copeak_url?.includes('audio_sync=') ? ' · 音声同期完了' : ' · 通常再生'}`;
  }


  button.textContent =
    'Saving...';
}
if (imageFile) {

  const imageStatus =
    $('#assignmentImageStatus');


  if (imageStatus) {

    imageStatus.style.color =
      '#2563eb';

    imageStatus.textContent =
      `Uploading ${imageFile.name}...`;
  }


  button.textContent =
    'Uploading image...';


  uploadedImage =
    await uploadAssignmentImage(
      imageFile
    );


  Object.assign(
    row,
    {

      image_object_key:
        uploadedImage.objectKey,

      image_file_name:
        uploadedImage.fileName,

      image_size_bytes:
        uploadedImage.fileSize,

      image_content_type:
        uploadedImage.contentType

    }
  );


  if (imageStatus) {

    imageStatus.style.color =
      '#15803d';

    imageStatus.textContent =
      `✓ ${uploadedImage.fileName} uploaded`;
  }


  button.textContent =
    'Saving...';
}


    const sb =
      getClient(
  'teacher'
);


    if(groups&&!isEditing){
      await saveGroups(sb,insertWithFreshNumbers,row,groups,published);
    }else{
    let error;

    let savedAssignmentId =
      isEditing
        ? editingAssignmentId
        : null;


    if (
      isEditing
    ) {
      if (audienceType !== 'targeted' && existingAssignment?.gradebook_no == null) row.gradebook_no = await nextStoredNumber(sb, existingAssignment?.class_id || selectedClass.id, 'gradebook_no');

      const result =
        await sb
          .from(
            'assignments'
          )
          .update(
            row
          )
          .eq(
            'id',
            editingAssignmentId
          )
          .select(
            'id'
          )
          .single();


      error =
        result.error;


      if (
        !error &&
        !result.data
      ) {

        error =
          new Error(
            'Assignment was not updated.'
          );

      }


      if (
        result.data?.id
      ) {

        savedAssignmentId =
          result.data.id;

      }

    } else {

      const result = await insertWithFreshNumbers(sb, {
        ...row, class_id: selectedClass.id, is_published: false
      });


      error =
        result.error;


      if (
        !error &&
        !result.data
      ) {

        error =
          new Error(
            'Assignment was not created.'
          );

      }


      if (
        result.data?.id
      ) {

        savedAssignmentId =
          result.data.id;

      }

    }

    if (error) {

      if (isNumberConflict(error)) {
        throw new Error('課題番号の保存が競合しました。再度保存してください。');
      }


      throw error;
    }


    if (!savedAssignmentId) {

      throw new Error(
        '保存した課題IDを取得できませんでした。'
      );

    }


    if (!isEditing) pendingCreatedId = savedAssignmentId;

    // ========================================
    // CROSS-POSTING SAVE RPC
    // ========================================

    const assignmentClassIds =
      audienceType === 'targeted'

        ? [
            selectedClass.id
          ]

        : getSelectedAssignmentClassIds();


    const {
      error: classLinkError
    } =
      await sb.rpc(
        'set_assignment_classes',
        {
          p_assignment_id:
            savedAssignmentId,

          p_class_ids:
            assignmentClassIds
        }
      );


    if (classLinkError) {

      throw classLinkError;
    }

    const {
      error: targetError
    } =
      await sb.rpc(
        'set_assignment_targets',
        {
          p_assignment_id:
            savedAssignmentId,

          p_student_ids:
            targetStudentIds
        }
      );


    if (targetError) {

      throw targetError;

    }

    if (!isEditing && published) {
      const {error:publishError}=await sb.from('assignments').update({is_published:true}).eq('id',savedAssignmentId);
      if(publishError)throw publishError;
    }
    }
    pendingCreatedId = null;
    await loadClass(
      selectedClass.id
    );

    render();

    window.CopeakAssignmentStudio?.saved();
    closeAssignmentEditor();


    await showInfoModal({

  badge:
    isEditing
      ? 'Updated'
      : published
        ? 'Published'
        : 'Draft Saved',

  badgeType:
    'info',

  title:
    isEditing
      ? '課題を更新しました'
      : published
        ? '課題を公開しました'
        : 'Draftとして保存しました',

  message:
    isEditing
      ? `「${title}」の変更を保存しました。`
      : published
        ? `「${title}」を生徒に公開しました。`
        : `「${title}」をDraftとして保存しました。`

});


  } catch (
    error
  ) {

    if(pendingCreatedId){
      try { await loadClass(selectedClass.id); editingAssignmentId=pendingCreatedId; } catch {}
    }
    msg.textContent =
      (pendingCreatedId ? '下書きは保存済みです。配信先を確認し再度保存してください。 ' : '') + (error.message || String(error));

    button.textContent =
      isEditing
        ? 'Save Changes'
        : 'Publish Assignment';


  } finally {

    button.disabled =
      false;
  }
}

// ==========================================
// TEACHER / ADMIN READING PRACTICE
// Same Copeak reader and scoring, without a student login or submission.
// ==========================================

async function fetchTeacherReadingMedia(assignment, mediaType, accessToken) {
  const key = mediaType === 'image'
    ? assignment.image_object_key
    : assignment.audio_object_key;
  if (!key || !accessToken) return null;

  try {
    const response = await fetch('/api/r2-download-url', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Supabase-Access-Token': accessToken
      },
      body: JSON.stringify({ assignmentId: assignment.id, mediaType })
    });
    if (!response.ok) {
      console.warn('[Teacher Reading] model media unavailable', mediaType, response.status);
      return null;
    }
    const data = await response.json();
    return data.downloadUrl || null;
  } catch (error) {
    console.warn('[Teacher Reading] model media request failed', mediaType, error);
    return null;
  }
}

async function openTeacherReadingPractice(assignment) {
  if (!String(assignment.lesson_text || '').trim()) {
    throw new Error('音読する英文が登録されていません。');
  }

  // Opening synchronously keeps iPad Safari from blocking the new tab.
  const popup = window.open('about:blank', '_blank');
  if (!popup) throw new Error('新しいタブを開けませんでした。ポップアップを許可してください。');

  try {
    // A teacher preview must not receive a Classroom result via window.opener.
    popup.opener = null;
    popup.document.open();
    popup.document.write('<!doctype html><html lang="ja"><meta charset="utf-8"><title>Copeak</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#faf8f5;color:#14532d;font-family:system-ui,sans-serif"><div style="text-align:center"><div style="font-size:32px;font-weight:800">Copeak</div><p>音読教材を準備しています…</p></div></body></html>');
    popup.document.close();
  } catch (error) {
    console.warn('[Teacher Reading] loading indicator unavailable', error);
  }

  try {
    let token = null;
    if (!ctx?.demo && (assignment.audio_object_key || assignment.image_object_key)) {
      const { data, error } = await getClient('teacher').auth.getSession();
      if (error || !data?.session?.access_token) {
        throw new Error('先生アカウントのログイン情報を確認できません。');
      }
      token = data.session.access_token;
    }

    const [audioUrl, imageUrl] = await Promise.all([
      fetchTeacherReadingMedia(assignment, 'audio', token),
      fetchTeacherReadingMedia(assignment, 'image', token)
    ]);

    const exclusions = globalThis.CopeakScoreExclusions.safeList(assignment.score_exclusions);
    const url = buildTeacherPracticeUrl(
      assignment,
      window.COPEAK_CONFIG.copeakBaseUrl,
      { audioUrl, imageUrl },
      exclusions
    );

    if (reviewDeliveryUrl(url).omitJapanese) url.searchParams.delete('jpn');
    if (reviewDeliveryUrl(url).tooLong) {
      throw new Error('教材が長すぎて開けません。英文を複数の教材に分けてください。');
    }

    if (!popup.closed) popup.location.replace(url.toString());
  } catch (error) {
    if (!popup.closed) popup.close();
    throw error;
  }
}

// ==========================================
// EDIT
// ==========================================

function editAssignment(
  assignment
) {

  openAssignmentEditor(
    assignment
  );
}


// ==========================================
// PUBLISH / UNPUBLISH
// ==========================================

async function toggleAssignmentPublish(
  assignment
) {

  const nextPublished =
    !assignment.is_published;


  if (
    nextPublished &&
    !String(
      assignment.lesson_text ||
      ''
    ).trim()
  ) {

    await showInfoModal({

      badge:
        'Cannot Publish',

      badgeType:
        'danger',

      title:
        'Publishできません',

      message:
        'English Textが登録されていません。Editから本文を登録してください。'

    });

    return;
  }


  const {
    error
  } =
    await getClient(
  'teacher'
)
      .from(
        'assignments'
      )
      .update({

        is_published:
          nextPublished

      })
      .eq(
        'id',
        assignment.id
      );


  if (error) {

    throw error;
  }


  await loadClass(
    selectedClass.id
  );


  render();
}

// ==========================================
// DUPLICATE
// ==========================================

async function duplicateAssignment(
  assignment, {studio = false} = {}
) {

  const newWeek =
    nextWeekNumber();


  const oldWeek =
    Number(
      assignment.week_no ||
      1
    );


  const weekDifference =
    Math.max(
      1,
      newWeek -
      oldWeek
    );


  const release = studio ? new Date() :
    addDays(
      new Date(
        assignment.release_at
      ),
      weekDifference *
      7
    );


  const due = studio ? addDays(release, 6) :
    addDays(
      new Date(
        assignment.due_at
      ),
      weekDifference *
      7
    );


  const {
    data: duplicatedAssignment,
    error
  } =
    await insertWithFreshNumbers(getClient('teacher'), {

        class_id:
          selectedClass.id,

        title:
          studio ? assignment.title : `${assignment.title} (Copy)`,

        category:
          assignment.category,

        week_no: newWeek,
gradebook_no: !studio && assignment.audience_type === 'targeted' ? null : nextClassNumber(assignments, selectedClass.id),
release_at:
          release.toISOString(),

        due_at:
          due.toISOString(),

        copeak_url:
          assignment.copeak_url ||
          null,

        is_published:
          false,

        audience_type:
          !studio && assignment.audience_type ===
            'targeted'
            ? 'targeted'
            : 'class',

        practice_mode: assignment.practice_mode || 'free',
        mode_locked: assignment.mode_locked === true,
        paced_target_wpm: assignment.paced_target_wpm ?? null,
        vanish_level: assignment.vanish_level ?? null,
        pass_enabled: assignment.pass_enabled ?? (assignment.pass_accuracy != null || assignment.pass_wpm != null),
        pass_accuracy: assignment.pass_accuracy ?? null,
        pass_wpm: assignment.pass_wpm ?? null,
        student_input_enabled: assignment.student_input_enabled === true,
        student_input_instructions: assignment.student_input_instructions || null,
        lesson_type:
          assignment.lesson_type ||
          'text',

        lesson_dialogue:
          assignment.lesson_type ===
            'dialogue'
            ? assignment.lesson_dialogue ||
              []
            : null,

        lesson_text:
          assignment.lesson_text,

        score_exclusions:
          globalThis.CopeakScoreExclusions.safeList(assignment.score_exclusions),

        lesson_translation:
          assignment.lesson_translation,

        lesson_lang:
          assignment.lesson_lang ||
          'en-US',

        audio_url:
          assignment.audio_url ||
          null,

        audio_object_key:
          assignment.audio_object_key ||
          null,

        audio_expires_at:
          assignment.audio_expires_at ||
          null,

        audio_file_name:
          assignment.audio_file_name ||
          null,

        audio_size_bytes:
          assignment.audio_size_bytes ??
          null,

        image_object_key:
          assignment.image_object_key ||
          null,

        image_file_name:
          assignment.image_file_name ||
          null,

        image_size_bytes:
          assignment.image_size_bytes ??
          null,

        image_content_type:
          assignment.image_content_type ||
          null,

        thumbnail_object_key: assignment.thumbnail_object_key || null,
        thumbnail_size_bytes: assignment.thumbnail_size_bytes ?? null,
        thumbnail_data_url: assignment.thumbnail_data_url || null,

        youtube_url:
          assignment.youtube_url ||
          null,

        youtube_video_id:
          assignment.youtube_video_id ||
          null,

        youtube_start_seconds:
          assignment.youtube_start_seconds ??
          null,

        youtube_end_seconds:
          assignment.youtube_end_seconds ??
          null,

        youtube_loop:
          assignment.youtube_loop ===
          true
      });


  if (error) {
    throw error;
  }


  if (
    !duplicatedAssignment?.id
  ) {

    throw new Error(
      '複製した課題IDを取得できませんでした。'
    );
  }



  // Register duplicate in the assignment_classes bridge.
  const duplicateClassIds = studio || assignment.audience_type === 'targeted'
    ? [selectedClass.id]
    : [...new Set([selectedClass.id, ...(assignment.class_ids || [])])];

  const { error: duplicateClassLinkError } =
    await getClient('teacher').rpc(
      'set_assignment_classes',
      {
        p_assignment_id: duplicatedAssignment.id,
        p_class_ids: duplicateClassIds
      }
    );

  if (duplicateClassLinkError) throw duplicateClassLinkError;

  const duplicateTargetIds =
    !studio && assignment.audience_type ===
      'targeted'
      ? assignment.target_student_ids ||
        []
      : [];


  if (
    !studio && assignment.audience_type ===
      'targeted' &&
    duplicateTargetIds.length === 0
  ) {

    throw new Error(
      '個別配布先を取得できないため複製できませんでした。'
    );
  }


  const {
    error: targetError
  } =
    await getClient(
      'teacher'
    ).rpc(
      'set_assignment_targets',
      {
        p_assignment_id:
          duplicatedAssignment.id,

        p_student_ids:
          duplicateTargetIds
      }
    );


  if (targetError) {
    throw targetError;
  }


  await loadClass(
    selectedClass.id
  );

  render();

  if (studio) {
    const created = assignments.find(item => item.id === duplicatedAssignment.id);
    if (!created) throw new Error("複製した下書きを読み込めませんでした。課題一覧を確認してください。");
    openAssignmentEditor(created);
    return;
  }

  const duplicateDisplayNumber =
    assignmentNumber(assignments.find(item => item.id === duplicatedAssignment.id)) || newWeek;

  await showInfoModal({

  badge:
    'Duplicated',

  badgeType:
    'info',

  title:
    '課題を複製しました',

  message:
    `No. ${duplicateDisplayNumber} としてDraftに複製しました。

公開する前に内容と日付を確認してください。`

});
}


// ==========================================
// DELETE
// ==========================================

async function deleteAssignment(
  assignment
) {

  const submissionCount =
    submissions.filter(
      submission =>
        submission.assignment_id ===
        assignment.id
    ).length;


  const ok =
    await showConfirmModal({

      badge:
        'Permanent Delete',

      badgeType:
        'danger',

      title:
        'この課題を完全に削除しますか？',

      message:
        `「${assignment.title}」を完全に削除します。

課題本体に加えて、${submissionCount}件の提出記録と個別配布設定も削除されます。

この操作は元に戻せません。`,

      confirmText:
        '完全削除',

      cancelText:
        'Cancel',

      confirmVariant:
        'danger'

    });


  if (!ok) {
    return;
  }


  const {
    error
  } =
    await getClient(
      'teacher'
    )
      .from(
        'assignments'
      )
      .delete()
      .eq(
        'id',
        assignment.id
      );


  if (error) {
    throw error;
  }


  await loadClass(
    selectedClass.id
  );


  render();


  await showInfoModal({

    badge:
      'Deleted',

    badgeType:
      'info',

    title:
      '完全に削除しました',

    message:
      `「${assignment.title}」と関連する提出記録を完全に削除しました。`

  });
}

// ==========================================
// LOAD CLASS
// ==========================================

async function loadClass(
  id
) {

  selectedClass =
    classes.find(
      item =>
        item.id === id
    ) ||
    classes[0];


  const sb =
    getClient(
  'teacher'
);


  const {
    data: members,
    error: memberError
  } =
    await sb
      .from(
        'class_members'
      )
      .select(
        'student_id,profiles!class_members_student_id_fkey(id,display_name)'
      )
      .eq(
        'class_id',
        selectedClass.id
      );


  if (
    memberError
  ) {

    throw memberError;
  }


  const {
  data: rosterRows,
  error: rosterError
} =
  await sb
    .from(
      'class_roster'
    )
    .select(
      'linked_student_id, student_number, display_name'
    )
    .eq(
      'class_id',
      selectedClass.id
    );


if (rosterError) {

  throw rosterError;
}


submissionRoster = rosterRows || [];
const studentNumberMap =
  new Map(
    (rosterRows || [])
      .filter(
        row =>
          row.linked_student_id
      )
      .map(
        row => [
          row.linked_student_id,
          row.student_number
        ]
      )
  );


students =
  (members || [])
    .map(
      item => {

        if (!item.profiles) {

          return null;
        }


        return {

          ...item.profiles,

          student_number:
            studentNumberMap.get(
              item.student_id
            ) || ''

        };
      }
    )
    .filter(
      Boolean
    )
    .sort(
      (a, b) => {

        const aNo =
          String(
            a.student_number || ''
          );

        const bNo =
          String(
            b.student_number || ''
          );


        if (!aNo && bNo) {
          return 1;
        }


        if (aNo && !bNo) {
          return -1;
        }


        return aNo.localeCompare(
          bNo,
          undefined,
          {
            numeric:
              true
          }
        );
      }
    );

  // ========================================
  // ========================================
  // CURRENT CLASS STUDENT FILTER
  // ========================================

  const currentClassStudentIds =
    new Set(
      students
        .map(
          student =>
            student.id
        )
        .filter(Boolean)
    );

  // CROSS-POSTING ASSIGNMENT LOAD
  // ========================================

  let { data: currentClassLinks, error: currentClassLinkError } =
    await sb.from('assignment_classes')
      .select('assignment_id,display_order,class_assignment_no')
      .eq('class_id', selectedClass.id);

  classOrderSupported = true;
  // Older preview databases may not yet have the class-local number column.
  if (currentClassLinkError?.code === '42703' &&
      String(currentClassLinkError.message || '').includes('class_assignment_no')) {
    ({ data: currentClassLinks, error: currentClassLinkError } =
      await sb.from('assignment_classes')
        .select('assignment_id,display_order')
        .eq('class_id', selectedClass.id));
  }
  if (currentClassLinkError?.code === '42703' &&
      String(currentClassLinkError.message || '').includes('display_order')) {
    classOrderSupported = false;
    ({ data: currentClassLinks, error: currentClassLinkError } =
      await sb.from('assignment_classes')
        .select('assignment_id')
        .eq('class_id', selectedClass.id));
  }
  if (currentClassLinkError) throw currentClassLinkError;

  const linkedAssignmentIds =
    [
      ...new Set(
        (currentClassLinks || [])
          .map(
            row =>
              row.assignment_id
          )
          .filter(Boolean)
      )
    ];
  const currentClassOrder = new Map(
    (currentClassLinks || []).map(row => [row.assignment_id, row.display_order])
  );
  const currentClassNumbers = new Map(
    (currentClassLinks || []).map(row => [row.assignment_id, row.class_assignment_no])
  );



  // Include assignments owned by this class even without bridge links.
  const { data: primaryAssignmentIds, error: primaryAssignmentError } =
    await sb.from('assignments')
      .select('id')
      .eq('class_id', selectedClass.id);

  if (primaryAssignmentError) throw primaryAssignmentError;

  const allAssignmentIds = [...new Set([
    ...linkedAssignmentIds,
    ...(primaryAssignmentIds || []).map(row => row.id)
  ])];

  let assignmentRows = [];


  if (allAssignmentIds.length) {

    const {
      data: loadedAssignments,
      error: assignmentError
    } =
      await sb
        .from(
          'assignments'
        )
        .select(
          '*'
        )
        .in('id', allAssignmentIds)
        .order(
          'week_no'
        );


    if (
      assignmentError
    ) {

      throw assignmentError;
    }


    const {
      data: allClassLinks,
      error: allClassLinkError
    } =
      await sb
        .from(
          'assignment_classes'
        )
        .select(
          'assignment_id,class_id'
        )
        .in('assignment_id', allAssignmentIds);


    if (
      allClassLinkError
    ) {

      throw allClassLinkError;
    }


    const assignmentClassMap =
      new Map();


    (allClassLinks || [])
      .forEach(
        row => {

          if (
            !assignmentClassMap.has(
              row.assignment_id
            )
          ) {

            assignmentClassMap.set(
              row.assignment_id,
              []
            );
          }


          assignmentClassMap
            .get(
              row.assignment_id
            )
            .push(
              row.class_id
            );
        }
      );


    assignmentRows =
      (loadedAssignments || [])
        .map(
          assignment => ({
            ...assignment,
            class_display_order: currentClassOrder.get(assignment.id) ?? null,
            class_assignment_no: currentClassNumbers.get(assignment.id) ?? null,

            class_ids:
              assignmentClassMap.get(
                assignment.id
              ) ||
              [
                assignment.class_id
              ].filter(Boolean)
          })
        );
  }


  assignments =
    assignmentRows;

  if (
    assignments.length
  ) {

    const ids =
      assignments.map(
        assignment =>
          assignment.id
      );


    const {
      data: targetRows,
      error: targetError
    } =
      await sb
        .from(
          'assignment_targets'
        )
        .select(
          'assignment_id, student_id'
        )
        .in(
          'assignment_id',
          ids
        );


    if (
      targetError
    ) {

      throw targetError;
    }


    const targetMap =
      new Map();


    (targetRows || [])
      .forEach(
        row => {

          if (
            !targetMap.has(
              row.assignment_id
            )
          ) {

            targetMap.set(
              row.assignment_id,
              []
            );
          }


          targetMap
            .get(
              row.assignment_id
            )
            .push(
              row.student_id
            );
        }
      );


    assignments =
      assignments.map(
        assignment => ({
          ...assignment,

          target_student_ids:
            targetMap.get(
              assignment.id
            ) || []
        })
      );

    submissions =
      await fetchGradebookSubmissions(
        sb,
        ids,
        [...currentClassStudentIds]
      );

  } else {

    submissions =
      [];
  }

  if (
    assignments.length
  ) {

    const {
      data: manualRows,
      error: manualError
    } =
      await sb
        .from(
          'manual_scores'
        )
        .select(
          'assignment_id,student_id,score,wpm,comprehension,score_version,updated_at'
        )
        .in(
          'assignment_id',
          assignments.map(
            assignment =>
              assignment.id
          )
        );


    if (
      manualError
    ) {
      throw manualError;
    }


    manualScores =
      (manualRows || [])
        .filter(
          row =>
            currentClassStudentIds.has(
              row.student_id
            )
        );

  } else {

    manualScores =
      [];
  }


  // Preserve the frozen set of PASS records earned before the stricter rule.
  // Fetch across pages to avoid the default PostgREST row limit.
  preservedPasses = [];
  if (assignments.length && currentClassStudentIds.size) {
    const assignmentIds = assignments.map(item => item.id);
    const studentIds = [...currentClassStudentIds];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data: rows, error: preserveError } = await sb
        .from('assignment_preserved_passes')
        .select('assignment_id,student_id')
        .in('assignment_id', assignmentIds)
        .in('student_id', studentIds)
        .order('assignment_id', { ascending: true })
        .order('student_id', { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (preserveError) throw preserveError;
      preservedPasses.push(...(rows || []));
      if (!rows || rows.length < pageSize) break;
    }
  }

  // ========================================
  // CLASS READING RANKINGS
  // ========================================

  const {
    data: rankingRows,
    error: rankingError
  } =
    await sb.rpc(
      'get_teacher_assignment_reading_rankings',
      {
        p_class_id:
          selectedClass.id
      }
    );


  if (rankingError) {

    console.warn(
      '[Copeak Classroom] ranking load failed:',
      rankingError
    );

    readingRankings =
      [];

  } else {

    readingRankings =
      rankingRows ||
      [];
  }
}


// ==========================================
// LOAD LIVE
// ==========================================

async function loadLive() {

  const sb =
    getClient(
  'teacher'
);


  const {
    data: classRows,
    error
  } =
    await sb
      .from(
        'classes'
      )
      .select('*')
      .order(
        'created_at'
      );


  if (error) {

    throw error;
  }


  // RLSによって
  // Ownerクラス + Sharedクラスだけ返る
  classes =
    classRows || [];


  if (!classes.length) {

    $('#mainApp')
      .classList
      .add(
        'hidden'
      );


    $('#onboard')
      .classList
      .remove(
        'hidden'
      );


    $('#createClass').onclick =
      () =>
        createFirstClass()
          .catch(
            error => {

              $('#onboardMsg')
                .textContent =
                error.message;

            }
          );


    return false;
  }


  const requestedId =
    new URLSearchParams(
      location.search
    ).get(
      'class'
    )
    ||
    localStorage.getItem(
      'copeak_teacher_class_id'
    );


  const initialClass =
    classes.find(
      item =>
        item.id ===
        requestedId
    )
    ||
    classes[0];


  localStorage.setItem(
    'copeak_teacher_class_id',
    initialClass.id
  );


  await loadClass(
    initialClass.id
  );


  return true;
}

// ==========================================
function getAssignmentDialogueFromForm() {

  return [
    ...document.querySelectorAll(
      '#assignmentDialogueLines .assignment-dialogue-line'
    )
  ]
    .map(
      line => {

        const speaker =
          line.querySelector(
            '.assignment-dialogue-speaker'
          );

        const text =
          line.querySelector(
            '.assignment-dialogue-text'
          );

        return {
          speaker:
            speaker?.value.trim() ||
            '',

          text:
            text?.value.trim() ||
            ''
        };
      }
    )
    .filter(
      item =>
        item.speaker ||
        item.text
    );
}

function renderAssignmentTargetStudents(
  selectedIds = []
) {

  const list =
    $('#assignmentTargetList');

  const summary =
    $('#assignmentTargetSummary');

  if (
    !list ||
    !summary
  ) {
    return;
  }


  const selectedSet =
    new Set(
      selectedIds
    );


  if (
    !Array.isArray(
      students
    ) ||
    students.length === 0
  ) {

    list.innerHTML =
      '<div class="small muted">このクラスには生徒が登録されていません。</div>';

    summary.textContent =
      '0人選択';

    return;
  }


  list.innerHTML =
    students
      .map(
        student => {

          const checked =
            selectedSet.has(
              student.id
            )
              ? ' checked'
              : '';

          const number =
            student.student_number
              ? `${student.student_number} `
              : '';

          const name =
            student.display_name ||
            'No name';

          return `
            <label
              style="
                display:flex;
                align-items:center;
                gap:8px;
                padding:8px 6px;
                border-bottom:1px solid #f1f5f9;
                cursor:pointer;
              ">

              <input
                type="checkbox"
                class="assignment-target-student"
                value="${student.id}"
                ${checked}>

              <span>
                ${number}${name}
              </span>

            </label>
          `;
        }
      )
      .join('');


  updateAssignmentTargetSummary();
}


function updateAssignmentTargetSummary() {

  const summary =
    $('#assignmentTargetSummary');

  if (!summary) {
    return;
  }

  const count =
    document.querySelectorAll(
      '.assignment-target-student:checked'
    ).length;

  summary.textContent =
    `${count}人選択`;
}


function updateAssignmentAudienceUI() {

  const targeted =
    $('#assignmentAudienceTargeted')
      ?.checked ===
      true;

  $('#assignmentTargetPanel')
    ?.classList
    .toggle(
      'hidden',
      !targeted
    );

  if (targeted) {
    renderAssignmentTargetStudents();
  }

  // ========================================
  // CROSS-POSTING AUDIENCE SYNC
  // 個別配布ではPrimary Classのみ
  // ========================================

  const selectedClassIds =
    getSelectedAssignmentClassIds();


  renderAssignmentClassTargets(
    targeted
      ? [
          selectedClass?.id
        ]
      : selectedClassIds
  );
}

let assignmentOcrPreviewUrl =
  null;


function handleAssignmentOcrImage(
  file
) {

  const preview =
    $('#assignmentOcrPreview');

  const status =
    $('#assignmentOcrStatus');

  const resultWrap =
    $('#assignmentOcrResultWrap');

  const result =
    $('#assignmentOcrResult');


  if (
    assignmentOcrPreviewUrl
  ) {

    URL.revokeObjectURL(
      assignmentOcrPreviewUrl
    );

    assignmentOcrPreviewUrl =
      null;
  }


  if (!file) {

    preview.removeAttribute(
      'src'
    );

    preview.classList.add(
      'hidden'
    );

    resultWrap.classList.add(
      'hidden'
    );

    result.value =
      '';

    status.textContent =
      '印刷された英語教科書のページを撮影または選択してください。';

    return;
  }


  if (
    !file.type.startsWith(
      'image/'
    )
  ) {

    status.textContent =
      '画像ファイルを選択してください。';

    return;
  }


  assignmentOcrPreviewUrl =
    URL.createObjectURL(
      file
    );


  preview.src =
    assignmentOcrPreviewUrl;

  preview.classList.remove(
    'hidden'
  );


  resultWrap.classList.add(
    'hidden'
  );

  result.value =
    '';


  status.textContent =
    '画像を読み込みました。次のステップで文字認識を行います。';
}

let assignmentOcrWorker =
  null;


async function getAssignmentOcrWorker() {

  if (
    assignmentOcrWorker
  ) {

    return assignmentOcrWorker;
  }


  if (
    !window.Tesseract
  ) {

    throw new Error(
      'OCRエンジンを読み込めませんでした。ページを再読み込みしてください。'
    );
  }


  assignmentOcrWorker =
    await window.Tesseract.createWorker(
      'eng',
      1,
      {
        logger:
          message => {

            const status =
              $('#assignmentOcrStatus');

            if (!status) {
              return;
            }


            if (
              message.status ===
              'recognizing text'
            ) {

              const percent =
                Math.round(
                  (message.progress || 0) *
                  100
                );

              status.textContent =
                `文字認識中... ${percent}%`;

              return;
            }


            status.textContent =
              'OCRを準備しています...';
          }
      }
    );


  return assignmentOcrWorker;
}


async function recognizeAssignmentOcr(
  file
) {

  if (!file) {
    return;
  }


  const status =
    $('#assignmentOcrStatus');

  const resultWrap =
    $('#assignmentOcrResultWrap');

  const result =
    $('#assignmentOcrResult');


  try {

    status.style.color =
      '';

    status.textContent =
      'OCRを準備しています...';


    const worker =
      await getAssignmentOcrWorker();


    const response =
      await worker.recognize(
        file
      );


    const recognizedText =
      response?.data?.text
        ?.replace(
          /\r\n/g,
          '\n'
        )
        ?.trim() ||
      '';


    if (!recognizedText) {

      result.value =
        '';

      resultWrap.classList.remove(
        'hidden'
      );

      status.style.color =
        '#b45309';

      status.textContent =
        '文字を認識できませんでした。画像の明るさや角度を確認してください。';

      return;
    }


    result.value =
      recognizedText;

    resultWrap.classList.remove(
      'hidden'
    );

    status.style.color =
      '#15803d';

    status.textContent =
      '✓ 文字認識が完了しました。';

  } catch (
    error
  ) {

    console.error(
      'OCR error:',
      error
    );

    status.style.color =
      '#b91c1c';

    status.textContent =
      error.message ||
      '文字認識中にエラーが発生しました。';
  }
}

function cleanAssignmentOcrText(
  rawText
) {

  const normalized =
    String(
      rawText ||
      ''
    )
      .replace(
        /\r\n/g,
        '\n'
      )
      .replace(
        /[ \t]+/g,
        ' '
      )
      .trim();


  if (!normalized) {
    return '';
  }


  const paragraphs =
    normalized
      .split(
        /\n\s*\n/
      )
      .map(
        paragraph =>
          paragraph
            .split(
              '\n'
            )
            .map(
              line =>
                line.trim()
            )
            .filter(Boolean)
            .join(' ')
            .replace(
              /\s+([,.!?;:])/g,
              '$1'
            )
            .replace(
              /([“"'(])\s+/g,
              '$1'
            )
            .replace(
              /\s+([”"')])/g,
              '$1'
            )
            .trim()
      )
      .filter(Boolean);


  return paragraphs.join(
    '\n\n'
  );
}


function useAssignmentOcrAsText() {

  const rawText =
    $('#assignmentOcrResult')
      ?.value ||
    '';

  const cleanedText =
    cleanAssignmentOcrText(
      rawText
    );


  if (!cleanedText) {

    $('#assignmentOcrStatus').textContent =
      '使用できる英文がありません。';

    return;
  }


  $('#assignmentLessonType').value =
    'text';


  $('#assignmentTextEditor')
    .classList
    .remove(
      'hidden'
    );


  $('#assignmentDialogueEditor')
    .classList
    .add(
      'hidden'
    );


  $('#assignmentText').value =
    cleanedText;
  window.CopeakFocus.restore('assignmentText', []);


  $('#assignmentOcrStatus').style.color =
    '#15803d';


  $('#assignmentOcrStatus').textContent =
    '✓ 通常テキストとしてEnglish Textへ取り込みました。';
}

function parseAssignmentOcrDialogue(
  rawText
) {

  const lines =
    String(
      rawText ||
      ''
    )
      .replace(
        /\r\n/g,
        '\n'
      )
      .split(
        '\n'
      )
      .map(
        line =>
          line.trim()
      )
      .filter(Boolean);


  const dialogue =
    [];

  let current =
    null;


  const pushCurrent =
    () => {

      if (
        current?.speaker &&
        current?.text
      ) {

        dialogue.push({
          speaker:
            current.speaker.trim(),

          text:
            current.text
              .replace(
                /\s+([,.!?;:])/g,
                '$1'
              )
              .replace(
                /\s+/g,
                ' '
              )
              .trim()
        });
      }


      current =
        null;
    };


  const isSpeakerOnlyLine =
    line => {

      if (
        line.length > 32
      ) {
        return false;
      }


      if (
        /[.!?,;:：]$/.test(
          line
        )
      ) {
        return false;
      }


      const words =
        line.split(
          /\s+/
        );


      if (
        words.length > 4
      ) {
        return false;
      }


      return /^[A-Za-z][A-Za-z0-9 ._'’\-]*$/.test(
        line
      );
    };


  for (
    let index = 0;
    index < lines.length;
    index++
  ) {

    const line =
      lines[index];


    const inlineMatch =
      line.match(
        /^([A-Za-z][A-Za-z0-9 ._'’\-]{0,31})\s*[:：]\s*(.+)$/
      );


    if (
      inlineMatch
    ) {

      pushCurrent();


      current = {
        speaker:
          inlineMatch[1],

        text:
          inlineMatch[2]
      };


      continue;
    }


    if (
      isSpeakerOnlyLine(
        line
      ) &&
      index <
        lines.length - 1
    ) {

      pushCurrent();


      current = {
        speaker:
          line,

        text:
          ''
      };


      continue;
    }


    if (
      current
    ) {

      current.text +=
        `${current.text ? ' ' : ''}${line}`;

    }

  }


  pushCurrent();


  return dialogue;
}


function useAssignmentOcrAsDialogue() {

  const rawText =
    $('#assignmentOcrResult')
      ?.value ||
    '';


  const dialogue =
    parseAssignmentOcrDialogue(
      rawText
    );


  const status =
    $('#assignmentOcrStatus');


  if (
    dialogue.length < 2
  ) {

    status.style.color =
      '#b45309';

    status.textContent =
      '話者を2つ以上認識できませんでした。読み取り結果を「Emma: Hello.」のような形式に修正して、もう一度お試しください。';

    return;
  }


  $('#assignmentLessonType').value =
    'dialogue';


  $('#assignmentTextEditor')
    .classList
    .add(
      'hidden'
    );


  $('#assignmentDialogueEditor')
    .classList
    .remove(
      'hidden'
    );


  restoreAssignmentDialogueForm(
    dialogue
  );


  status.style.color =
    '#15803d';

  status.textContent =
    `✓ Dialogueとして${dialogue.length}個のセリフを取り込みました。`;
}

let assignmentOcrFiles =
  [];

let assignmentOcrQueueUrls =
  [];


function moveAssignmentOcrFile(
  index,
  direction
) {

  const newIndex =
    index + direction;


  if (
    newIndex < 0 ||
    newIndex >= assignmentOcrFiles.length
  ) {
    return;
  }


  const temp =
    assignmentOcrFiles[index];

  assignmentOcrFiles[index] =
    assignmentOcrFiles[newIndex];

  assignmentOcrFiles[newIndex] =
    temp;


  renderAssignmentOcrQueue();


  const firstFile =
    assignmentOcrFiles[0] ||
    null;


  handleAssignmentOcrImage(
    firstFile
  );


  updateAssignmentOcrOrderSummary();
}


function updateAssignmentOcrOrderSummary() {

  const button =
    $('#assignmentOcrRun');

  const summary =
    $('#assignmentOcrOrderSummary');


  if (
    !button ||
    !summary
  ) {
    return;
  }


  const count =
    assignmentOcrFiles.length;


  button.disabled =
    count === 0;


  if (
    count === 0
  ) {

    summary.textContent =
      '画像を選択してください。';

    return;
  }


  summary.textContent =
    `読み取り順：${
      assignmentOcrFiles
        .map(
          (file, index) =>
            `Page ${index + 1}`
        )
        .join(' → ')
    }`;
}

function removeAssignmentOcrFile(
  index
) {

  if (
    index < 0 ||
    index >= assignmentOcrFiles.length
  ) {
    return;
  }


  assignmentOcrFiles.splice(
    index,
    1
  );


  renderAssignmentOcrQueue();


  const firstFile =
    assignmentOcrFiles[0] ||
    null;


  handleAssignmentOcrImage(
    firstFile
  );


  updateAssignmentOcrOrderSummary();


  const result =
    $('#assignmentOcrResult');

  const resultWrap =
    $('#assignmentOcrResultWrap');


  if (
    result
  ) {
    result.value =
      '';
  }


  if (
    resultWrap
  ) {
    resultWrap.classList.add(
      'hidden'
    );
  }


  const status =
    $('#assignmentOcrStatus');


  if (
    status
  ) {

    status.style.color =
      '';

    status.textContent =
      assignmentOcrFiles.length
        ? `${assignmentOcrFiles.length}枚の画像を使用します。順番を確認して「この順番で読み取る」を押してください。`
        : '画像を選択してください。';

  }
}

function renderAssignmentOcrQueue() {

  const queue =
    $('#assignmentOcrQueue');

  if (!queue) {
    return;
  }


  assignmentOcrQueueUrls
    .forEach(
      url => {
        URL.revokeObjectURL(
          url
        );
      }
    );


  assignmentOcrQueueUrls =
    [];


  queue.innerHTML =
    '';


  assignmentOcrFiles
    .forEach(
      (file, index) => {

        const url =
          URL.createObjectURL(
            file
          );

        assignmentOcrQueueUrls.push(
          url
        );


        const item =
          document.createElement(
            'div'
          );


        item.style.cssText =
          `
            width:240px;
            padding:8px;
            border:1px solid #e5e7eb;
            border-radius:10px;
            background:#fff;
          `;


        item.innerHTML =
          `
            <div
              style="
                font-size:12px;
                font-weight:700;
                margin-bottom:6px;
              ">
              Page ${index + 1}
            </div>

            <img
              src="${url}"
              alt="OCR page ${index + 1}"
              style="
                width:100%;
                height:170px;
                object-fit:contain;
                background:#f8fafc;
                border-radius:7px;
                display:block;
              ">

            <div
              style="
                margin-top:6px;
                font-size:11px;
                overflow:hidden;
                text-overflow:ellipsis;
                white-space:nowrap;
              ">
              ${file.name}
            </div>

            <div
              class="ocr-page-controls"
              style="
                display:flex;
                gap:4px;
                margin-top:7px;
              ">

              <button
                type="button"
                class="btn btn-sm btn-light ocr-move-prev"
                style="flex:1;font-size:10px;padding:4px;"
                ${index === 0 ? 'disabled' : ''}>
                ← 前へ
              </button>

              <button
                type="button"
                class="btn btn-sm btn-light ocr-move-next"
                style="flex:1;font-size:10px;padding:4px;"
                ${index === assignmentOcrFiles.length - 1 ? 'disabled' : ''}>
                後ろへ →
              </button>

            </div>

            <button
              type="button"
              class="btn btn-sm btn-light ocr-remove-page"
              style="
                width:100%;
                margin-top:7px;
                font-size:10px;
                padding:5px;
              ">
              × この画像を削除
            </button>
          `;


        const previousButton =
          item.querySelector(
            '.ocr-move-prev'
          );


        const nextButton =
          item.querySelector(
            '.ocr-move-next'
          );


        const removeButton =
          item.querySelector(
            '.ocr-remove-page'
          );


        if (previousButton) {

          previousButton.onclick =
            () => {
              moveAssignmentOcrFile(
                index,
                -1
              );
            };

        }


        if (nextButton) {

          nextButton.onclick =
            () => {
              moveAssignmentOcrFile(
                index,
                1
              );
            };

        }


        if (removeButton) {

          removeButton.onclick =
            () => {
              removeAssignmentOcrFile(
                index
              );
            };

        }


        queue.appendChild(
          item
        );
      }
    );
}


function setAssignmentOcrFiles(
  files
) {

  const selectedFiles =
    [
      ...(files || [])
    ]
      .filter(
        file =>
          file.type.startsWith(
            'image/'
          )
      );


  assignmentOcrFiles =
    selectedFiles.slice(
      0,
      5
    );


  renderAssignmentOcrQueue();


  const status =
    $('#assignmentOcrStatus');


  if (
    selectedFiles.length > 5
  ) {

    status.style.color =
      '#b45309';

    status.textContent =
      '6枚以上選択されたため、最初の5枚を使用します。';

  } else {

    status.style.color =
      '';

    status.textContent =
      `${assignmentOcrFiles.length}枚の画像を選択しました。`;

  }
}

function combineAssignmentOcrPages(
  pageTexts
) {

  const pages =
    (pageTexts || [])
      .map(
        text =>
          String(
            text || ''
          ).trim()
      )
      .filter(Boolean);


  if (
    pages.length === 0
  ) {
    return '';
  }


  let combined =
    pages[0];


  for (
    let index = 1;
    index < pages.length;
    index++
  ) {

    const nextPage =
      pages[index];


    const previousLastLine =
      combined
        .split('\n')
        .filter(Boolean)
        .at(-1)
        ?.trim() ||
      '';


    const nextFirstLine =
      nextPage
        .split('\n')
        .find(
          line =>
            line.trim()
        )
        ?.trim() ||
      '';


    const previousLooksComplete =
      /[.!?]["'”’)]?$/.test(
        previousLastLine
      );


    const nextStartsWithSpeaker =
      /^[A-Za-z][A-Za-z0-9 ._'’\-]{0,31}\s*[:：]/.test(
        nextFirstLine
      );


    if (
      !previousLooksComplete &&
      !nextStartsWithSpeaker
    ) {

      combined =
        `${combined.trimEnd()} ${nextPage.trimStart()}`;

    } else {

      combined =
        `${combined.trimEnd()}\n\n${nextPage.trimStart()}`;

    }
  }


  return combined.trim();
}

async function recognizeAssignmentOcrFiles(
  files
) {

  const selectedFiles =
    [
      ...(files || [])
    ].slice(
      0,
      5
    );


  if (
    selectedFiles.length === 0
  ) {
    return;
  }


  const status =
    $('#assignmentOcrStatus');

  const resultWrap =
    $('#assignmentOcrResultWrap');

  const result =
    $('#assignmentOcrResult');


  try {

    status.style.color =
      '';

    status.textContent =
      'OCRを準備しています...';


    const worker =
      await getAssignmentOcrWorker();


    const pageTexts =
      [];


    for (
      let index = 0;
      index < selectedFiles.length;
      index++
    ) {

      const file =
        selectedFiles[index];


      status.textContent =
        `Page ${index + 1} / ${selectedFiles.length} を文字認識中...`;


      const response =
        await worker.recognize(
          file
        );


      const pageText =
        response?.data?.text
          ?.replace(
            /\r\n/g,
            '\n'
          )
          ?.trim() ||
        '';


      if (
        pageText
      ) {

        pageTexts.push(
          pageText
        );
      }

    }


    const combinedText =
      combineAssignmentOcrPages(
        pageTexts
      );


    result.value =
      combinedText;


    resultWrap.classList.remove(
      'hidden'
    );


    if (
      combinedText
    ) {

      status.style.color =
        '#15803d';

      status.textContent =
        `✓ ${selectedFiles.length}枚の文字認識が完了しました。`;

    } else {

      status.style.color =
        '#b45309';

      status.textContent =
        '文字を認識できませんでした。画像の明るさや角度を確認してください。';

    }

  } catch (
    error
  ) {

    console.error(
      'Multi-page OCR error:',
      error
    );


    status.style.color =
      '#b91c1c';

    status.textContent =
      error.message ||
      '複数画像の文字認識中にエラーが発生しました。';
  }
}

const assignmentMediaTypes = ['Youtube', 'Audio', 'Image'];

function toggleAssignmentMediaPanel(type) {
  const target = $('#assignment' + type + 'Panel');
  if (!target || !assignmentMediaTypes.includes(type)) return;
  const willOpen = target.classList.contains('hidden');

  // Keep only the selected panel visible, without clearing file inputs.
  for (const name of assignmentMediaTypes) {
    const panel = $('#assignment' + name + 'Panel');
    const button = $('#toggleAssignment' + name);
    const isOpen = name === type && willOpen;
    panel?.classList.toggle('hidden', !isOpen);
    if (!button) continue;
    button.classList.toggle('is-open', isOpen);
    button.setAttribute('aria-expanded', String(isOpen));
    button.style.borderColor = isOpen ? '#2563eb' : '';
    button.style.background = isOpen ? '#eff6ff' : '';
  }
}

// EVENTS
// COPEAK_DELIVERY_SAFETY_V1
$('#assignmentEditor')?.addEventListener('input', updateAssignmentDeliveryStatus);
$('#assignmentEditor')?.addEventListener('change', updateAssignmentDeliveryStatus);
const assignmentYoutubeUrlInput =
  $('#assignmentYoutubeUrl');


if (assignmentYoutubeUrlInput) {

  assignmentYoutubeUrlInput
    .addEventListener(
      'input',
      updateAssignmentYoutubePreview
    );

}

const assignmentYoutubeStartInput =
  $('#assignmentYoutubeStart');

const assignmentYoutubeEndInput =
  $('#assignmentYoutubeEnd');


function previewYoutubeClipIfReady() {

  const startValue =
    assignmentYoutubeStartInput
      ?.value
      ?.trim() ||
    '';

  const endValue =
    assignmentYoutubeEndInput
      ?.value
      ?.trim() ||
    '';


  if (
    !startValue ||
    !endValue
  ) {
    return;
  }


  previewAssignmentYoutubeClip();
}


[
  assignmentYoutubeStartInput,
  assignmentYoutubeEndInput
].forEach(
  input => {

    if (!input) {
      return;
    }


    input.addEventListener(
      'change',
      previewYoutubeClipIfReady
    );


    input.addEventListener(
      'keydown',
      event => {

        if (
          event.key !==
          'Enter'
        ) {
          return;
        }


        event.preventDefault();

        previewYoutubeClipIfReady();
      }
    );

  }
);


for (const type of assignmentMediaTypes) {
  const button = $('#toggleAssignment' + type);
  if (!button) continue;
  button.setAttribute('aria-controls', 'assignment' + type + 'Panel');
  button.onclick = () => toggleAssignmentMediaPanel(type);
}

$('#assignmentImage')
  ?.addEventListener(
    'change',
    event => {

      const file =
        event.target
          ?.files?.[0] ||
        null;


      try {

        validateAssignmentImage(
          file
        );

        updateAssignmentImagePreview(
          file
        );


        const status =
          $('#assignmentImageStatus');


        if (
          status &&
          file
        ) {

          status.style.color =
            '#15803d';

          status.textContent =
            `✓ 選択中: ${file.name}`;
        }

      } catch (
        error
      ) {

        event.target.value =
          '';

        resetAssignmentImagePreview();


        const status =
          $('#assignmentImageStatus');


        if (status) {

          status.style.color =
            '#b91c1c';

          status.textContent =
            error.message ||
            '画像を確認してください。';
        }
      }
    }
  );


$('#removeAssignmentImage')
  ?.addEventListener(
    'click',
    async () => {

      try {

        await removeAssignmentImage();

      } catch (
        error
      ) {

        console.error(
          error
        );


        await showInfoModal({

          badge:
            'Error',

          badgeType:
            'danger',

          title:
            '画像を削除できませんでした',

          message:
            error.message ||
            String(error)

        });
      }
    }
  );


$('#useOcrAsDialogue').onclick =
  () => {

    useAssignmentOcrAsDialogue();

  };



$('#useOcrAsText').onclick =
  () => {

    useAssignmentOcrAsText();

  };



$('#openAssignmentOcr').onclick =
  () => {

    $('#assignmentOcrPanel')
      .classList
      .toggle(
        'hidden'
      );

  };


$('#assignmentOcrImageInput').onchange =
  event => {

    const files =
      event.target
        ?.files ||
      [];


    setAssignmentOcrFiles(
      files
    );


    const firstFile =
      assignmentOcrFiles[0] ||
      null;


    handleAssignmentOcrImage(
      firstFile
    );


    updateAssignmentOcrOrderSummary();

  };


$('#assignmentOcrRun').onclick =
  async () => {

    if (
      assignmentOcrFiles.length === 0
    ) {
      return;
    }


    const button =
      $('#assignmentOcrRun');


    button.disabled =
      true;

    button.textContent =
      '🔍 読み取り中...';


    try {

      await recognizeAssignmentOcrFiles(
        assignmentOcrFiles
      );

    } finally {

      button.disabled =
        false;

      button.textContent =
        '🔍 この順番で読み取る';

    }

  };

$('#assignmentAudienceClass').onchange =
  () => {
    updateAssignmentAudienceUI();
  };


$('#assignmentAudienceTargeted').onchange =
  () => {
    updateAssignmentAudienceUI();
  };


$('#assignmentTargetList').onchange =
  event => {

    if (
      event.target
        ?.classList
        ?.contains(
          'assignment-target-student'
        )
    ) {

      updateAssignmentTargetSummary();
    }
  };


// ==========================================

$('#newAssignment').onclick =
  openAssignmentEditor;


$('#cancelAssignment').onclick =
  closeAssignmentEditor;


$('#publishAssignment').onclick =
  () =>
    saveAssignment();

$('#suggestAssignmentScoreExclusions').onclick = () => {
  const dialogue = $('#assignmentLessonType')?.value === 'dialogue';
  const text = dialogue
    ? getAssignmentDialogueFromForm().map(item => item.text || '').join(' ')
    : ($('#assignmentText')?.value || '');
  const field = $('#assignmentScoreExclusions');
  const api = globalThis.CopeakScoreExclusions;
  const current=api.parseList(field.value);
  const candidates=api.suggestNames(text);
  const available=Math.max(0,api.MAX_PHRASES-current.length);
  const added=api.parseList([...current,...candidates]).slice(current.length,current.length+available);
  if(added.length){
    field.value=current.concat(added).join('\n');
    field.dispatchEvent(new Event('input',{bubbles:true}));
  }
  let report=document.getElementById('nameReport');
  if(!report){report=document.createElement('div');report.id='nameReport';report.setAttribute('role','status');field.before(report)}
  report.textContent=!text.trim()?'先に英文を入力してください。':!available?'上限の20件です。':added.length?added.length+'件を追加しました。採点に含める語は削除してください。':candidates.length?'候補は入力済みです。':'候補は見つかりませんでした。必要な語句を直接入力できます。';
};

$('#assignmentLessonType').onchange = () => {
  const mode = $('#assignmentLessonType').value;
  $('#assignmentTextEditor').classList.toggle('hidden', mode !== 'text');
  $('#assignmentDialogueEditor').classList.toggle('hidden', mode !== 'dialogue');
  $('#assignmentStudentInputEditor').classList.toggle('hidden', mode !== 'student_input');
  $('#assignmentOcrImport').classList.toggle('hidden', mode === 'student_input');
  if (mode === 'student_input' && $('#assignmentPracticeMode').value === 'shadowing') { $('#assignmentPracticeMode').value = 'free'; updateAssignmentPracticeModeState(); }
  window.CopeakSelfIntro?.syncLessonType();
  updateAssignmentDeliveryStatus();
};

// The defer script is available by the time this teacher module runs.
window.CopeakSelfIntro?.mount();

$('#addAssignmentDialogueLine').onclick =
  () => {

    const container =
      $('#assignmentDialogueLines');

    const template =
      container.querySelector(
        '.assignment-dialogue-line'
      );

    if (!template) {
      return;
    }

    const newLine =
      template.cloneNode(true);

    const speaker =
      newLine.querySelector(
        '.assignment-dialogue-speaker'
      );

    const dialogueText =
      newLine.querySelector(
        '.assignment-dialogue-text'
      );

    if (speaker) {
      speaker.value = '';
    }

    if (dialogueText) {
      dialogueText.value = '';
    }

    const removeWrap =
      document.createElement(
        'div'
      );

    removeWrap.style.cssText =
      'margin-top:8px;text-align:right';

    const removeButton =
      document.createElement(
        'button'
      );

    removeButton.type =
      'button';

    removeButton.className =
      'btn btn-sm btn-light assignment-dialogue-remove';

    removeButton.textContent =
      '× Remove';

    removeButton.onclick =
      () => {

        newLine.remove();

      };

    removeWrap.appendChild(
      removeButton
    );

    newLine.appendChild(
      removeWrap
    );

    container.appendChild(
      newLine
    );

    if (speaker) {
      speaker.focus();
    }

  };

// REMOVE AUDIO BUTTON EVENT
$('#removeAssignmentAudio')
  ?.addEventListener(
    'click',
    async () => {

      try {

        await removeAssignmentAudio();

      } catch (error) {

        console.error(error);

        await showInfoModal({

          badge:
            'Error',

          badgeType:
            'danger',

          title:
            'MP3を削除できませんでした',

          message:
            error.message ||
            String(error)

        });
      }
    }
  );

$('#assignmentPassEnabled')
  ?.addEventListener(
    'change',
    updateAssignmentPassCriteriaState
  );

// ==========================================
// PRACTICE MODE CHANGE EVENT
// ==========================================

$('#assignmentPracticeMode')
  ?.addEventListener(
    'change',
    () => {

      const mode =
        $('#assignmentPracticeMode')
          ?.value ||
        'free';


      // 指定モードを選んだら
      // 初期状態ではMode LockをON
      if (
        mode !== 'free'
      ) {

        const lock =
          $('#assignmentModeLocked');


        if (lock) {

          lock.checked =
            true;
        }
      }


      updateAssignmentPracticeModeState();
    }
  );

// ==========================================
// CROSS-POSTING CLASS CHANGE EVENT
// ==========================================

$('#assignmentClassList')
  ?.addEventListener(
    'change',
    event => {

      if (
        event.target
          ?.classList
          ?.contains(
            'assignment-class-target'
          )
      ) {

        updateAssignmentClassSummary();
      }
    }
  );

$('#assignmentEditorSubmissionStatus')?.addEventListener('click', () => {
  const assignment = assignments.find(item => item.id === editingAssignmentId);
  if (assignment) openSubmissionStatus(assignment);
});

$('#assignmentRelease').onchange =
  updateDueDate;


// Filter/search/sort operate on teacher display only, never student data.
document.querySelectorAll('[data-assignment-filter]').forEach(tab => {
  tab.addEventListener('click', () => {
    const next = normalizeAssignmentFilter(tab.dataset.assignmentFilter);
    assignmentFilter = next;
    // Ending is folded by default; explicit All/Ended selection reveals its cards.
    assignmentCollapseStore.set(selectedClass?.id, '__group_ended', next === 'active');
    if (next === 'ended') assignmentCollapseStore.set(selectedClass?.id, '__group_active', true);
    else assignmentCollapseStore.set(selectedClass?.id, '__group_active', false);
    renderAssignmentManager();
  });
});
$('#assignmentListSearch')?.addEventListener('input', event => {
  assignmentSearch = event.target.value || '';
  assignmentSearchGroupState = { active: false, ended: false };
  renderAssignmentManager();
});
$('#assignmentListSort')?.addEventListener('change', event => {
  assignmentSort = normalizeAssignmentSort(event.target.value);
  renderAssignmentManager();
});

// Native details supports keyboard and touch; only one overflow menu stays open.
const assignmentManagerRoot = $('#assignmentManagementList');
function closeAssignmentMenus(except = null) {
  assignmentManagerRoot?.querySelectorAll('.ta-more[open]').forEach(menu => {
    if (menu !== except) menu.open = false;
  });
}
assignmentManagerRoot?.addEventListener('toggle', event => {
  if (event.target.matches?.('.ta-more') && event.target.open) closeAssignmentMenus(event.target);
}, true);
document.addEventListener('click', event => {
  if (!event.target.closest?.('.ta-more')) closeAssignmentMenus();
});
assignmentManagerRoot?.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const menu = event.target.closest?.('.ta-more[open]');
  if (menu) { menu.open = false; menu.querySelector('summary')?.focus(); event.stopPropagation(); }
});

  $('#assignmentManagementList')
  ?.addEventListener(
    'click',
    async event => {
      const groupToggle = event.target.closest?.('[data-assignment-group-toggle]');
      if (groupToggle) {
        const group = groupToggle.dataset.assignmentGroupToggle;
        if (group !== 'ended' && group !== 'active') return;
        const preferences = assignmentCollapseStore.read(selectedClass?.id);
        if (assignmentSearch.trim()) {
          assignmentSearchGroupState[group] = !assignmentSearchGroupState[group];
        } else {
          const wasCollapsed = isAssignmentGroupCollapsed(group, preferences);
          assignmentCollapseStore.set(selectedClass?.id, '__group_' + group, !wasCollapsed);
        }
        renderAssignmentManager();
        assignmentManagerRoot?.querySelector('[data-assignment-group-toggle="' + group + '"]')
          ?.focus({ preventScroll: true });
        return;
      }

      const button =
        event.target.closest(
          '[data-assignment-action]'
        );


      if (!button) {
        return;
      }


      const assignment =
        assignments.find(
          item =>
            item.id ===
            button.dataset.assignmentId
        );


      if (!assignment) {
        return;
      }


      const action =
        button.dataset.assignmentAction;
      const overflow = button.closest('.ta-more');
      if (overflow) { overflow.open = false; overflow.querySelector('summary')?.focus(); }


      try {

        if (action === 'submissions') {
          openSubmissionStatus(assignment);
        } else if (action === 'practice') {
          await openTeacherReadingPractice(assignment);

        } else if (action === 'deadline') {
          openDeadlineNotice({
            assignment,
            className: selectedClass?.name || '',
            number: assignment.audience_type === 'targeted'
              ? '自習教材'
              : ('No. ' + (assignmentNumber(assignment) || assignment.week_no || ''))
          });

        } else if (
          action ===
          'edit'
        ) {

          editAssignment(
            assignment
          );

        } else if (action === 'move-up' || action === 'move-down') {
          await moveAssignmentDisplayOrder(
            assignment.id,
            action === 'move-up' ? -1 : 1
          );

        } else if (
          action ===
          'toggle'
        ) {

          await toggleAssignmentPublish(
            assignment
          );

        } else if (
          action ===
          'duplicate'
        ) {

          await duplicateAssignment(
            assignment
          );

        } else if (
          action ===
          'delete'
        ) {

          await deleteAssignment(
            assignment
          );
        }


      } catch (
        error
      ) {

        console.error(
          error
        );


        await showInfoModal({

  badge:
    'Error',

  badgeType:
    'danger',

  title:
    '処理を完了できませんでした',

  message:
    error.message ||
    String(error)

});
      }
    }
  );


/**
 * Class-specific, teacher-owned guidance settings.
 * Saves only class metadata; grading/assignment records remain unchanged.
 */
function renderLearningNoticeSettings() {
  const select = $('#teacherLearningNoticeMode');
  const save = $('#saveTeacherLearningNoticeMode');
  const description = $('#teacherLearningNoticeDescription');
  const feedback = $('#teacherLearningNoticeFeedback');
  if (!select || !save || !description || !feedback) return;
  const mode = normalizeLearningNoticeMode(selectedClass?.learning_notice_mode);
  select.value = mode;
  description.textContent = LEARNING_NOTICE_MODES[mode].description;
  const canEdit = Boolean(selectedClass && (ctx?.demo || selectedClass.teacher_id === ctx?.user?.id));
  select.disabled = !canEdit;
  save.disabled = !canEdit;
  feedback.textContent = canEdit ? '' : 'このクラスの管理担当の先生のみ変更できます。';
}

$('#teacherLearningNoticeMode')?.addEventListener('change', event => {
  const mode = normalizeLearningNoticeMode(event.target.value);
  $('#teacherLearningNoticeDescription').textContent = LEARNING_NOTICE_MODES[mode].description;
  $('#teacherLearningNoticeFeedback').textContent =
    mode === normalizeLearningNoticeMode(selectedClass?.learning_notice_mode)
      ? '' : '未保存の変更があります。「設定を保存」を押してください。';
});

$('#saveTeacherLearningNoticeMode')?.addEventListener('click', async event => {
  const select = $('#teacherLearningNoticeMode');
  const feedback = $('#teacherLearningNoticeFeedback');
  const button = event.currentTarget;
  const classId = selectedClass?.id;
  if (!classId || !select) return;
  const mode = normalizeLearningNoticeMode(select.value);
  if (!ctx?.demo && selectedClass?.teacher_id !== ctx?.user?.id) {
    feedback.textContent = 'このクラスの管理担当の先生のみ変更できます。';
    return;
  }
  button.disabled = true;
  feedback.textContent = '保存しています…';
  try {
    if (!ctx.demo) {
      const { data, error } = await getClient('teacher')
        .from('classes')
        .update({ learning_notice_mode: mode })
        .eq('id', classId)
        .eq('teacher_id', ctx.user.id)
        .select('id,learning_notice_mode')
        .single();
      if (error) throw error;
      if (data?.id !== classId) throw new Error('クラス設定の保存を確認できませんでした。');
    }
    const target = classes.find(item => item.id === classId);
    if (target) target.learning_notice_mode = mode;
    if (selectedClass?.id === classId) selectedClass.learning_notice_mode = mode;
    feedback.textContent = ctx.demo
      ? 'デモ画面の一時設定です。本番データは変更されません。'
      : '保存しました。次回の生徒画面の読み込みから反映されます。';
  } catch (error) {
    console.error('[Classroom] Learning guidance setting save failed:', error);
    feedback.textContent = '保存できませんでした。データベース更新の適用状況と操作権限を確認してください。';
  } finally {
    button.disabled = false;
  }
});

// ==========================================
// START
// ==========================================

(async () => {

  ctx =
    await requireUser(
      'teacher'
    );


  if (
    !ctx
  ) {

    return;
  }


  $('#userName').textContent =
    ctx.profile
      ?.display_name ||
    'Teacher';

  
  if (
    ctx.demo
  ) {

    classes = [
      {
        id:
          'demo-class',

        name:
          '3年2組 English Course',

        class_code:
          'AG32EN'
      }
    ];


    selectedClass =
      classes[0];


    students =
      demoStudents;


    assignments =
      demoAssignments();


    submissions =
      demoSubmissions();


    $('#demoBanner')
      .classList
      .remove(
        'hidden'
      );


    render();


    return;
  }


  await loadPlatformAdminAccess();

  if (
    await loadLive()
  ) {

    render();
  }

})()
.catch(
  async error => {

    console.error(
      error
    );


    await showInfoModal({

      badge:
        'Error',

      badgeType:
        'danger',

      title:
        'Teacher Dashboardを読み込めませんでした',

      message:
        error.message ||
        String(error)

    });
  }
);
