// Optional snapshot RPC. Default off until the database migration has passed RLS tests.
// Do not persist student data or cache results between refreshes.
export async function fetchClassroomSnapshot(client, studentId, enabled = false) {
  if (!enabled || !studentId) return null;
  const {data, error} = await client.rpc('get_my_classroom_snapshot_v1');
  if (error) {
    // A rolling deployment may briefly have the new client and old DB schema.
    if (['PGRST202', '42883'].includes(error.code)) return null;
    throw error;
  }
  if (data?.status === 'fallback') return null;
  if (data?.status !== 'ok' || !data.class?.id ||
      !['assignments','submissions','manualScores','preservedPasses'].every(k=>Array.isArray(data[k]))) {
    throw new Error('Invalid Classroom snapshot response');
  }
  for (const key of ['submissions','manualScores','preservedPasses']) {
    if (data[key].some(row=>row.student_id !== studentId)) {
      throw new Error('Classroom snapshot identity mismatch');
    }
  }
  return data;
}
