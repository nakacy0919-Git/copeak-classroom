// Page-local cache of authorized rows. Hashes are change detectors, not credentials.
export function createStudentDeltaCache({reading=false}={}) {
  let rows = new Map();
  return {
    size: () => rows.size,
    clear: () => rows.clear(),
    manifest: () => Object.fromEntries([...rows].map(([key, entry]) => [key, entry.hash])),
    apply(payload) {
      if (!Array.isArray(payload?.changed) || !Array.isArray(payload?.removed)) {
        throw Error('Invalid student delta response');
      }
      const next = new Map(rows);
      for (const key of payload.removed) {
        if (typeof key !== 'string') throw Error('Invalid delta removal');
        next.delete(key);
      }
      for (const entry of payload.changed) {
        const kind=entry?.key?.[0];
        const id=kind==='m'||kind==='p'?entry?.row?.assignment_id:entry?.row?.id;
        if (!entry || !(reading ? /^[armp]:[0-9a-f-]+$/i : /^[ar]:[0-9a-f-]+$/i).test(entry.key) ||
            !/^[0-9a-f]{32}$/.test(entry.hash) ||
            entry.key.slice(2) !== String(id)) {
          throw Error('Invalid student delta row');
        }
        next.set(entry.key, { hash: entry.hash, row: entry.row });
      }
      rows = next;
      const assignments = [], attempts = [], manualScores = [], preservedPasses = [];
      const groups={a:assignments,r:attempts,m:manualScores,p:preservedPasses};
      for (const [key, entry] of rows) groups[key[0]].push(entry.row);
      assignments.sort((a,b) => (a.due_at == null ? Infinity : Date.parse(a.due_at)) -
        (b.due_at == null ? Infinity : Date.parse(b.due_at)) || a.id.localeCompare(b.id));
      attempts.sort((a,b) => (a.recorded_at == null ? Infinity : Date.parse(a.recorded_at)) <
        (b.recorded_at == null ? Infinity : Date.parse(b.recorded_at)) ? 1 :
        (a.recorded_at == null ? Infinity : Date.parse(a.recorded_at)) >
        (b.recorded_at == null ? Infinity : Date.parse(b.recorded_at)) ? -1 : a.id.localeCompare(b.id));
      if(reading){
        attempts.sort((a,b)=>(a.submitted_at==null?Infinity:Date.parse(a.submitted_at))-
          (b.submitted_at==null?Infinity:Date.parse(b.submitted_at))||a.id.localeCompare(b.id));
        return {assignments,submissions:attempts,manualScores,preservedPasses,changed:payload.changed.length>0||payload.removed.length>0};
      }
      return { assignments, attempts, changed: payload.changed.length > 0 || payload.removed.length > 0 };
    }
  };
}
