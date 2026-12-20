import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { getClient, isConfigured, demoRole } from './supabase.js';
import { validatePassword, verifiedTeacher, recoverTeacher, changeTeacherPassword } from './password-logic.mjs';

const $ = id => document.getElementById(id);
const mode = new URLSearchParams(location.search).get('mode');
const link = window.passwordPageLink || {};
delete window.passwordPageLink;
const requestForm = $('requestForm');
const passwordForm = $('passwordForm');
let client, identity, teacherClient, activeMode;

function message(text, kind = 'info') {
  $('status').textContent = text;
  $('status').dataset.kind = kind;
  $('status').hidden = false;
}
function setBusy(form, busy) {
  for (const element of form.elements) element.disabled = busy;
}
function requestView() {
  activeMode = 'request';
  $('heading').textContent = 'パスワード再設定';
  $('description').textContent = '登録したメールアドレスへ、再設定用のリンクを送信します。';
  requestForm.hidden = false;
  passwordForm.hidden = true;
}
function passwordView(change) {
  activeMode = change ? 'change' : 'recovery';
  $('heading').textContent = change ? 'パスワード変更' : '新しいパスワードを設定';
  $('description').textContent = change
    ? '現在のパスワードを確認して、新しいパスワードを設定します。変更後は新しいパスワードでログインしてください。'
    : 'メール認証が完了しました。新しいパスワードを設定してください。';
  $('currentField').hidden = !change;
  $('currentPassword').required = change;
  if (change) {
    $('backLink').href = identity.profile.teacher_status === 'approved' ? 'teacher.html' : 'teacher-pending.html';
    $('backLink').textContent = '先生用画面へ戻る';
  }
  requestForm.hidden = true;
  passwordForm.hidden = false;
}
function errorMessage(error) {
  const code = error?.code || '';
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || error?.status === 429) return '送信回数の制限に達しました。少し時間をおいて再度お試しください。';
  if (code === 'weak_password') return 'より長く、推測されにくいパスワードを設定してください。';
  if (code === 'same_password') return '現在とは異なるパスワードを設定してください。';
  if (code === 'reauthentication_needed' || code === 'session_expired' || code === 'session_not_found') return '認証の有効期限が切れています。再度ログインするか、再設定メールを送信してください。';
  return '処理を完了できませんでした。入力内容と通信状況を確認して再度お試しください。';
}
async function init() {
  if (!isConfigured()) {
    $('description').textContent = '認証サービスへ接続できません。';
    return;
  }
  const c = window.COPEAK_CONFIG;
  // Never persist recovery or reauthentication sessions in the student's or teacher's storage.
  client = createClient(c.supabaseUrl,c.supabaseAnonKey,{auth:{
    persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,
    storageKey:'copeak-classroom-password-transient',flowType:'implicit'
  }});
  if (link.type === 'recovery' || link.error || link.accessToken || link.tokenHash) {
    try {
      identity = await recoverTeacher(client, link);
      passwordView(false);
    } catch {
      requestView();
      message('再設定リンクの有効期限が切れているか、使用済みです。新しいメールを送信してください。','error');
    } finally {
      for (const key of Object.keys(link)) delete link[key];
    }
    return;
  }
  if (mode === 'change') {
    try {
      if (demoRole()) throw new Error('demo');
      teacherClient = getClient('teacher');
      identity = await verifiedTeacher(teacherClient);
      passwordView(true);
    } catch {
      requestView();
      message('パスワード変更には先生アカウントでのログインが必要です。再設定メールを送ることもできます。','error');
    }
  } else requestView();
}

requestForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!client || activeMode !== 'request') return;
  const email = $('resetEmail').value.trim();
  if (!email) return;
  setBusy(requestForm,true);
  try {
    // Use the existing application root as the recovery callback. The index routes the recovery hash before auth initialization.
    const redirectTo = new URL('./', location.href).href;
    const { error } = await client.auth.resetPasswordForEmail(email,{redirectTo});
    if (error) throw error;
    message('該当するアカウントがある場合、再設定メールが届きます。迷惑メールフォルダもご確認ください。リンクを開くと新しいパスワードを設定できます。');
  } catch (error) {
    message(errorMessage(error),'error');
  } finally {
    setBusy(requestForm,false);
  }
});
$('reveal').addEventListener('change', () => {
  for (const id of ['currentPassword','newPassword','confirmPassword']) $(id).type = $('reveal').checked ? 'text' : 'password';
});
passwordForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!client || !identity || !['change','recovery'].includes(activeMode)) return;
  const change = activeMode === 'change';
  const current = change ? $('currentPassword').value : '';
  const password = $('newPassword').value;
  const validation = validatePassword(password,$('confirmPassword').value,current);
  if (validation) { message(validation,'error'); return; }
  setBusy(passwordForm,true);
  try {
    if (change) {
      try {
        await changeTeacherPassword(client,identity,current,password);
      } catch (error) {
        if (error?.message === '現在のパスワードが正しくないか、認証できませんでした。') {
          message(error.message,'error'); return;
        }
        throw error;
      }
    } else {
      const verified = await verifiedTeacher(client);
      if (verified.user.id !== identity.user.id) throw new Error('identity mismatch');
      const {error} = await client.auth.updateUser({password});
      if (error) throw error;
    }
    // Best effort revoke refresh sessions after the password has already been changed.
    try { await client.auth.signOut({scope:'global'}); } catch {}
    try {
      const stored = teacherClient || getClient('teacher');
      const {data} = await stored.auth.getSession();
      if (data?.session?.user?.id === identity.user.id) await stored.auth.signOut({scope:'local'});
    } catch {}
    passwordForm.reset();
    passwordForm.hidden = true;
    activeMode = 'done';
    $('heading').textContent = '設定が完了しました';
    $('description').textContent = '新しいパスワードで先生ログイン画面からログインしてください。';
    $('backLink').href = 'index.html?role=teacher';
    $('backLink').textContent = '先生ログイン画面へ進む';
    message('パスワードを更新しました。クラス・課題・成績情報は変更されません。');
  } catch (error) {
    message(errorMessage(error),'error');
  } finally {
    setBusy(passwordForm,false);
  }
});
init().catch(() => { requestView(); message('認証状態を確認できませんでした。再度お試しください。','error'); });
