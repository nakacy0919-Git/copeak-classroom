// A credential is transferred only to the exact popup opened for this launch.
// No access/refresh token or submission credential is put in a URL.
export function createSyncLaunchManager({ client, studentId, copeakOrigin, onSynced }) {
  const launches = new Map();
  // Duplicate result notifications must not repeatedly query the gradebook.
  const synced = new Map();
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  async function register(popup, assignmentId, nonce) {
    for (const [key, item] of launches) if (item.popup.closed) launches.delete(key);
    const { data, error } = await client.rpc('issue_assignment_submission_credential', {
      p_assignment_id: assignmentId
    });
    if (error) throw error;
    if (!data || data.assignmentId !== assignmentId || data.studentId !== studentId) {
      throw new Error('Submission credential identity mismatch');
    }
    launches.set(nonce, { popup, assignmentId, credential: data });
  }
  async function receive(event) {
    if (event.origin !== copeakOrigin) return false;
    const message = event.data;
    const launch = launches.get(message?.nonce);
    if (!launch || event.source !== launch.popup || message.assignmentId !== launch.assignmentId) return false;
    if (message.type === 'copeak-classroom-sync-ready' && launch.credential) {
      launch.popup.postMessage({ type: 'copeak-classroom-credential', nonce: message.nonce,
        credential: launch.credential }, copeakOrigin);
      return true;
    }
    if (message.type === 'copeak-classroom-credential-received') {
      launch.credential = null;
      return true;
    }
    if (message.type === 'copeak-classroom-direct-synced' && uuid.test(message.resultId || '')) {
      const key = message.assignmentId + ':' + message.resultId;
      if (synced.has(key)) { await synced.get(key); return true; }
      const job = Promise.resolve().then(() => onSynced(message));
      synced.set(key, job);
      try { await job; } catch (error) { if (synced.get(key) === job) synced.delete(key); throw error; }
      while (synced.size > 256) synced.delete(synced.keys().next().value);
      return true;
    }
    return false;
  }
  return { register, receive };
}
