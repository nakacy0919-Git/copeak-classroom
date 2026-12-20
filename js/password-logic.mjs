export function validatePassword(password, confirmation, current = '') {
  if (password.length < 8) return '新しいパスワードは8文字以上にしてください。';
  if (password !== confirmation) return '確認用のパスワードが一致していません。';
  if (current && password === current) return '現在とは異なるパスワードを設定してください。';
  return '';
}

export async function verifiedTeacher(client) {
  const { data, error } = await client.auth.getUser();
  if (error || !data?.user?.email || data.user.is_anonymous) throw new Error('認証できませんでした。');
  const user = data.user;
  const profile = await client.from('profiles').select('role,teacher_status').eq('id', user.id).single();
  if (profile.error || profile.data?.role !== 'teacher') throw new Error('先生アカウントを確認できませんでした。');
  return { user, profile: profile.data };
}

export async function recoverTeacher(client, link) {
  if (link.error || link.type !== 'recovery') throw new Error('再設定リンクが無効です。');
  let result;
  if (link.accessToken && link.refreshToken) {
    result = await client.auth.setSession({access_token:link.accessToken,refresh_token:link.refreshToken});
  } else if (link.tokenHash) {
    result = await client.auth.verifyOtp({type:'recovery',token_hash:link.tokenHash});
  } else {
    throw new Error('再設定リンクが無効です。');
  }
  if (result.error || !result.data?.session) throw new Error('再設定リンクの有効期限が切れているか、使用済みです。');
  return verifiedTeacher(client);
}

export async function changeTeacherPassword(client, identity, current, password) {
  const result = await client.auth.signInWithPassword({email:identity.user.email,password:current});
  if (result.error || result.data?.user?.id !== identity.user.id) throw new Error('現在のパスワードが正しくないか、認証できませんでした。');
  const verified = await verifiedTeacher(client);
  if (verified.user.id !== identity.user.id) throw new Error('アカウントが一致しません。');
  const updated = await client.auth.updateUser({password});
  if (updated.error) throw updated.error;
  return updated;
}
