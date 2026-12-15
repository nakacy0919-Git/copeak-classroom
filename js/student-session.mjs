// Keep server-side user validation on every explicit resume. No cached identity,
// PIN or student record is used as proof of authentication.
export function classroomPageRole(pathname) {
  const path=String(pathname||'').toLowerCase().replace(/\/+$/,'');
  if(/\/teacher(?:\.html)?$/.test(path)) return 'teacher';
  if(/\/student(?:\.html)?$/.test(path)) return 'student';
  return null;
}
export async function validateSavedStudent(sb) {
  const {data:sessionData,error:sessionError}=await sb.auth.getSession();
  if(sessionError) return {status:'unavailable'};
  if(!sessionData?.session) return {status:'missing'};
  const {data:authData,error:userError}=await sb.auth.getUser();
  const user=authData?.user;
  if(userError || !user) {
    // Network failures must not destroy a still-valid saved session.
    if(userError && ![401,403].includes(userError.status) && !['session_not_found','user_not_found','bad_jwt','refresh_token_not_found'].includes(userError.code)) return {status:'unavailable'};
    return {status:'invalid'};
  }
  // Verified FK class_members.student_id -> profiles.id. Both tables retain RLS.
  const {data:rows,error}=await sb.from('class_members')
    .select('class_id,student_id,profiles!class_members_student_id_fkey(display_name,role)')
    .eq('student_id',user.id).limit(1);
  if(error) return {status:'unavailable'};
  const membership=rows?.[0];
  const profile=membership?.profiles;
  if(!membership || membership.student_id!==user.id || profile?.role!=='student') return {status:'invalid'};
  return {status:'valid',user,profile};
}
