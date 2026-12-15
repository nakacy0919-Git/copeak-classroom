import { fetchClassroomSnapshot } from './classroom-snapshot.mjs';
import { recognizePrintedEnglish } from './student-printed-ocr.mjs?v=20261209';
import { renderParagraphs, wordCount } from './writing-paragraphs.mjs?v=20261209-marks';
import { reportClassroomDiagnostic, flushClassroomDiagnostics } from './classroom-diagnostics.js';
import './scoring-exclusions.js';
import { reviewDeliveryUrl } from './launch-safety.js';
import { assignmentNumber, assignmentLabel } from './assignment-labels.mjs';
import { evaluatePassCriteria, buildPassingAttemptMap } from './pass-criteria.mjs';
import { assignmentProgressStatus } from './assignment-progress.mjs';
import { summarizeLearningHealth } from './student-learning-health.mjs?v=20261119-modes';
import { bestMetricMap, effectiveMetric, countAttempts, summarizeScores } from './shared-gradebook.mjs?v=20261117';
import { sortClassAssignments } from './assignment-order.mjs';
import { getAssignmentAudioState } from './assignment-audio-state.mjs';
import { createSyncLaunchManager } from './direct-sync-launch.js';
import {
  requireUser,
  getClient,
  signOut,
  pct
} from './supabase.js';

import {
  demoAssignments,
  demoSubmissions
} from './data.js';

const $ = selector => document.querySelector(selector);

let ctx;
let assignments = [];
let submissions = [];
let manualScores = [];
let preservedPasses = [];
let currentClass = null;

let assignmentReadingRankings = [];

let activeReadingRankAssignmentId =
  null;

let activeAssignmentFilter = 'all';

let activeLanguage =
  localStorage.getItem(
    'copeak-classroom-student-language'
  ) || 'ja';

// Best-effort diagnostics are independent of result saving and scoring.
window.addEventListener('online', () => {
  if (ctx && !ctx.demo) void flushClassroomDiagnostics(getClient('student'), ctx.user.id);
});
window.addEventListener('pageshow', event => {
  if (ctx && !ctx.demo) {
    void flushClassroomDiagnostics(getClient('student'), ctx.user.id);
    // Safari/back-forward cache restores the previous DOM without running loadLive.
    // Re-read class metadata and assignments before displaying restored cards.
    if (event.persisted) void loadLive().then(render).catch(error => console.warn('[Classroom] restore refresh failed', error));
  }
});
function reportFailure(assignmentId, code, error) {
  try {
    const reason = !navigator.onLine ? 'offline' : error?.code === '42501' ? 'permission'
      : error?.code === '23505' ? 'duplicate' : error?.code === '22023' ? 'invalid_data' : 'unknown';
    if (ctx && !ctx.demo) reportClassroomDiagnostic(getClient('student'), ctx.user.id, assignmentId, code, reason);
  } catch { /* Diagnostic reporting must not affect launching or saving results. */ }
}

const processedResultIds = new Set();
const savingAssignments = new Set();
let directSyncLaunchManager;

function getDirectSyncLaunchManager() {
  if (!directSyncLaunchManager) {
    directSyncLaunchManager = createSyncLaunchManager({
      client: getClient('student'),
      studentId: ctx.user.id,
      copeakOrigin: new URL(window.COPEAK_CONFIG.copeakBaseUrl).origin,
      onSynced: async () => {
        // Direct Sync already saved the result; only refresh the dashboard.
        await loadLive();
        render();
      }
    });
  }
  return directSyncLaunchManager;
}

$('#signOut').onclick = signOut;


// ==========================================
// LANGUAGE
// ==========================================

const TEXT = {

  ja: {

    studentDashboard:
      '生徒ダッシュボード',

    signOut:
      'ログアウト',

    joinClassEyebrow:
      'クラスに参加',

    joinClassTitle:
      'クラスに参加',

    joinClassInstruction:
      '先生から受け取ったClass Code・Student No.・Join PINを入力してください。',

    classCode:
      'Class Code',

    studentNumber:
      '出席番号',

    joinPin:
      'Join PIN',

    joinClassButton:
      'クラスに参加',

    joinClassNote:
      '初回だけ入力します。参加後は自分の課題・締切・結果が自動表示されます。',

    learningProgressTitle:
      '学習の進み具合',

    learningProgressLead:
      '音読課題の進み具合を確認できます。',

    progress:
      '進捗',

    nextAssignment:
      '次の課題',

    timeRemaining:
      '残り時間',

    completed:
      '完了した課題',

    averageAccuracy:
      '平均正確率',

    bestWpm:
      '最高WPM',

    assignmentListEyebrow:
      '音読課題',

    assignmentListTitle:
      '課題一覧',

    filterAll:
      'すべて',

    filterTodo:
      '未完了',

    filterCompleted:
      '完了',

    filterUpcoming:
      '公開前',

    statusUpcoming:
      '公開前',

    statusClosed:
      '締切終了',

    statusDone:
      '✓ 完了',

    statusTodo:
      '● 未完了',

    deadline:
      '締切',

    opens:
      '公開',

    startsIn:
      '公開まで',

    closed:
      '締切終了',

    startCopeak:
      'Copeakで始める →',

    practiceAgain:
      'Copeakでもう一度練習',

    notOpen:
      'まだ開始できません',

    allCompleted:
      'すべての課題が完了しました！',

    greatWork:
      'よく頑張りました。',

    noAssignments:
      '表示する課題がありません。',

    noFilteredAssignments:
      'この条件に当てはまる課題はありません。',

    scoreAccuracy:
      '正確率',

    comprehension:
      '音読パフォーマンス',

    demoBanner:
      'デモモード：TEST Submitを押すと提出済みに変わります。',

    alertNotOpen:
      'この課題はまだ公開時刻になっていません。',

    alertClosed:
      'この課題の提出期限は終了しました。',

    alertNoLesson:
      'この課題には音読教材が登録されていません。先生に確認してください。',

    alertPopup:
      'Copeakを開けませんでした。ブラウザのポップアップ設定を確認してください。',

    alertSaveClosed:
      '提出期限を過ぎたため、今回の結果はClassroomには保存されませんでした。',

    joinCodeRequired:
      'Class Codeを入力してください。',

    joinRosterRequired:
      '出席番号とJoin PINの両方を入力してください。',

    submitComplete:
      '提出完了！',

    saveFailed:
      '成績の保存に失敗しました'
  },


  en: {

    studentDashboard:
      'Student Dashboard',

    signOut:
      'Sign out',

    joinClassEyebrow:
      'JOIN A CLASS',

    joinClassTitle:
      'Join a Class',

    joinClassInstruction:
      'Enter the Class Code, Student No., and Join PIN given by your teacher.',

    classCode:
      'Class Code',

    studentNumber:
      'Student No.',

    joinPin:
      'Join PIN',

    joinClassButton:
      'Join Class',

    joinClassNote:
      'You only need to enter these details the first time. Your assignments, deadlines, and results will then appear automatically.',

    learningProgressTitle:
      'Your Progress',

    learningProgressLead:
      'See how many reading assignments you have completed.',

    progress:
      'Progress',

    nextAssignment:
      'Next Assignment',

    timeRemaining:
      'Time Remaining',

    completed:
      'Completed',

    averageAccuracy:
      'Average Accuracy',

    bestWpm:
      'Best WPM',

    assignmentListEyebrow:
      'YOUR ASSIGNMENTS',

    assignmentListTitle:
      'Assignments',

    filterAll:
      'All',

    filterTodo:
      'To Do',

    filterCompleted:
      'Completed',

    filterUpcoming:
      'Upcoming',

    statusUpcoming:
      'Not Open Yet',

    statusClosed:
      'Closed',

    statusDone:
      '✓ Completed',

    statusTodo:
      '● Not Completed',

    deadline:
      'Deadline',

    opens:
      'Opens',

    startsIn:
      'Opens in',

    closed:
      'Closed',

    startCopeak:
      'Start Copeak →',

    practiceAgain:
      'Practice Again in Copeak',

    notOpen:
      'Not Open Yet',

    allCompleted:
      'All assignments completed!',

    greatWork:
      'Great work.',

    noAssignments:
      'There are no assignments to display.',

    noFilteredAssignments:
      'No assignments match this filter.',

    scoreAccuracy:
      'Accuracy',

    comprehension:
      'Reading Performance',

    demoBanner:
      'Demo mode: press TEST Submit to mark an assignment as submitted.',

    alertNotOpen:
      'This assignment is not open yet.',

    alertClosed:
      'The deadline for this assignment has passed.',

    alertNoLesson:
      'No reading text is registered for this assignment. Please ask your teacher.',

    alertPopup:
      'Copeak could not be opened. Please check your browser pop-up settings.',

    alertSaveClosed:
      'The deadline has passed, so this result was not saved to Classroom.',

    joinCodeRequired:
      'Please enter the Class Code.',

    joinRosterRequired:
      'Please enter both Student No. and Join PIN.',

    submitComplete:
      'Submitted!',

    saveFailed:
      'Failed to save the result'
  }
};


function t(
  key
) {

  return (
    TEXT[
      activeLanguage
    ]?.[
      key
    ] ||
    TEXT.ja[
      key
    ] ||
    key
  );
}


// ==========================================
// STATIC LANGUAGE
// ==========================================

function applyStaticLanguage() {

  document.documentElement.lang =
    activeLanguage ===
      'ja'
      ? 'ja'
      : 'en';


  document
    .querySelectorAll(
      '[data-i18n]'
    )
    .forEach(
      element => {

        const key =
          element.dataset.i18n;


        if (
          key &&
          TEXT[
            activeLanguage
          ]?.[
            key
          ]
        ) {

          element.textContent =
            TEXT[
              activeLanguage
            ][
              key
            ];
        }
      }
    );


  document
    .querySelectorAll(
      '[data-lang]'
    )
    .forEach(
      button => {

        const active =
          button.dataset.lang ===
          activeLanguage;


        button.classList.toggle(
          'active',
          active
        );


        button.setAttribute(
          'aria-pressed',
          active
            ? 'true'
            : 'false'
        );
      }
    );


  const demoBanner =
    $('#demoBanner');


  if (
    demoBanner &&
    !demoBanner.classList.contains(
      'hidden'
    )
  ) {

    demoBanner.textContent =
      t(
        'demoBanner'
      );
  }
}


// ==========================================
// CHANGE LANGUAGE
// ==========================================

function setLanguage(
  language
) {

  if (
    language !==
      'ja' &&
    language !==
      'en'
  ) {

    return;
  }


  activeLanguage =
    language;


  localStorage.setItem(
    'copeak-classroom-student-language',
    language
  );


  applyStaticLanguage();


  if (
    ctx
  ) {

    render();
  }
}


document
  .querySelectorAll(
    '[data-lang]'
  )
  .forEach(
    button => {

      button.addEventListener(
        'click',
        () => {

          setLanguage(
            button.dataset.lang
          );
        }
      );
    }
  );


// ==========================================
// DATE / DEADLINE
// ==========================================

function validTime(
  value
) {

  const time =
    new Date(
      value
    ).getTime();


  return Number.isFinite(
    time
  )
    ? time
    : null;
}


// ==========================================
// DATE FORMAT
// ==========================================

function formatDateTime(
  value
) {

  const time =
    validTime(
      value
    );


  if (
    time === null
  ) {

    return '—';
  }


  const date =
    new Date(
      time
    );


  if (
    activeLanguage ===
      'ja'
  ) {

    const month =
      date.getMonth() +
      1;


    const day =
      date.getDate();


    const hour =
      String(
        date.getHours()
      ).padStart(
        2,
        '0'
      );


    const minute =
      String(
        date.getMinutes()
      ).padStart(
        2,
        '0'
      );


    return (
      `${month}月${day}日 ` +
      `${hour}:${minute}`
    );
  }


  return new Intl
    .DateTimeFormat(
      'en-US',
      {
        month:
          'short',

        day:
          'numeric',

        hour:
          '2-digit',

        minute:
          '2-digit',

        hour12:
          false
      }
    )
    .format(
      date
    );
}


// ==========================================
// COUNTDOWN PARTS
// ==========================================

function countdownParts(
  milliseconds
) {

  const totalSeconds =
    Math.max(
      0,
      Math.floor(
        milliseconds /
        1000
      )
    );


  return {

    days:
      Math.floor(
        totalSeconds /
        86400
      ),

    hours:
      Math.floor(
        (
          totalSeconds %
          86400
        ) /
        3600
      ),

    minutes:
      Math.floor(
        (
          totalSeconds %
          3600
        ) /
        60
      ),

    seconds:
      totalSeconds %
      60
  };
}


// ==========================================
// HUMAN COUNTDOWN
// ==========================================

function formatHumanCountdown(
  milliseconds
) {

  const {
    days,
    hours,
    minutes,
    seconds
  } =
    countdownParts(
      milliseconds
    );


  if (
    activeLanguage ===
      'ja'
  ) {

    if (
      days >
      0
    ) {

      return (
        `あと ${days}日 ` +
        `${hours}時間`
      );
    }


    if (
      hours >
      0
    ) {

      return (
        `あと ${hours}時間 ` +
        `${minutes}分`
      );
    }


    return (
      `あと ${minutes}分 ` +
      `${seconds}秒`
    );
  }


  if (
    days >
    0
  ) {

    return (
      `${days}d ` +
      `${hours}h`
    );
  }


  if (
    hours >
    0
  ) {

    return (
      `${hours}h ` +
      `${minutes}m`
    );
  }


  return (
    `${minutes}m ` +
    `${seconds}s`
  );
}


// ==========================================
// DEADLINE INFO
// ==========================================

function deadlineInfo(
  assignment
) {

  const now =
    Date.now();


  const release =
    validTime(
      assignment.release_at
    );


  const due =
    validTime(
      assignment.due_at
    );


  if (
    release === null ||
    due === null
  ) {

    return {

      state:
        'unknown',

      className:
        'normal',

      countdown:
        '—',

      percent:
        0,

      dateText:
        '—'
    };
  }


  // ========================================
  // NOT OPEN
  // ========================================

  if (
    now <
      release
  ) {

    return {

      state:
        'upcoming',

      className:
        'upcoming',

      countdown:
        `${t(
          'startsIn'
        )} ${formatHumanCountdown(
          release -
          now
        )}`,

      percent:
        100,

      dateText:
        `${t(
          'opens'
        )}：${formatDateTime(
          assignment.release_at
        )}`
    };
  }


  // ========================================
  // CLOSED
  // ========================================

  if (
    now >=
      due
  ) {

    return {

      state:
        'closed',

      className:
        'closed',

      countdown:
        t(
          'closed'
        ),

      percent:
        0,

      dateText:
        `${t(
          'deadline'
        )}：${formatDateTime(
          assignment.due_at
        )}`
    };
  }


  // ========================================
  // OPEN
  // ========================================

  const total =
    Math.max(
      1,
      due -
      release
    );


  const remaining =
    due -
    now;


  const percent =
    Math.max(
      0,
      Math.min(
        100,
        Math.round(
          remaining /
          total *
          100
        )
      )
    );


  let className =
    'normal';


  // 1時間以内
  if (
    remaining <=
      60 *
      60 *
      1000
  ) {

    className =
      'danger';
  }

  // 24時間以内
  else if (
    remaining <=
      24 *
      60 *
      60 *
      1000
  ) {

    className =
      'warning';
  }


  return {

    state:
      'open',

    className,

    countdown:
      formatHumanCountdown(
        remaining
      ),

    percent,

    dateText:
      `${t(
        'deadline'
      )}：${formatDateTime(
        assignment.due_at
      )}`
  };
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
      (
        a,
        b
      ) =>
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
          row.assignment_id,
          row
        );
      }
    );


  return map;
}


// ==========================================
// ASSIGNMENT STATUS
// ==========================================

function bestStudentMetricMap(rows, metric) { return bestMetricMap(rows, metric, row => row.assignment_id); }

function studentManualScoreMap(
  rows
) {

  const map =
    new Map();


  rows.forEach(
    row => {

      map.set(
        row.assignment_id,
        row
      );

    }
  );


  return map;
}


function studentEffectiveMetric(manualRow, automaticRow, metric) { return effectiveMetric(manualRow, automaticRow, metric); }

function studentPassState(assignment, maps) {
  const base = evaluatePassCriteria(assignment, null, null);
  const manualRow = maps.manual.get(assignment.id);
  const accuracy = studentEffectiveMetric(manualRow, maps.accuracy.get(assignment.id), 'accuracy');
  const wpm = studentEffectiveMetric(manualRow, maps.wpm.get(assignment.id), 'wpm');
  const comprehension = studentEffectiveMetric(manualRow, maps.comprehension.get(assignment.id), 'comprehension');
  const passRecord = maps.passingAttempts.get(`${ctx.user.id}|${assignment.id}`);
  const legacyPassed = Boolean(passRecord?.legacy_pass);
  return {
    configured: base.configured || legacyPassed,
    passed: legacyPassed || (base.configured && Boolean(passRecord)),
    legacyPassed,
    hasScore: accuracy !== null || wpm !== null || comprehension !== null,
    accuracy, wpm, comprehension,
    reads: maps.attempts.get(assignment.id) || 0,
    targets: { ...base.targets, comprehension: null }
  };
}

function studentGaugeMetricHtml({
  label,
  current,
  target,
  unit = '',
  maximum = 100
}) {

  if (
    target === null ||
    target === undefined
  ) {
    return '';
  }


  const safeMaximum =
    Math.max(
      1,
      Number(maximum) ||
      100
    );


  const currentNumber =
    current === null ||
    current === undefined

      ? null

      : Number(current);


  const targetNumber =
    Number(target);


  const currentPosition =
    currentNumber === null ||
    !Number.isFinite(
      currentNumber
    )

      ? 0

      : Math.max(
          0,
          Math.min(
            100,
            currentNumber /
            safeMaximum *
            100
          )
        );


  const targetPosition =
    Math.max(
      0,
      Math.min(
        100,
        targetNumber /
        safeMaximum *
        100
      )
    );


  const reached =
    currentNumber !== null &&
    Number.isFinite(
      currentNumber
    ) &&
    currentNumber >=
      targetNumber;


  const gap =
    currentNumber === null ||
    !Number.isFinite(
      currentNumber
    )

      ? targetNumber

      : Math.max(
          0,
          targetNumber -
          currentNumber
        );


  const formatValue =
    value =>
      Math.round(
        Number(value) ||
        0
      );


  let gapText;


  if (
    currentNumber === null ||
    !Number.isFinite(
      currentNumber
    )
  ) {

    gapText =
      activeLanguage === 'ja'

        ? `目標 ${formatValue(
            targetNumber
          )}${unit}`

        : `Goal ${formatValue(
            targetNumber
          )}${unit}`;
  }

  else if (reached) {

    gapText =
      activeLanguage === 'ja'
        ? '✓ 達成'
        : '✓ Reached';
  }

  else {

    gapText =
      activeLanguage === 'ja'

        ? `あと ${formatValue(
            gap
          )}${unit}`

        : `${formatValue(
            gap
          )}${unit} to go`;
  }


  const goalText =
    activeLanguage === 'ja'

      ? `合格 ${formatValue(
          targetNumber
        )}${unit}`

      : `Goal ${formatValue(
          targetNumber
        )}${unit}`;


  const currentText =
    currentNumber === null ||
    !Number.isFinite(
      currentNumber
    )

      ? '—'

      : `${formatValue(
          currentNumber
        )}${unit}`;


  return `
    <div
      class="student-gauge-card ${
        reached
          ? 'reached'
          : 'not-reached'
      }">

      <div class="student-gauge-head">

        <span class="student-gauge-label">
          ${escapeHtml(
            label
          )}
        </span>


        <strong class="student-gauge-value">
          ${escapeHtml(
            currentText
          )}
        </strong>

      </div>


      <div class="student-gauge-sub">

        <span class="student-gauge-goal-text">
          ${escapeHtml(
            goalText
          )}
        </span>

        <span
          class="student-gauge-gap ${
            reached
              ? 'reached'
              : ''
          }">

          ${escapeHtml(
            gapText
          )}

        </span>

      </div>


      <div
        class="student-gauge-track"
        style="
          --current:${currentPosition}%;
          --goal:${targetPosition}%;
        ">

        <div class="student-gauge-fill">
        </div>


        <div
          class="student-gauge-goal-line"
          title="${escapeHtml(
            goalText
          )}">

          <span>
            ${
              activeLanguage === 'ja'
                ? '合格'
                : 'GOAL'
            }
          </span>

        </div>

      </div>

    </div>
  `;
}


function studentPassPanelHtml(
  state
) {

  if (
    !state.configured
  ) {
    return '';
  }


  const accuracyGauge =
    state.targets.accuracy !== null

      ? studentGaugeMetricHtml({

          label:
            'Accuracy',

          current:
            state.accuracy,

          target:
            state.targets.accuracy,

          unit:
            '%',

          maximum:
            100
        })

      : '';


  const wpmMaximum =
    state.targets.wpm !== null

      ? Math.max(
          120,
          state.targets.wpm *
            1.25,
          (
            state.wpm ||
            0
          ) *
            1.1
        )

      : 120;


  const wpmGauge =
    state.targets.wpm !== null

      ? studentGaugeMetricHtml({

          label:
            'WPM',

          current:
            state.wpm,

          target:
            state.targets.wpm,

          unit:
            '',

          maximum:
            wpmMaximum
        })

      : '';


  let statusText;


  if (state.passed) {

    statusText =
      state.legacyPassed
        ? (activeLanguage === 'ja' ? '✓ 合格（旧基準・完了）' : '✓ PASS (previous rule)')
        : (activeLanguage === 'ja' ? '✓ 合格' : '✓ PASS');
  }

  else if (state.hasScore) {

    statusText =
      activeLanguage === 'ja'
        ? '未合格・再挑戦'
        : 'Not Passed';
  }

  else {

    statusText =
      activeLanguage === 'ja'
        ? '未挑戦'
        : 'Not Attempted';
  }


  return `
    <div
      class="student-pass-panel ${
        state.passed
          ? 'passed'
          : state.hasScore
            ? 'pending'
            : 'waiting'
      }">

      <div class="student-pass-head">

        <div>

          <div class="student-pass-title">
            🎯 ${
              activeLanguage === 'ja'
                ? '合格基準'
                : 'Pass Criteria'
            }
          </div>

          <div class="student-pass-guide">

            ${
              activeLanguage === 'ja'

                ? (state.legacyPassed
                    ? '以前の合格は保護されています。この課題は完了済みです。'
                    : state.targets.accuracy !== null && state.targets.wpm !== null
                    ? '表示値はそれぞれの最高記録です。合格には1回の音読でAccuracyとWPMを同時に達成してください。'
                    : '表示値は最高記録です。1回の音読で設定基準を達成すると合格です。')

                : (state.legacyPassed
                    ? 'Your previous PASS is preserved. This assignment is complete.'
                    : state.targets.accuracy !== null && state.targets.wpm !== null
                    ? 'Values are separate personal bests. Meet BOTH targets in one reading to PASS.'
                    : 'Values show personal bests. Meet the target in one reading to PASS.')
            }

          </div>

        </div>


        <div
          class="student-pass-status ${
            state.passed
              ? 'passed'
              : state.hasScore
                ? 'pending'
                : 'waiting'
          }">

          ${escapeHtml(
            statusText
          )}

        </div>

      </div>


      <div class="student-pass-gauges">

        ${accuracyGauge}

        ${wpmGauge}


      </div>

    </div>
  `;
}

function assignmentStatus(
  assignment,
  submission,
  progressState = null,
  passState = null
) {

  const now =
    Date.now();


  const release =
    validTime(
      assignment.release_at
    );


  const due =
    validTime(
      assignment.due_at
    );


  // A submission is not enough for PASS when targets are configured.
  const progress = progressState ||
    assignmentProgressStatus({ configured: false }, Boolean(submission));

  if (progress.key === 'passed') {
    return { key: 'done', label: passState?.legacyPassed
      ? (activeLanguage === 'ja' ? '✓ 合格済み（旧基準）' : '✓ PASS (previous rule)')
      : (activeLanguage === 'ja' ? '✓ 合格済み' : '✓ PASS') };
  }
  if (progress.key === 'submitted') {
    return {
      key: 'done',
      label: activeLanguage === 'ja' ? '提出済み（基準未設定）' : 'Submitted (no pass criteria)'
    };
  }
  if (progress.key === 'attempted') {
    return {
      key: 'attempted',
      label: activeLanguage === 'ja' ? '挑戦済み・未合格' : 'Attempted · Not Yet Passed'
    };
  }

  // ========================================
  // UPCOMING
  // ========================================

  if (
    release !==
      null &&
    now <
      release
  ) {

    return {

      key:
        'upcoming',

      label:
        t(
          'statusUpcoming'
        )
    };
  }


  // ========================================
  // LATE / CLOSED
  // ========================================

  if (
    due !==
      null &&
    now >=
      due
  ) {

    return {

      key:
        'late',

      label:
        activeLanguage ===
          'ja'

          ? '未実施・締切終了'

          : 'Not Attempted · Closed'
    };
  }


  // ========================================
  // OPEN / TODO
  // ========================================

  return {

    key:
      'due',

    label: activeLanguage === 'ja' ? '未実施' : 'Not Attempted'
  };
}


// ==========================================
// FILTER MATCH
// ==========================================

function assignmentMatchesFilter(
  statusKey
) {

  if (
    activeAssignmentFilter ===
      'todo'
  ) {

    return (
      statusKey ===
        'due' ||
      statusKey ===
        'late' ||
      statusKey ===
        'attempted'
    );
  }


  if (
    activeAssignmentFilter ===
      'done'
  ) {

    return (
      statusKey ===
      'done'
    );
  }


  if (
    activeAssignmentFilter ===
      'upcoming'
  ) {

    return (
      statusKey ===
      'upcoming'
    );
  }


  return true;
}


// ==========================================
// FILTER BUTTONS
// ==========================================

function syncFilterButtons() {

  document
    .querySelectorAll(
      '[data-assignment-filter]'
    )
    .forEach(
      button => {

        const active =
          button.dataset
            .assignmentFilter ===
          activeAssignmentFilter;


        button.classList.toggle(
          'active',
          active
        );


        button.setAttribute(
          'aria-pressed',
          active
            ? 'true'
            : 'false'
        );
      }
    );
}


document
  .querySelectorAll(
    '[data-assignment-filter]'
  )
  .forEach(
    button => {

      button.addEventListener(
        'click',
        () => {

          activeAssignmentFilter =
            button.dataset
              .assignmentFilter ||
            'all';


          syncFilterButtons();


          render();
        }
      );
    }
  );



// ==========================================
// ASSIGNMENT READING RANKINGS
// ==========================================

async function loadReadingRank() {

  if (
    !currentClass?.id ||
    ctx?.demo
  ) {
    return;
  }


  const {
    data,
    error
  } =
    await getClient(
      'student'
    )
      .rpc(
        'get_my_assignment_reading_rankings',
        {
          p_class_id:
            currentClass.id
        }
      );


  if (error) {

    console.warn(
      '[Copeak Classroom] assignment ranking load failed:',
      error
    );


    assignmentReadingRankings =
      [];


    return;
  }


  assignmentReadingRankings =
    Array.isArray(data)
      ? data
      : [];
}


function readingRankFraction(
  value,
  total
) {

  const rank =
    Number(value);

  const count =
    Number(total);


  if (
    !Number.isFinite(rank) ||
    rank <= 0
  ) {

    return '—';
  }


  return (
    `${Math.round(rank)} / ` +
    `${
      Number.isFinite(count) &&
      count > 0

        ? Math.round(count)

        : '—'
    }`
  );
}


function rankableStudentAssignments() {

  const rankIds =
    new Set(
      assignmentReadingRankings.map(
        row =>
          row.assignment_id
      )
    );


  return assignments
    .filter(
      assignment =>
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


// ==========================================
// STUDENT ASSIGNMENT RANK HELPERS v4
// ==========================================

function studentRankNumber(
  value
) {

  const rank =
    Number(value);


  return (
    Number.isFinite(rank) &&
    rank > 0

      ? Math.round(rank)

      : null
  );
}


function studentAssignmentRankRow(
  assignmentId
) {

  return (
    assignmentReadingRankings.find(
      row =>
        row.assignment_id ===
        assignmentId
    ) ||
    null
  );
}


function studentAssignmentMiniRankHtml(
  assignment
) {

  const row =
    studentAssignmentRankRow(
      assignment.id
    );


  if (!row) {
    return '';
  }


  const attempts =
    Math.max(
      0,
      Number(
        row.total_attempts
      ) || 0
    );


  if (attempts <= 0) {

    return `
      <div class="student-assignment-rank-mini">

        <span class="student-assignment-rank-chip pending">

          ${
            activeLanguage === 'ja'
              ? '順位 未提出'
              : 'Rank · Not submitted'
          }

        </span>

      </div>
    `;
  }


  const accuracyRank =
    studentRankNumber(
      row.accuracy_rank
    );


  const wpmRank =
    studentRankNumber(
      row.wpm_rank
    );


  const practiceRank =
    studentRankNumber(
      row.practice_rank
    );


  const rankText =
    rank =>
      rank === null
        ? '—'
        : activeLanguage === 'ja'
          ? `${rank}位`
          : `#${rank}`;


  return `
    <div class="student-assignment-rank-mini">

      <span class="student-assignment-rank-chip accuracy">
        🎯 A ${rankText(
          accuracyRank
        )}
      </span>

      <span class="student-assignment-rank-chip wpm">
        ⚡ W ${rankText(
          wpmRank
        )}
      </span>

      <span class="student-assignment-rank-chip practice">
        🔥 ${rankText(
          practiceRank
        )}
      </span>

    </div>
  `;
}


// ==========================================
// STUDENT RANKING CARD v4
// ==========================================

function renderReadingRankCard() {

  const metrics =
    document.querySelector(
      '.student-metrics'
    );


  if (!metrics) {
    return;
  }


  let card =
    $('#studentReadingRankCard');


  if (!card) {

    card =
      document.createElement(
        'section'
      );


    card.id =
      'studentReadingRankCard';


    card.className =
      'paper section student-reading-rank-card';


    card.setAttribute(
      'aria-live',
      'polite'
    );


    metrics.insertAdjacentElement(
      'afterend',
      card
    );
  }


  const isJa =
    activeLanguage ===
    'ja';


  const rankAssignments =
    rankableStudentAssignments();


  if (!rankAssignments.length) {

    const emptySignature =
      `${activeLanguage}|empty`;


    if (
      card.dataset
        .rankSignature ===
      emptySignature
    ) {
      return;
    }


    card.dataset
      .rankSignature =
      emptySignature;


    card.innerHTML = `
      <div class="student-rank-heading">

        <div>

          <div class="eyebrow">
            ASSIGNMENT RANKING
          </div>

          <h2>
            ${
              isJa
                ? '課題別クラス順位'
                : 'Assignment Rankings'
            }
          </h2>

          <p class="muted">
            ${
              isJa
                ? '課題ごとの自分の順位を確認できます。'
                : 'Check your ranking for each assignment.'
            }
          </p>

        </div>

      </div>


      <div class="student-rank-empty">
        ${
          isJa
            ? 'ランキング対象の公開済み課題はまだありません。'
            : 'No released assignments are available for ranking yet.'
        }
      </div>
    `;


    return;
  }


  const selectedExists =
    rankAssignments.some(
      assignment =>
        assignment.id ===
        activeReadingRankAssignmentId
    );


  if (!selectedExists) {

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


  const readingRank =
    studentAssignmentRankRow(
      selectedAssignment.id
    );


  const signature =
    [
      activeLanguage,
      selectedAssignment.id,
      JSON.stringify(
        readingRank
      ),
      rankAssignments
        .map(
          assignment =>
            `${assignment.id}:${assignmentLabel(assignment, activeLanguage)}:${assignment.class_display_order ?? ''}:${assignment.title}`
        )
        .join('|')
    ].join('::');


  // ========================================
  // IMPORTANT
  // render() はカウントダウンのため定期実行される。
  // 内容が同じならDOMを作り直さない。
  // これで<select>を開いている途中に閉じなくなる。
  // ========================================

  if (
    card.dataset
      .rankSignature ===
    signature
  ) {

    return;
  }


  card.dataset
    .rankSignature =
    signature;


  const totalStudents =
    Math.max(
      0,
      Number(
        readingRank
          ?.total_students
      ) || 0
    );


  const totalAttempts =
    Math.max(
      0,
      Number(
        readingRank
          ?.total_attempts
      ) || 0
    );


  const hasSubmission =
    totalAttempts > 0;


  const accuracyRank =
    studentRankNumber(
      readingRank
        ?.accuracy_rank
    );


  const wpmRank =
    studentRankNumber(
      readingRank
        ?.wpm_rank
    );


  const practiceRank =
    studentRankNumber(
      readingRank
        ?.practice_rank
    );


  const bestAccuracy =
    readingRank
      ?.best_accuracy ===
        null ||
    readingRank
      ?.best_accuracy ===
        undefined

      ? '—'

      : `${
          Number(
            readingRank
              .best_accuracy
          ).toFixed(1)
        }%`;


  const bestWpm =
    readingRank
      ?.best_wpm ===
        null ||
    readingRank
      ?.best_wpm ===
        undefined

      ? '—'

      : Math.round(
          Number(
            readingRank
              .best_wpm
          )
        );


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

            ${escapeHtml(assignmentLabel(assignment, activeLanguage))} — ${escapeHtml(
              assignment.title
            )}

          </option>
        `
      )
      .join('');


  const placeHtml =
    (
      icon,
      label,
      rank,
      detail
    ) => {

      const place =
        rank === null
          ? '—'
          : rank;


      return `
        <div class="student-rank-focus-card">

          <div class="student-rank-focus-label">

            <span>
              ${icon}
            </span>

            ${escapeHtml(
              label
            )}

          </div>


          <div class="student-rank-focus-place">

            <strong>
              ${place}
            </strong>

            ${
              rank === null

                ? ''

                : `
                  <span>
                    ${
                      isJa
                        ? '位'
                        : ''
                    }
                  </span>
                `
            }

          </div>


          <div class="student-rank-focus-total">

            ${
              rank === null

                ? (
                    isJa
                      ? '記録なし'
                      : 'No score'
                  )

                : (
                    isJa
                      ? `${totalStudents}人中`
                      : `of ${totalStudents}`
                  )
            }

          </div>


          <div class="student-rank-focus-detail">
            ${detail}
          </div>

        </div>
      `;
    };


  const rankingBody =
    hasSubmission

      ? `
        <div class="student-rank-focus">

          <div class="student-rank-focus-head">

            <div>

              <span class="student-rank-focus-kicker">
                YOUR POSITION
              </span>

              <h3>
                ${
                  isJa
                    ? 'あなたの順位'
                    : 'Your Ranking'
                }
              </h3>

            </div>


            <span class="student-rank-focus-target">

              ${
                isJa
                  ? `対象 ${totalStudents}人`
                  : `${totalStudents} students`
              }

            </span>

          </div>


          <div class="student-rank-focus-grid">

            ${placeHtml(
              '🎯',
              'Accuracy',
              accuracyRank,
              `${
                isJa
                  ? 'Best'
                  : 'Best'
              } ${bestAccuracy}`
            )}


            ${placeHtml(
              '⚡',
              'WPM',
              wpmRank,
              `Best ${bestWpm}`
            )}


            ${placeHtml(
              '🔥',
              isJa
                ? '音読回数'
                : 'Practice',
              practiceRank,
              `${
                totalAttempts
              } ${
                isJa
                  ? '回'
                  : 'reads'
              }`
            )}

          </div>

        </div>
      `

      : `
        <div class="student-rank-unsubmitted compact">

          <div class="student-rank-unsubmitted-icon">
            🗣️
          </div>


          <div class="student-rank-unsubmitted-copy">

            <div class="student-rank-unsubmitted-label">
              NOT SUBMITTED YET
            </div>

            <h3>
              ${
                isJa
                  ? 'この課題はまだ未提出です'
                  : 'Not submitted yet'
              }
            </h3>

            <p>
              ${
                isJa
                  ? '1回音読して結果を保存すると、ここに順位が表示されます。'
                  : 'Save your first reading result to unlock your ranking.'
              }
            </p>

          </div>


          <div class="student-rank-unsubmitted-target">

            <span>
              ${
                isJa
                  ? '対象'
                  : 'Group'
              }
            </span>

            <strong>
              ${totalStudents}
            </strong>

            <small>
              ${
                isJa
                  ? '人'
                  : ''
              }
            </small>

          </div>

        </div>
      `;


  card.innerHTML = `
    <div class="student-rank-heading">

      <div>

        <div class="eyebrow">
          ASSIGNMENT RANKING
        </div>

        <h2>
          ${
            isJa
              ? '課題別クラス順位'
              : 'Assignment Rankings'
          }
        </h2>

        <p class="muted">
          ${
            isJa
              ? '課題を選んで自分の順位を確認できます。'
              : 'Choose an assignment to see your ranking.'
          }
        </p>

      </div>

    </div>


    <div class="reading-rank-picker ranking-picker-v4">

      <div class="reading-rank-picker-icon">
        📘
      </div>


      <label class="reading-rank-picker-copy">

        <span>
          ${
            isJa
              ? 'ランキングを見る課題'
              : 'Choose assignment'
          }
        </span>


        <div class="reading-rank-select-wrap">

          <select
            class="reading-rank-select"
            data-reading-rank-select>

            ${options}

          </select>

        </div>

      </label>

    </div>


    ${rankingBody}
  `;


  card
    .querySelector(
      '[data-reading-rank-select]'
    )
    ?.addEventListener(
      'change',
      event => {

        activeReadingRankAssignmentId =
          event.target.value;


        card.dataset
          .rankSignature =
          '';


        renderReadingRankCard();
      }
    );
}

// ==========================================
// DASHBOARD RENDER
// ==========================================

function render() {

  applyStaticLanguage();

  syncFilterButtons();

  renderReadingRankCard();


  const map =
    latestMap(
      submissions
    );


  const passMaps = buildStudentPassMaps();
  const done = assignments.filter(assignment => {
    const passState = studentPassState(assignment, passMaps);
    return assignmentProgressStatus(passState, map.has(assignment.id)).complete;
  }).length;


  const progress =
    assignments.length

      ? Math.round(
          done /
          assignments.length *
          100
        )

      : 0;


  $('#progressText').textContent =
    activeLanguage ===
      'ja'

      ? `${done} / ${assignments.length} 課題完了`

      : `${done} / ${assignments.length} completed`;


  $('#completedMetric').textContent =
    `${done} / ${assignments.length}`;


  $('#progressPct').textContent =
    `${progress}%`;


  $('#progressBar').style.width =
    `${progress}%`;


  // ========================================
  // SCORE SUMMARY
  // ========================================

  // Do not include past/unpublished assignments or individual study in the
  // classroom summary: match the teacher's default class Gradebook scope.
  const scoreRows = assignments.filter(a => a.audience_type !== 'targeted')
    .map(a => studentPassState(a, passMaps));
  const accuracySummary = summarizeScores(scoreRows.map(s => s.accuracy));
  const wpmSummary = summarizeScores(scoreRows.map(s => s.wpm));
  $('#avgAccuracy').textContent = accuracySummary.average === null ? '—' : accuracySummary.average + '%';
  $('#bestWpm').textContent = wpmSummary.maximum === null ? '—' : String(wpmSummary.maximum);

  renderNextAssignment(
    map, passMaps
  );


  renderAssignmentList(
    map, passMaps
  );

  const healthRows = assignments.map(assignment => {
    const state = studentPassState(assignment, passMaps);
    const attempted = map.has(assignment.id) || state.hasScore;
    return {
      releaseMs: assignment.release_at ? validTime(assignment.release_at) : null,
      dueMs: assignment.due_at ? validTime(assignment.due_at) : null,
      complete: assignmentProgressStatus(state, map.has(assignment.id)).complete,
      passed: state.passed,
      attempted
    };
  });
  const overview = JSON.stringify(summarizeLearningHealth(healthRows, Date.now(), currentClass?.learning_notice_mode));
  const overviewTarget = $('#assignmentList');
  if (overviewTarget && overviewTarget.dataset.csoLearningHealth !== overview) {
    overviewTarget.dataset.csoLearningHealth = overview;
  }


  // Media is fetched by openCopeak on demand. Avoid speculative signed-URL
  // requests during dashboard rendering, including countdown updates.
}


// ==========================================
// NEXT ASSIGNMENT
// ==========================================

function renderNextAssignment(
  map,
  passMaps
) {
  const isComplete = assignment =>
    assignmentProgressStatus(
      studentPassState(assignment, passMaps),
      map.has(assignment.id)
    ).complete;

  const now =
    Date.now();


  // ========================================
  // まず「今できる未完了課題」
  // なければ「次の公開予定課題」
  // ========================================

  const target =
    assignments.find(
      assignment => {

        const release =
          validTime(
            assignment.release_at
          );


        const due =
          validTime(
            assignment.due_at
          );


        return (
          !isComplete(assignment) &&
          release !==
            null &&
          due !==
            null &&
          now >=
            release &&
          now <
            due
        );
      }
    )
    ||
    assignments.find(
      assignment => {

        const release =
          validTime(
            assignment.release_at
          );


        return (
          !isComplete(assignment) &&
          release !==
            null &&
          now <
            release
        );
      }
    );


  const weekStatus =
    $('#weekStatus');


  const deadlineVisual =
    $('#weekDeadlineVisual');


  const button =
    $('#weekStart');


  // ========================================
  // ALL COMPLETED
  // ========================================

  if (
    !target
  ) {
    const hasIncomplete = assignments.some(assignment => !isComplete(assignment));

    $('#weekLabel').textContent =
      hasIncomplete
        ? (activeLanguage === 'ja' ? '未完了あり' : 'INCOMPLETE')
        : (activeLanguage === 'ja' ? '完了' : 'COMPLETED');


    $('#weekTitle').textContent = hasIncomplete
      ? (activeLanguage === 'ja' ? '未合格または期限終了の課題があります' : 'Some assignments are not completed')
      : t('allCompleted');


    $('#weekMeta').textContent = hasIncomplete
      ? (activeLanguage === 'ja' ? '課題一覧で達成状況を確認してください' : 'Check the assignment list for progress')
      : t('greatWork');


    if (
      weekStatus
    ) {

      weekStatus.textContent = hasIncomplete
        ? (activeLanguage === 'ja' ? '未合格あり' : 'Not Yet Passed')
        : t('statusDone');

      weekStatus.className = hasIncomplete
        ? 'student-status-badge attempted'
        : 'student-status-badge done';
    }


    deadlineVisual
      ?.classList
      .add(
        'hidden'
      );


    button.disabled =
      true;


    button.textContent = hasIncomplete
      ? (activeLanguage === 'ja' ? '開始できる課題なし' : 'No open assignments')
      : t('statusDone');


    return;
  }


  // ========================================
  // TARGET INFO
  // ========================================

  const targetPassState = studentPassState(target, passMaps);
  const targetProgress = assignmentProgressStatus(
    targetPassState, map.has(target.id)
  );
  const status = assignmentStatus(
    target, map.get(target.id), targetProgress, targetPassState
  );


  const deadline =
    deadlineInfo(
      target
    );


  $('#weekLabel').textContent = assignmentLabel(target, activeLanguage);


  $('#weekTitle').textContent =
    target.title;


  $('#weekMeta').innerHTML =
    `
      <span class="student-category-chip">
        ${escapeHtml(
          target.category ||
          'Reading'
        )}
      </span>
    `;


  // ========================================
  // STATUS
  // ========================================

  if (
    weekStatus
  ) {

    weekStatus.textContent =
      status.label;


    weekStatus.className =
      `student-status-badge ${status.key}`;
  }


  // ========================================
  // DEADLINE VISUAL
  // ========================================

  if (
    deadlineVisual
  ) {

    deadlineVisual
      .classList
      .remove(
        'hidden'
      );


    deadlineVisual
      .classList
      .remove(
        'normal',
        'warning',
        'danger',
        'upcoming',
        'closed'
      );


    deadlineVisual
      .classList
      .add(
        deadline.className
      );
  }


  $('#weekDeadlineLabel').textContent =
    deadline.state ===
      'upcoming'

      ? t(
          'startsIn'
        )

      : t(
          'timeRemaining'
        );


  $('#weekCountdown').textContent =
    deadline.countdown;


  $('#weekTimeBar').style.width =
    `${deadline.percent}%`;


  $('#weekDeadlineDate').textContent =
    deadline.dateText;


  // ========================================
  // BUTTON
  // ========================================

  const unavailable =
    status.key ===
      'upcoming' ||
    status.key ===
      'late';


  button.disabled =
    unavailable;


  button.textContent =
    status.key ===
      'upcoming'

      ? t(
          'notOpen'
        )

      : status.key ===
          'late'

        ? t(
            'closed'
          )

        : t(
            'startCopeak'
          );


  button.onclick =
    unavailable

      ? null

      : () =>
          openCopeak(
            target
          );
}


// ==========================================
// ASSIGNMENT LIST
// ==========================================

function buildStudentPassMaps() {
  return {
    accuracy: bestStudentMetricMap(submissions, 'accuracy'),
    wpm: bestStudentMetricMap(submissions, 'wpm'),
    comprehension: bestStudentMetricMap(submissions, 'comprehension'),
    manual: studentManualScoreMap(manualScores),
    attempts: countAttempts(submissions, row => row.assignment_id),
    passingAttempts: buildPassingAttemptMap(assignments, submissions, preservedPasses)
  };
}

function renderAssignmentList(
  map,
  passMaps
) {

  const visibleAssignments =
    assignments
      .filter(
        assignment => {

          const submission =
            map.get(
              assignment.id
            );


          const passState = studentPassState(assignment, passMaps);
          const progressState = assignmentProgressStatus(passState, Boolean(submission));
          const status = assignmentStatus(assignment, submission, progressState, passState);


          return assignmentMatchesFilter(
            status.key
          );
        }
      );


  // ========================================
  // NO ASSIGNMENTS
  // ========================================

  if (
    !assignments.length
  ) {

    $('#assignmentList').innerHTML =
      `
        <div class="student-empty-state">
          ${escapeHtml(
            t(
              'noAssignments'
            )
          )}
        </div>
      `;


    return;
  }


  // ========================================
  // FILTER EMPTY
  // ========================================

  if (
    !visibleAssignments.length
  ) {

    $('#assignmentList').innerHTML =
      `
        <div class="student-empty-state">
          ${escapeHtml(
            t(
              'noFilteredAssignments'
            )
          )}
        </div>
      `;


    return;
  }


  // ========================================
  // CARDS
  // ========================================

  $('#assignmentList').innerHTML =
    visibleAssignments
      .map(
        assignment => {

          const submission =
            map.get(
              assignment.id
            );


          const passState = studentPassState(assignment, passMaps);
          const progressState = assignmentProgressStatus(passState, Boolean(submission));
          const status = assignmentStatus(assignment, submission, progressState, passState);


          const deadline =
            deadlineInfo(
              assignment
            );


          const dueTime =
            validTime(
              assignment.due_at
            );


          const releaseTime =
            validTime(
              assignment.release_at
            );


          const now =
            Date.now();


          const isNotOpen =
            releaseTime !==
              null &&
            now <
              releaseTime;


          const isClosed =
            dueTime !==
              null &&
            now >=
              dueTime;


          const disabled =
            isNotOpen ||
            isClosed;


          let actionLabel;


          if (
            isNotOpen
          ) {

            actionLabel =
              t(
                'notOpen'
              );
          }

          else if (
            isClosed
          ) {

            actionLabel =
              t(
                'closed'
              );
          }

          else if (
            submission
          ) {

            actionLabel =
              t(
                'practiceAgain'
              );
          }

          else {

            actionLabel =
              activeLanguage ===
                'ja'

                ? 'Copeakで始める'

                : 'Start Copeak';
          }


          const deadlineLabel =
            deadline.state ===
              'upcoming'

              ? deadline.dateText

              : `${t(
                  'deadline'
                )}：${formatDateTime(
                  assignment.due_at
                )}`;


          const showMiniDeadline =
            status.key ===
              'due' ||
            status.key ===
              'upcoming' ||
            status.key ===
              'late' ||
            status.key === 'attempted';


          const passPanel =
            studentPassPanelHtml(
              passState
            );


          const assignmentRankMini =
            studentAssignmentMiniRankHtml(
              assignment
            );


          return `
            <article
              class="assignment student-assignment-card ${passState.configured ? 'has-pass-criteria' : ''}"
              data-status="${status.key}"
              data-assignment-label="${escapeHtml(assignmentLabel(assignment, activeLanguage))}"
              data-assignment-number="${assignmentNumber(assignment) ?? ''}"
              data-due-ms="${assignment.due_at && dueTime !== null ? dueTime : ''}"
              data-release-ms="${assignment.release_at && releaseTime !== null ? releaseTime : ''}"
              data-deadline-date="${escapeHtml(assignment.due_at ? formatDateTime(assignment.due_at) : '—')}"
              data-cso-accuracy="${passState.accuracy ?? ''}"
              data-cso-wpm="${passState.wpm ?? ''}"
              data-cso-performance="${passState.comprehension ?? ''}"
              data-cso-reads="${passState.reads}"
              data-cso-latest-accuracy="${submission?.accuracy ?? ''}"
              data-cso-latest-wpm="${submission?.wpm ?? ''}">

              <div class="weekbox">
  <span>${assignment.audience_type === "targeted" ? (activeLanguage === "ja" ? "個別" : "SELF") : (activeLanguage === "ja" ? "課題" : "NO.")}</span>
  <strong class="${assignment.audience_type === "targeted" ? "is-self-study" : ""}">${assignment.audience_type === "targeted" ? (activeLanguage === "ja" ? "自習教材" : "STUDY") : String(assignmentNumber(assignment) || assignment.week_no).padStart(2, "0")}</strong>
</div>


              <div class="student-assignment-content">


                <div class="student-assignment-title-row">

                  <div class="assignment-title">

                    ${escapeHtml(
                      assignment.title
                    )} ${assignment.student_input_enabled ? '<span class="student-category-chip">生徒入力型</span>' : ''}

                  </div>


                  <span
                    class="student-status-badge ${status.key}">

                    ${escapeHtml(
                      status.label
                    )}

                  </span>

                </div>


                <div class="student-assignment-meta-row">

                  <span class="student-category-chip">

                    ${escapeHtml(
                      assignment.category ||
                      'Reading'
                    )}

                  </span>


                  <span class="student-deadline-inline">

                    ◷
                    ${escapeHtml(
                      deadlineLabel
                    )}

                  </span>

                </div>


                ${assignmentRankMini}


                ${
                  showMiniDeadline

                    ? `
                      <div
                        class="student-mini-deadline ${deadline.className}">

                        <div class="student-mini-deadline-copy">

                          <strong>

                            ${escapeHtml(
                              deadline.countdown
                            )}

                          </strong>


                          ${
                            deadline.state ===
                              'open'

                              ? `
                                <span>
                                  ${deadline.percent}%
                                </span>
                              `

                              : ''
                          }

                        </div>


                        <div class="student-mini-deadline-track">

                          <div
                            class="student-mini-deadline-fill"
                            style="width:${deadline.percent}%">
                          </div>

                        </div>

                      </div>
                    `

                    : ''
                }

              </div>


                            ${passPanel}

<div
                class="assignment-score student-assignment-result">


                ${
                  passState.accuracy !== null

                    ? `
                      <strong>

                        ${passState.accuracy}%

                      </strong>



                    `

                    : `
                      <strong class="student-no-score">
                        —
                      </strong>
                    `
                }


                <div class="assignment-actions">

                  <button
                    class="
                      btn
                      btn-sm
                      ${
                        submission
                          ? 'btn-light'
                          : 'btn-primary'
                      }
                      start-btn
                    "
                    data-id="${assignment.id}"
                    ${
                      disabled
                        ? 'disabled'
                        : ''
                    }>

                    ${escapeHtml(
                      actionLabel
                    )}

                  </button>


                  ${
                    ctx.demo &&
                    !submission &&
                    !isNotOpen &&
                    !isClosed

                      ? `
                        <button
                          class="
                            btn
                            btn-sm
                            btn-dark
                            demo-submit
                          "
                          data-id="${assignment.id}">

                          TEST Submit

                        </button>
                      `

                      : ''
                  }

                </div>

              </div>

            </article>
          `;
        }
      )
      .join(
        ''
      );


  // ========================================
  // START BUTTONS
  // ========================================

  document
    .querySelectorAll(
      '.start-btn'
    )
    .forEach(
      button => {

        button.onclick =
          () =>
            openCopeak(
              assignments.find(
                assignment =>
                  assignment.id ===
                  button.dataset.id
              )
            );
      }
    );


  // ========================================
  // DEMO BUTTONS
  // ========================================

  document
    .querySelectorAll(
      '.demo-submit'
    )
    .forEach(
      button => {

        button.onclick =
          () =>
            demoSubmit(
              button.dataset.id
            );
      }
    );
}


// ==========================================
// HTML SAFETY
// ==========================================

function escapeHtml(
  value = ''
) {

  return String(
    value
  )
    .replace(
      /[&<>"']/g,
      character => ({

        '&':
          '&amp;',

        '<':
          '&lt;',

        '>':
          '&gt;',

        '"':
          '&quot;',

        "'":
          '&#39;'

      })[
        character
      ]
    );
}


// ==========================================
// SECURE ASSIGNMENT AUDIO URL
// ==========================================

async function getAssignmentAudioUrl(
  assignment
) {

  if (
    !assignment
      ?.audio_object_key
  ) {

    return null;
  }


  try {

    const sb =
      getClient(
        'student'
      );


    const {
      data: {
        session
      }
    } =
      await sb
        .auth
        .getSession();


    if (
      !session
        ?.access_token
    ) {

      return null;
    }


    const response =
      await fetch(
        '/api/r2-download-url',
        {
          method:
            'POST',

          headers: {

            'Content-Type':
              'application/json',

            'X-Supabase-Access-Token':
              session
                .access_token
          },

          body:
            JSON.stringify(
              {
                assignmentId:
                  assignment.id
              }
            )
        }
      );


    if (
      !response.ok
    ) {

      console.warn(
        '[Copeak Classroom] audio URL unavailable:',
        response.status
      );


      return null;
    }


    const data =
      await response
        .json();


    return (
      data.downloadUrl ||
      null
    );
  }

  catch (
    error
  ) {

    console.warn(
      '[Copeak Classroom] audio download URL failed:',
      error
    );


    return null;
  }
}


// ==========================================
// SECURE ASSIGNMENT IMAGE URL
// ==========================================

async function getAssignmentImageUrl(
  assignment
) {

  if (
    !assignment
      ?.image_object_key
  ) {

    return null;
  }


  try {

    const sb =
      getClient(
        'student'
      );


    const {
      data: {
        session
      }
    } =
      await sb
        .auth
        .getSession();


    if (
      !session
        ?.access_token
    ) {

      return null;
    }


    const response =
      await fetch(
        '/api/r2-download-url',
        {
          method:
            'POST',

          headers: {

            'Content-Type':
              'application/json',

            'X-Supabase-Access-Token':
              session
                .access_token
          },

          body:
            JSON.stringify(
              {
                assignmentId:
                  assignment.id,

                mediaType:
                  'image'
              }
            )
        }
      );


    if (
      !response.ok
    ) {

      console.warn(
        '[Copeak Classroom] image URL unavailable:',
        response.status
      );

      return null;
    }


    const data =
      await response
        .json();


    return (
      data.downloadUrl ||
      null
    );
  }

  catch (
    error
  ) {

    console.warn(
      '[Copeak Classroom] image download URL failed:',
      error
    );

    return null;
  }
}


// ==========================================
// Copeak Launch Media Cache v1
//
// R2署名URLは5分有効なので
// 約3分半だけClassroom内で再利用する。
// ==========================================

const assignmentMediaUrlCache =
  new Map();


const ASSIGNMENT_MEDIA_CACHE_MS =
  210000;


function getAssignmentMediaUrls(
  assignment
) {

  if (
    !assignment
  ) {

    return Promise.resolve({
      audioUrl: null,
      imageUrl: null
    });
  }


  const key =
    String(
      assignment.id
    );


  const cached =
    assignmentMediaUrlCache.get(
      key
    );


  if (
    cached &&
    Date.now() -
      cached.createdAt <
      ASSIGNMENT_MEDIA_CACHE_MS
  ) {

    return cached.promise;
  }


  // ========================================
  // 音声・画像を同時取得
  // ========================================

  const promise =
    Promise.all([

      assignment.audio_object_key

        ? getAssignmentAudioUrl(
            assignment
          )

        : Promise.resolve(
            null
          ),


      assignment.image_object_key

        ? getAssignmentImageUrl(
            assignment
          )

        : Promise.resolve(
            null
          )

    ])
      .then(
        ([
          audioUrl,
          imageUrl
        ]) => ({

          audioUrl:
            audioUrl ||
            null,

          imageUrl:
            imageUrl ||
            null

        })
      )
      .catch(
        error => {

          console.warn(
            '[Copeak Classroom] media preparation failed:',
            error
          );


          return {
            audioUrl: null,
            imageUrl: null
          };
        }
      );


  assignmentMediaUrlCache.set(
    key,
    {
      createdAt:
        Date.now(),

      promise
    }
  );

  // Only successful media resolutions are cacheable: an absent MP3 URL
  // must be re-requested after a transient authentication/network error.
  void promise.then(media => {
    if (assignment.audio_object_key && !media.audioUrl) {
      assignmentMediaUrlCache.delete(key);
    }
  });


  return promise;
}


// ==========================================
// Dashboard表示中に先読み
//
// いま開始できる課題のうち
// 上位2件だけ先に準備する。
// ==========================================

let assignmentMediaWarmTimer =
  null;


function warmAssignmentMediaCache() {

  if (
    assignmentMediaWarmTimer
  ) {

    clearTimeout(
      assignmentMediaWarmTimer
    );
  }


  assignmentMediaWarmTimer =
    setTimeout(
      () => {

        assignmentMediaWarmTimer =
          null;


        const now =
          Date.now();


        const targets =
          assignments
            .filter(
              assignment => {

                if (
                  !assignment ||
                  (
                    !assignment
                      .audio_object_key &&
                    !assignment
                      .image_object_key
                  )
                ) {

                  return false;
                }


                const release =
                  validTime(
                    assignment.release_at
                  );


                const due =
                  validTime(
                    assignment.due_at
                  );


                return (
                  (
                    release === null ||
                    now >= release
                  ) &&
                  (
                    due === null ||
                    now < due
                  )
                );
              }
            )
            .slice(
              0,
              2
            );


        targets.forEach(
          assignment => {

            void getAssignmentMediaUrls(
              assignment
            );
          }
        );

      },
      250
    );
}


// ==========================================
// 白画面対策
// ==========================================

function showCopeakLaunchScreen(
  popup
) {

  if (
    !popup
  ) {
    return;
  }


  const message =
    activeLanguage ===
      'ja'

      ? '教材を準備しています…'

      : 'Preparing your lesson…';


  try {

    popup.document.open();


    popup.document.write(
      `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta
  name="viewport"
  content="width=device-width,initial-scale=1">
<title>Copeak</title>

<style>

html,
body {
  width:100%;
  height:100%;
  margin:0;
}

body {
  display:flex;
  align-items:center;
  justify-content:center;
  background:#faf8f5;
  color:#292524;
  font-family:
    -apple-system,
    BlinkMacSystemFont,
    "Segoe UI",
    sans-serif;
}

.launch {
  text-align:center;
  padding:32px;
}

.logo {
  width:64px;
  height:64px;
  margin:0 auto 18px;

  display:flex;
  align-items:center;
  justify-content:center;

  border-radius:18px;

  background:#065f46;
  color:white;

  font-family:Georgia,serif;
  font-size:38px;
  font-weight:700;

  box-shadow:
    0 12px 30px
    rgba(6,95,70,.18);
}

h1 {
  margin:0;
  font-size:27px;
  letter-spacing:.02em;
}

p {
  margin:10px 0 0;
  color:#78716c;
  font-size:14px;
}

.loader {
  width:34px;
  height:34px;

  margin:24px auto 0;

  border:
    4px solid #d6d3d1;

  border-top-color:
    #047857;

  border-radius:
    50%;

  animation:
    spin .75s linear infinite;
}

@keyframes spin {
  to {
    transform:
      rotate(360deg);
  }
}

</style>
</head>

<body>

<div class="launch">

  <div class="logo">
    C
  </div>

  <h1>
    Copeak
  </h1>

  <p>
    ${message}
  </p>

  <div class="loader"></div>

</div>

</body>
</html>`
    );


    popup.document.close();

  } catch (
    error
  ) {

    console.warn(
      '[Copeak Classroom] loading screen unavailable:',
      error
    );
  }
}


// ==========================================
// OPEN COPEAK
// ==========================================

// A single class assignment, with a write-once private passage for each student.
const demoPersonalTexts = new Map();
let personalInputDialog = null;
function openStudentInputDialog(assignment) {
  if (personalInputDialog?.open) return;
  const dialog = document.createElement('dialog');
  personalInputDialog = dialog;
  dialog.className = 'student-input-dialog';
  dialog.innerHTML = '<div class="student-input-shell"><header><div><small>生徒入力型課題</small><h2></h2></div><button type="button" class="btn btn-light" data-close>閉じる ×</button></header><p data-instructions></p><label for="studentOwnText">自分の英文を貼り付けてください</label><textarea id="studentOwnText" rows="9" maxlength="4000" placeholder="ここに英文を貼り付けてください。"></textarea><div class="student-input-meta"><span data-count>0 words</span><span data-status role="status"></span></div><p class="small muted" data-hint>確定すると英文は変更できません。内容をよく確認してください。</p><footer><button class="btn btn-primary" data-start type="button" disabled>英文を確定する</button></footer></div>';
  const input=dialog.querySelector('textarea'), start=dialog.querySelector('[data-start]'), status=dialog.querySelector('[data-status]');
  dialog.querySelector('h2').textContent=assignment.title;
  dialog.querySelector('[data-instructions]').textContent=assignment.student_input_instructions||'自分の英文を貼り付けるか、印刷された英文を撮影して読み込みましょう。';
  const ocrBar=document.createElement('div');
  ocrBar.className='student-ocr-bar';
  ocrBar.innerHTML='<button type="button" class="student-ocr-button" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/></svg>撮影して英文を読み込む</button><input type="file" accept="image/*" capture="environment" hidden><span class="student-ocr-note">印刷された紙の英文専用。画面に映った文字は認識しにくく、手書き文字には対応していません。</span>';
  dialog.querySelector('label[for="studentOwnText"]').after(ocrBar);
  const cameraButton=ocrBar.querySelector('button'), cameraInput=ocrBar.querySelector('input');
  cameraButton.onclick=()=>cameraInput.click();
  const paragraphPreview=document.createElement('div');paragraphPreview.className='wg-student-preview';paragraphPreview.hidden=true;input.after(paragraphPreview);
  const previewToggle=document.createElement('button');previewToggle.type='button';previewToggle.className='btn btn-light';previewToggle.textContent='段落プレビュー';input.before(previewToggle);
  previewToggle.onclick=()=>{paragraphPreview.hidden=!paragraphPreview.hidden;renderParagraphs(paragraphPreview,input.value,{ranges:window.CopeakFocus.get('studentOwnText',input.value.trim())});};
  document.body.append(dialog);
  const palette=window.CopeakFocus.mount('studentOwnText');
  const workspace=document.createElement('div');workspace.className='student-input-workspace';
  input.before(workspace);workspace.append(input,palette.preview,paragraphPreview);
  const tabs=document.createElement('div');tabs.className='student-input-tabs';
  const editTab=document.createElement('button'), colorTab=document.createElement('button');
  for(const [button,label] of [[editTab,'英文入力'],[colorTab,'装飾プレビュー'],[previewToggle,'段落']]){
    button.type='button';button.textContent=label;button.className='student-input-tab';tabs.append(button);
  }
  palette.panel.before(tabs);
  const compact=()=>matchMedia('(max-width:600px) and (orientation:portrait)').matches;
  function setView(view){
    workspace.dataset.view=view;
    for(const [button,value] of [[editTab,'edit'],[colorTab,'color'],[previewToggle,'paragraph']])button.setAttribute('aria-pressed',String(view===value));
    paragraphPreview.hidden=view!=='paragraph';
    if(view==='paragraph')renderParagraphs(paragraphPreview,input.value,{ranges:window.CopeakFocus.get('studentOwnText',input.value.trim())});
  }
  editTab.onclick=()=>{if(!confirmed)setView('edit');};
  colorTab.onclick=()=>setView('color');
  previewToggle.onclick=()=>setView(workspace.dataset.view==='paragraph'?(confirmed?'color':'edit'):'paragraph');
  input.addEventListener('student-palette-applied',()=>{if(compact())setView('color');});
  setView('edit');
  const key='copeak-student-focus-v1:'+ctx.user?.id+':'+assignment.id;
  const getMarks=()=>window.CopeakFocus.get('studentOwnText',input.value.trim());
  function restoreMarks(text,serverRanges){let local=null;try{const saved=JSON.parse(localStorage.getItem(key)||'null');if(saved?.text===text)local=saved.ranges;}catch{}window.CopeakFocus.restore('studentOwnText',serverRanges??local??[]);return serverRanges==null&&Array.isArray(local)&&local.length>0;}
  let savedMarks=null,markQueue=Promise.resolve();
  function syncMarks(ranges){const task=markQueue.catch(()=>{}).then(()=>writeMarks(ranges));markQueue=task;return task;}
  async function writeMarks(ranges){
    if(ctx.demo)return;
    const serialized=JSON.stringify(ranges);
    if(savedMarks===serialized)return;
    const result=await getClient('student').from('assignment_student_texts').update({focus_ranges:ranges}).eq('assignment_id',assignment.id).eq('student_id',ctx.user.id).select('focus_ranges').single();
    if(result.error)throw result.error;
    savedMarks=serialized;
  }
  let confirmed=false, ready=false, busy=false, recognizing=false;
  const update=()=>{const text=input.value.trim();dialog.querySelector('[data-count]').textContent=wordCount(text)+' words';start.disabled=!ready||busy||recognizing||!text;cameraButton.disabled=!ready||busy||recognizing||confirmed;colorTab.disabled=!text;previewToggle.disabled=!text;if(!paragraphPreview.hidden)renderParagraphs(paragraphPreview,text,{ranges:getMarks()});};
  function accept(text,serverRanges=null){ocrBar.hidden=true;input.value=text;input.readOnly=true;input.hidden=true;paragraphPreview.hidden=true;previewToggle.hidden=false;const legacy=restoreMarks(text,serverRanges);savedMarks=serverRanges==null?(legacy?null:'[]'):JSON.stringify(serverRanges);confirmed=true;editTab.hidden=true;setView('color');start.textContent='音読を始める →';dialog.querySelector('[data-hint]').textContent='登録済みの英文です。同じ文章で繰り返し練習できます。';status.textContent='英文確定済み';update();if(legacy)syncMarks(getMarks()).catch(()=>{if(dialog.open)status.textContent='装飾の同期に失敗しました。音読開始時に再試行します。';});}
  async function closeWithMarks(){if(busy)return;if(!confirmed){dialog.close();return;}busy=true;update();try{const ranges=getMarks();try{localStorage.setItem(key,JSON.stringify({text:input.value,ranges}));}catch{}await syncMarks(ranges);dialog.close();}catch{status.textContent='装飾を同期できませんでした。もう一度お試しください。';}finally{busy=false;update();}}
  dialog.querySelector('[data-close]').onclick=closeWithMarks;
  dialog.addEventListener('cancel',e=>{e.preventDefault();closeWithMarks();});
  dialog.addEventListener('close',()=>{dialog.remove();personalInputDialog=null;},{once:true});
  input.addEventListener('input',update);
  cameraInput.onchange=async()=>{
    const file=cameraInput.files?.[0];cameraInput.value='';
    if(!file||confirmed||busy||recognizing||!ready)return;
    if(input.value.trim()&&!confirm('現在の英文を撮影した英文に置き換えますか？'))return;
    const original=input.value;recognizing=true;input.readOnly=true;update();
    status.textContent='文字認識を準備中…';
    try{
      const text=await recognizePrintedEnglish(file,message=>{if(dialog.open)status.textContent=message;});
      if(!dialog.open||confirmed)return;
      if(!text||!/[a-zA-Z]{2,}/.test(text)){status.textContent='英文を読み取れませんでした。紙を明るい場所で撮り直してください。';return;}
      if(text.length>input.maxLength){status.textContent='英文が長すぎます。範囲を絞って撮影してください。';return;}
      if(input.value!==original){status.textContent='入力済み英文を保持しました。もう一度撮影してください。';return;}
      input.value=text;window.CopeakFocus.restore('studentOwnText',[]);input.dispatchEvent(new Event('input',{bubbles:true}));setView('edit');
      status.textContent='読み込み完了。誤認識がないか確認・修正してください。';
    }catch(error){if(dialog.open)status.textContent='読み込みに失敗しました。通信状況や写真を確認して再度お試しください。';}
    finally{recognizing=false;if(dialog.open){input.readOnly=confirmed;update();}}
  };

  start.onclick=async()=>{
    if(confirmed){const ranges=getMarks();try{localStorage.setItem(key,JSON.stringify({text:input.value,ranges}));}catch{} busy=true;update();try{await syncMarks(ranges);busy=false;dialog.close();return openCopeak(assignment,input.value,ranges);}catch{status.textContent='装飾を同期できませんでした。もう一度お試しください。';}finally{busy=false;update();}return;}
    const text=input.value.trim();
    if(!text)return;
    const url=new URL(window.COPEAK_CONFIG.copeakBaseUrl);url.searchParams.set('eng',text);url.searchParams.set('title',assignment.title||'');const ranges=getMarks();if(ranges.length)url.searchParams.set('focus',JSON.stringify(ranges));
    if(reviewDeliveryUrl(url,1200).tooLong){status.textContent='英文が長すぎます。先生に相談して短くしてください。';return;}
    if(!confirm('この英文を確定しますか？ 確定後は変更できません。'))return;
    try{
      busy=true;update();status.textContent='保存中…';
      try{localStorage.setItem(key,JSON.stringify({text,ranges}));}catch{}
      if(ctx.demo){demoPersonalTexts.set(assignment.id,text);accept(text);}
      else{
        const sb=getClient('student');
        const {error}=await sb.from('assignment_student_texts').insert({assignment_id:assignment.id,student_id:ctx.user.id,lesson_text:text,focus_ranges:ranges});
        if(error&&error.code!=='23505')throw error;
        const saved=await sb.from('assignment_student_texts').select('lesson_text,focus_ranges').eq('assignment_id',assignment.id).eq('student_id',ctx.user.id).single();
        if(saved.error)throw saved.error;
        accept(saved.data.lesson_text,saved.data.focus_ranges);
      }
    }catch(error){status.textContent='保存できませんでした。再度お試しください。';console.warn('Personal text registration failed',error?.code);}
    finally{busy=false;update();}
  };
  dialog.showModal();status.textContent='確認中…';
  (async()=>{try{
    let saved,serverRanges;
    if(ctx.demo)saved=demoPersonalTexts.get(assignment.id);
    else{const result=await getClient('student').from('assignment_student_texts').select('lesson_text,focus_ranges').eq('assignment_id',assignment.id).eq('student_id',ctx.user.id).maybeSingle();if(result.error)throw result.error;saved=result.data?.lesson_text;serverRanges=result.data?.focus_ranges;}
    if(!dialog.open)return;ready=true;status.textContent='';if(saved)accept(saved,serverRanges);else if(!compact())input.focus();update();
  }catch(error){status.textContent='登録状況を確認できません。閉じて再度開いてください。';}})();
}

async function openCopeak(
  assignment, personalText = null, personalFocus = []
) {

  if (
    !assignment
  ) {

    return;
  }


  const now =
    new Date();


  const release =
    new Date(
      assignment.release_at
    );


  const due =
    new Date(
      assignment.due_at
    );


  // ========================================
  // NOT OPEN
  // ========================================

  if (
    now <
      release
  ) {

    alert(
      t(
        'alertNotOpen'
      )
    );


    return;
  }


  // ========================================
  // DEADLINE CLOSED
  // ========================================

  if (
    now >=
      due
  ) {

    alert(
      t(
        'alertClosed'
      )
    );


    return;
  }


  // ========================================
  // LESSON TEXT
  // ========================================

  if (assignment.student_input_enabled && personalText === null) return openStudentInputDialog(assignment);
  const lessonText =
    String(
      (assignment.student_input_enabled ? personalText : assignment.lesson_text) ||
      ''
    )
      .trim();


  if (
    !lessonText
  ) {

    alert(
      t(
        'alertNoLesson'
      )
    );


    return;
  }


  // ========================================
  // COPEAK URL
  // ========================================

  const base =
    (!assignment.student_input_enabled && assignment.copeak_url) ||
    window.COPEAK_CONFIG
      .copeakBaseUrl;


  const url = new URL(base, location.href);
  if (url.origin !== new URL(window.COPEAK_CONFIG.copeakBaseUrl).origin) {
    alert('Copeakの起動先URLを確認してください。');
    return;
  }
  const launchNonce = crypto.randomUUID();
  if (!ctx.demo) {
    url.searchParams.set('classroom_student', ctx.user.id);
    url.searchParams.set('classroom_launch', launchNonce);
  }


  // ========================================
  // CLASSROOM DATA
  // ========================================

  url.searchParams.set(
    'classroom_assignment',
    assignment.id
  );


  url.searchParams.set(
    'source',
    'copeak-classroom'
  );


  url.searchParams.set(
    'classroom_origin',
    location.origin
  );


  // ========================================
  // PRACTICE MODE LAUNCH PARAMETERS
  // ========================================

  const requestedPracticeMode =
    String(
      assignment.practice_mode ||
      'free'
    )
      .toLowerCase();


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


  url.searchParams.set(
    'practice_mode',
    practiceMode
  );


  url.searchParams.set(
    'mode_locked',
    assignment.mode_locked === true
      ? '1'
      : '0'
  );


  if (
    practiceMode ===
    'paced'
  ) {

    const pacedTargetWpm =
      Number(
        assignment.paced_target_wpm
      );


    if (
      Number.isInteger(
        pacedTargetWpm
      ) &&
      pacedTargetWpm >= 40 &&
      pacedTargetWpm <= 300
    ) {

      url.searchParams.set(
        'paced_target_wpm',
        String(
          pacedTargetWpm
        )
      );
    }
  }


  if (
    practiceMode ===
    'vanish'
  ) {

    const vanishLevel =
      Number(
        assignment.vanish_level
      );


    if (
      Number.isInteger(
        vanishLevel
      ) &&
      vanishLevel >= 1 &&
      vanishLevel <= 5
    ) {

      url.searchParams.set(
        'vanish_level',
        String(
          vanishLevel
        )
      );
    }
  }

  // ========================================
  // LESSON DATA
  // ========================================

  url.searchParams.set(
    'title',
    assignment.title || assignmentLabel(assignment, activeLanguage)
  );


  url.searchParams.set(
    'eng',
    lessonText
  );

  if (assignment.student_input_enabled && personalFocus.length) url.searchParams.set('focus', JSON.stringify(window.CopeakFocus.clean(personalFocus,lessonText)));
  const scoreExclusions = assignment.student_input_enabled ? [] : globalThis.CopeakScoreExclusions.safeList(assignment.score_exclusions);
  if (scoreExclusions.length) {
    url.searchParams.set('score_exclusions', JSON.stringify(scoreExclusions));
  }


  url.searchParams.set(
    'jpn',
    (!assignment.student_input_enabled && assignment.lesson_translation) ||
    ''
  );


  url.searchParams.set(
    'lang',
    assignment.lesson_lang ||
    'en-US'
  );

// ========================================
// ========================================
// DIALOGUE LESSON
// ========================================

if (
  assignment.lesson_type ===
    'dialogue' &&
  Array.isArray(
    assignment.lesson_dialogue
  ) &&
  assignment.lesson_dialogue.length
) {

  url.searchParams.set(
    'type',
    'dialogue'
  );


  url.searchParams.set(
    'dialogue',
    JSON.stringify(
      assignment.lesson_dialogue
    )
  );
}

// YOUTUBE CLIP
// ========================================

const youtubeId =
  String(
    assignment.youtube_video_id ||
    ''
  ).trim();


if (
  /^[A-Za-z0-9_-]{11}$/.test(
    youtubeId
  )
) {

  url.searchParams.set(
    'youtube_id',
    youtubeId
  );


  const youtubeStart =
    Number(
      assignment.youtube_start_seconds
    );


  if (
    Number.isFinite(
      youtubeStart
    ) &&
    youtubeStart >=
      0
  ) {

    url.searchParams.set(
      'youtube_start',
      String(
        youtubeStart
      )
    );
  }


  const youtubeEnd =
    Number(
      assignment.youtube_end_seconds
    );


  if (
    assignment.youtube_end_seconds !==
      null &&
    assignment.youtube_end_seconds !==
      undefined &&
    Number.isFinite(
      youtubeEnd
    ) &&
    youtubeEnd >
      youtubeStart
  ) {

    url.searchParams.set(
      'youtube_end',
      String(
        youtubeEnd
      )
    );
  }


  url.searchParams.set(
    'youtube_loop',
    assignment.youtube_loop ===
      true
      ? '1'
      : '0'
  );
}

  // ========================================
  // OPEN WINDOW IMMEDIATELY
  // Safari / iPad popup-blocker protection
  // ========================================

  const popup =
    window.open(
      'about:blank',
      '_blank'
    );


  if (
    !popup
  ) {

    alert(
      t(
        'alertPopup'
      )
    );


    return;
  }


  // ========================================
  // 空白画面を出さない
  // ========================================

  showCopeakLaunchScreen(
    popup
  );


  // ========================================
  // AUDIO + IMAGE
  //
  // 直列ではなく同時取得。
  // Dashboardで先読み済みなら
  // Cacheから即取得。
  // ========================================

  let audioUrl, imageUrl;
  try {
    const [media] = await Promise.all([
      getAssignmentMediaUrls(assignment),
      ctx.demo
        ? Promise.resolve()
        : getDirectSyncLaunchManager().register(popup, assignment.id, launchNonce)
    ]);
    ({ audioUrl, imageUrl } = media);
  } catch (error) {
    reportFailure(assignment.id, 'launch_preparation_failed', error);
    popup.close();
    alert(`Classroomとの連携準備に失敗しました。再度開いてください：${error.message || error}`);
    return;
  }
  if (popup.closed) return;


  let modelAudioNotice = null;
  if (assignment.audio_object_key && !audioUrl) {
    const audioState = getAssignmentAudioState(assignment);

    // The server intentionally denies expired audio (410). There is no
    // point retrying it, but losing MP3 must not block reading practice.
    if (audioState.status !== 'expired') {
      assignmentMediaUrlCache.delete(String(assignment.id));
      try {
        const retry = await getAssignmentMediaUrls(assignment);
        audioUrl = retry.audioUrl;
        imageUrl ||= retry.imageUrl;
      } catch (error) {
        console.warn('[Copeak Classroom] model audio retry failed:', error);
      }
    }

    if (!audioUrl) {
      const expired = audioState.status === 'expired';
      reportFailure(assignment.id, expired ? 'model_audio_expired' : 'model_audio_unavailable');
      modelAudioNotice = activeLanguage === 'ja'
        ? expired
          ? 'モデル音声の利用期限（14日）が切れています。先生に再登録を依頼してください。教材は開きますので、利用可能なAI音声で練習できます。'
          : 'モデル音声を取得できませんでした。先生に知らせてください。教材は開きますので、利用可能なAI音声で練習できます。'
        : expired
          ? 'The original recording has expired. Ask your teacher to re-upload it. You can continue with available AI voice practice.'
          : 'The original recording could not be loaded. Tell your teacher. You can continue with available AI voice practice.';
    }
  }


  if (
    audioUrl
  ) {

    url.searchParams.set(
      'audioUrl',
      audioUrl
    );
  }


  if (
    imageUrl
  ) {

    url.searchParams.set(
      'image_url',
      imageUrl
    );
  }


  // ========================================
  // NAVIGATE TO COPEAK
  // ========================================

  // COPEAK_DELIVERY_SAFETY_V1
  const deliveryCheck = reviewDeliveryUrl(url);

  if (deliveryCheck.omitJapanese) {
    url.searchParams.delete('jpn');
  }

  if (reviewDeliveryUrl(url).tooLong) {
    reportFailure(assignment.id, 'delivery_too_long');
    popup.close();

    alert(activeLanguage === 'en'
      ? 'This lesson is too long to open. Please ask your teacher to divide it into smaller lessons.'
      : 'この教材は文章量が多く、このままでは開けません。先生に教材を分けてもらってください。');

    return;
  }

  popup.location.replace(url.toString());
  if (modelAudioNotice) alert(modelAudioNotice);
}


// ==========================================
// DEMO SUBMIT
// ==========================================

function demoSubmit(
  id
) {

  submissions.push(
    {

      id:
        `demo-new-${Date.now()}`,

      student_id:
        's1',

      assignment_id:
        id,

      accuracy:
        92,

      wpm:
        118,

      comprehension:
        88,

      attempt_no:
        1,

      submitted_at:
        new Date()
          .toISOString()
    }
  );


  render();
}


// ==========================================
// SAVE COPEAK RESULT
// ==========================================

async function saveCopeakResult(
  data,
  event
) {

  if (
    !ctx ||
    ctx.demo ||
    !ctx.user
  ) {

    return;
  }


  const assignment =
    assignments.find(
      item =>
        item.id ===
        data.assignmentId
    );


  if (
    !assignment
  ) {

    console.warn(
      '[Copeak Classroom] Unknown assignment:',
      data.assignmentId
    );


    return;
  }


  const now =
    new Date();


  const release =
    new Date(
      assignment.release_at
    );


  const due =
    new Date(
      assignment.due_at
    );


  // ========================================
  // RELEASE CHECK
  // ========================================

  if (
    now <
      release
  ) {

    alert(
      t(
        'alertNotOpen'
      )
    );


    return;
  }


  // ========================================
  // DEADLINE CHECK
  // ========================================

  if (
    now >=
      due
  ) {

    alert(
      t(
        'alertSaveClosed'
      )
    );


    return;
  }


  const resultId =
    String(
      data.resultId ||
      ''
    );


  // ========================================
  // DUPLICATE PREVENTION
  // ========================================

  if (
    resultId &&
    processedResultIds.has(
      resultId
    )
  ) {

    return;
  }


  if (
    savingAssignments.has(
      data.assignmentId
    )
  ) {

    return;
  }


  // ========================================
  // VALUES
  // ========================================

  const accuracy =
    Number(
      data.accuracy
    );


  const wpm =
    Number(
      data.wpm
    );


  const comprehension =
    Number(
      data.comprehension
    );


  // ========================================
  // VALUE CHECK
  // ========================================

  if (
    !Number.isFinite(
      accuracy
    ) ||
    accuracy <
      0 ||
    accuracy >
      100
  ) {

    return;
  }


  if (
    !Number.isFinite(
      wpm
    ) ||
    wpm <
      0
  ) {

    return;
  }


  if (
    !Number.isFinite(
      comprehension
    ) ||
    comprehension <
      0 ||
    comprehension >
      100
  ) {

    return;
  }


  savingAssignments.add(
    data.assignmentId
  );


  try {

    // ======================================
    // ATTEMPT NO.
    // ======================================

    const attempts =
      submissions
        .filter(
          submission =>
            submission.assignment_id ===
            data.assignmentId
        )
        .map(
          submission =>
            Number(
              submission.attempt_no
            ) ||
            1
        );


    const attemptNo =
      attempts.length

        ? Math.max(
            ...attempts
          ) +
          1

        : 1;


    // ======================================
    // SAVE ROW
    // ======================================

    // ======================================
    // PRACTICE MODE RESULT VALUES
    // ======================================

    const requestedPracticeMode =
      String(
        data.practiceMode ||
        'reading'
      )
        .toLowerCase();


    const practiceMode =
      [
        'reading',
        'paced',
        'vanish',
        'shadowing'
      ]
        .includes(
          requestedPracticeMode
        )

        ? requestedPracticeMode

        : 'reading';


    const pacedValue =
      Number(
        data.pacedTargetWpm
      );


    const pacedTargetWpm =
      (
        practiceMode ===
          'paced' &&
        Number.isInteger(
          pacedValue
        ) &&
        pacedValue >= 40 &&
        pacedValue <= 300
      )

        ? pacedValue

        : null;


    const vanishValue =
      Number(
        data.vanishLevel
      );


    const vanishLevel =
      (
        practiceMode ===
          'vanish' &&
        Number.isInteger(
          vanishValue
        ) &&
        vanishValue >= 1 &&
        vanishValue <= 5
      )

        ? vanishValue

        : null;

    const row = {
      ...( /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(resultId)
        ? { client_result_id: resultId } : {} ),

      assignment_id:
        data.assignmentId,

      student_id:
        ctx.user.id,

      accuracy,

      wpm,

      comprehension,

      score_version: data.scoreVersion === 'wcpm-v1' ? 'wcpm-v1' : 'legacy-comprehension',

      attempt_no:
        attemptNo,

      practice_mode:
        practiceMode,

      paced_target_wpm:
        pacedTargetWpm,

      vanish_level:
        vanishLevel,
      submitted_at:
        new Date()
          .toISOString()
    };


    // ======================================
    // SUPABASE
    // ======================================

    const { data: inserted, error } = await getClient('student')
      .from('submissions')
      .insert(row)
      .select()
      .single();

    let saved = inserted;
    if (error?.code === '23505' && row.client_result_id) {
      const duplicate = await getClient('student')
        .from('submissions')
        .select('*')
        .eq('client_result_id', row.client_result_id)
        .eq('student_id', ctx.user.id)
        .eq('assignment_id', data.assignmentId)
        .single();

      if (
        duplicate.error || !duplicate.data ||
        Number(duplicate.data.accuracy) !== Math.round(accuracy * 100) / 100 ||
        Number(duplicate.data.wpm) !== Math.round(wpm * 100) / 100 ||
        Number(duplicate.data.comprehension) !== Math.round(comprehension * 100) / 100 ||
        duplicate.data.practice_mode !== practiceMode ||
        duplicate.data.paced_target_wpm !== pacedTargetWpm ||
        duplicate.data.vanish_level !== vanishLevel
      ) {
        throw error;
      }
      saved = duplicate.data;
    } else if (error) {
      throw error;
    }

    if (!submissions.some(item => item.id === saved.id)) {
      submissions.push(saved);
    }


    if (
      resultId
    ) {

      processedResultIds.add(
        resultId
      );
    }


    // ======================================
    // REFRESH RANKING
    // ======================================

    await loadReadingRank();


    // ======================================
    // REFRESH DASHBOARD
    // ======================================

    render();


    // ======================================
    // RETURN RESULT TO COPEAK
    // ======================================

    if (
      event?.source &&
      typeof
        event.source.postMessage ===
        'function'
    ) {

      event.source.postMessage(
        {

          type:
            'copeak-classroom-saved',

          assignmentId:
            data.assignmentId,

          resultId
        },

        event.origin
      );
    }


    alert(
      `${t(
        'submitComplete'
      )} ` +
      `Accuracy ${Math.round(
        accuracy
      )}% / ` +
      `WPM ${Math.round(
        wpm
      )} / ` +
      `Reading Performance ${Math.round(
        comprehension
      )}/100`
    );
  }

  catch (
    error
  ) {

    reportFailure(data.assignmentId, 'submission_save_failed', error);

    console.error(
      '[Copeak Classroom] result save failed',
      error
    );


    alert(
      `${t(
        'saveFailed'
      )}: ${
        error.message ||
        error
      }`
    );
  }

  finally {

    savingAssignments.delete(
      data.assignmentId
    );
  }
}


// ==========================================
// RECEIVE COPEAK RESULT
// ==========================================

window.addEventListener(
  'message',
  event => {

    let copeakOrigin =
      '';


    try {

      copeakOrigin =
        new URL(
          window
            .COPEAK_CONFIG
            .copeakBaseUrl
        )
          .origin;
    }

    catch (
      error
    ) {

      return;
    }


    if (
      event.origin !==
      copeakOrigin
    ) {

      return;
    }


    const data = event.data;
    if (
      ctx && !ctx.demo &&
      typeof data?.type === 'string' &&
      data.type.startsWith('copeak-classroom-') &&
      data.type !== 'copeak-classroom-result'
    ) {
      void getDirectSyncLaunchManager().receive(event).catch(error => {
        reportFailure(data.assignmentId, 'dashboard_refresh_failed', error);
        console.warn(
          '[Copeak Classroom] Direct Sync dashboard refresh failed',
          error.message
        );
      });
      return;
    }


    if (
      !data ||
      data.type !==
        'copeak-classroom-result'
    ) {

      return;
    }


    saveCopeakResult(
      data,
      event
    );
  }
);


// ==========================================
// CLASS JOIN
// ==========================================

async function joinClass() {

  const code =
    $('#joinCode')
      .value
      .trim()
      .toUpperCase();


  const studentNumber =
    $('#joinStudentNumber')
      ?.value
      .trim() ||
    '';


  const pin =
    $('#joinPin')
      ?.value
      .trim() ||
    '';


  const msg =
    $('#joinMsg');


  msg.textContent =
    '';


  // ========================================
  // CLASS CODE
  // ========================================

  if (
    !code
  ) {

    msg.textContent =
      t(
        'joinCodeRequired'
      );


    return;
  }


  // ========================================
  // STUDENT NO + PIN
  // ========================================

  if (
    (
      studentNumber &&
      !pin
    ) ||
    (
      !studentNumber &&
      pin
    )
  ) {

    msg.textContent =
      t(
        'joinRosterRequired'
      );


    return;
  }


  const sb =
    getClient(
      'student'
    );


  let error;


  // ========================================
  // ROSTER AUTH
  // ========================================

  if (
    studentNumber &&
    pin
  ) {

    const result =
      await sb.rpc(
        'join_class_with_roster',
        {

          p_code:
            code,

          p_student_number:
            studentNumber,

          p_pin:
            pin
        }
      );


    error =
      result.error;
  }


  // ========================================
  // LEGACY CLASS CODE
  // ========================================

  else {

    const result =
      await sb.rpc(
        'join_class_by_code',
        {

          p_code:
            code
        }
      );


    error =
      result.error;
  }


  if (
    error
  ) {

    msg.textContent =
      error.message;


    return;
  }


  location.reload();
}


// ==========================================
// LOAD LIVE DATA
// ==========================================

async function loadLive() {

  const sb =
    getClient(
      'student'
    );

  const snapshot = await fetchClassroomSnapshot(
    sb, ctx.user.id, window.COPEAK_CONFIG?.enableStudentSnapshot === true
  );
  if (snapshot) {
    currentClass = snapshot.class;
    $('#className').textContent = currentClass.name;
    assignments = sortClassAssignments(snapshot.assignments);
    submissions = snapshot.submissions;
    manualScores = snapshot.manualScores;
    preservedPasses = snapshot.preservedPasses;
    // Keep ranking failure independent of the rest of the dashboard.
    await loadReadingRank();
    return;
  }


  // ========================================
  // CLASS MEMBERSHIP
  // ========================================

  // New class-level guidance setting; keep older databases readable until
  // the migration is applied, without masking unrelated membership errors.
  let { data: members, error: memberError } =
    await sb.from('class_members')
      .select('class_id,classes(id,name,school_id,learning_notice_mode)')
      .eq('student_id', ctx.user.id)
      .limit(1);
  if (memberError && /learning_notice_mode/i.test(String(memberError.message || ''))) {
    ({ data: members, error: memberError } =
      await sb.from('class_members')
        .select('class_id,classes(id,name,school_id)')
        .eq('student_id', ctx.user.id)
        .limit(1));
  }


  if (
    memberError
  ) {

    throw memberError;
  }


  // ========================================
  // NOT JOINED
  // ========================================

  if (
    !members
      ?.length
  ) {

    $('#mainApp')
      .classList
      .add(
        'hidden'
      );


    $('#joinPanel')
      .classList
      .remove(
        'hidden'
      );


    $('#joinBtn').onclick =
      joinClass;


    return;
  }


  // ========================================
  // CURRENT CLASS
  // ========================================

  currentClass =
    members[
      0
    ]
      .classes;


  $('#className').textContent =
    currentClass.name;


  // ========================================
// STUDENT CROSS-POSTING ASSIGNMENT LOAD
// ========================================

  // The display_order column is introduced in a separate migration.
  // Continue loading existing lessons if a preview runs against the older schema.
  let { data: assignmentClassRows, error: assignmentClassError } =
    await sb
      .from('assignment_classes')
      .select('assignment_id,display_order,class_assignment_no')
      .eq('class_id', currentClass.id);

  if (assignmentClassError?.code === '42703' &&
      String(assignmentClassError.message || '').includes('class_assignment_no')) {
    ({ data: assignmentClassRows, error: assignmentClassError } =
      await sb.from('assignment_classes')
        .select('assignment_id,display_order')
        .eq('class_id', currentClass.id));
  }
  if (assignmentClassError?.code === '42703' &&
      String(assignmentClassError.message || '').includes('display_order')) {
    ({ data: assignmentClassRows, error: assignmentClassError } =
      await sb
        .from('assignment_classes')
        .select('assignment_id')
        .eq('class_id', currentClass.id));
  }
  if (assignmentClassError) throw assignmentClassError;

  const assignmentIds =
    [
      ...new Set(
        (assignmentClassRows || [])
          .map(
            row =>
              row.assignment_id
          )
          .filter(Boolean)
      )
    ];


  let assignmentRows =
    [];


  if (
    assignmentIds.length
  ) {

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
        .in(
          'id',
          assignmentIds
        )
        .eq(
          'is_published',
          true
        )
        .order(
          'week_no'
        );


    if (
      assignmentError
    ) {

      throw assignmentError;
    }


    const orderById = new Map(
      (assignmentClassRows || []).map(row => [row.assignment_id, row.display_order])
    );
    const classNumberById = new Map(
      (assignmentClassRows || []).map(row => [row.assignment_id, row.class_assignment_no])
    );
    assignmentRows = (loadedAssignments || []).map(assignment => ({
      ...assignment,
      class_display_order: orderById.get(assignment.id) ?? null,
      class_assignment_no: classNumberById.get(assignment.id) ?? null
    }));
  }


  assignments =
    sortClassAssignments(assignmentRows);

// ========================================
  // SUBMISSIONS
  // ========================================

  // Fetch ALL attempts: Supabase defaults to a 1,000-row response limit.
  // Losing older qualifying readings would incorrectly revoke a PASS.
  const submissionRows = [];
  const submissionPageSize = 1000;
  for (let offset = 0; ; offset += submissionPageSize) {
    const { data: page, error: submissionError } = await sb
      .from('submissions')
      .select('*')
      .eq('student_id', ctx.user.id)
      .order('submitted_at', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + submissionPageSize - 1);

    if (submissionError) throw submissionError;
    submissionRows.push(...(page || []));
    if (!page || page.length < submissionPageSize) break;
  }
  submissions = submissionRows;

  // ========================================
  // TEACHER MANUAL SCORE OVERRIDES
  // ========================================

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
      .eq(
        'student_id',
        ctx.user.id
      );


  if (
    manualError
  ) {
    throw manualError;
  }


  manualScores =
    manualRows ||
    [];

  // Old PASS records were frozen when the one-reading rule was introduced.
  // They remain completed, regardless of later readings or target changes.
  const { data: previousPassRows, error: previousPassError } = await sb
    .from('assignment_preserved_passes')
    .select('assignment_id,student_id')
    .eq('student_id', ctx.user.id);
  if (previousPassError) throw previousPassError;
  preservedPasses = previousPassRows || [];

  await loadReadingRank();
}


// ==========================================
// START
// ==========================================

applyStaticLanguage();


(async () => {

  ctx =
    await requireUser(
      'student'
    );


  if (
    !ctx
  ) {

    return;
  }


  if (!ctx.demo) void flushClassroomDiagnostics(getClient('student'), ctx.user.id);

  $('#userName').textContent =
    ctx.profile
      ?.display_name ||
    'Student';


  // ========================================
  // DEMO
  // ========================================

  if (
    ctx.demo
  ) {

    currentClass = {

      id:
        'demo-class',

      name:
        '3年2組 English Course'
    };


    assignments =
      demoAssignments();


    submissions =
      demoSubmissions()
        .filter(
          item =>
            item.student_id ===
            's1'
        );


    $('#className').textContent =
      currentClass.name;


    $('#demoBanner')
      .classList
      .remove(
        'hidden'
      );


    $('#demoBanner').textContent =
      t(
        'demoBanner'
      );
  }


  // ========================================
  // LIVE
  // ========================================

  else {

    await loadLive();
  }


  render();


  // ========================================
  // COUNTDOWN CLOCK
  //
  // Supabase通信は発生しません。
  // 画面の残り時間だけを1秒ごとに更新します。
  // ========================================

  let lastClockSignature = '';
  const tick = () => {
    if (document.hidden) return;
    const signature = assignments.map(a => {
      const d = deadlineInfo(a);
      return [a.id, d.state, d.className, d.countdown, d.percent].join(':');
    }).join('|');
    if (signature !== lastClockSignature) {
      lastClockSignature = signature;
      render();
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { lastClockSignature = ''; tick(); }
  });
  setInterval(tick, 1000);
})()

.catch(
  error => {

    console.error(
      error
    );


    alert(
      error.message
    );
  }
);
