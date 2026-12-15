// Student-only dashboard read optimization. No changes to writes, teacher queries or RLS.
export const PROGRESS_FIELDS='assignment_id,challenge_meaning_count,challenge_complete_count,completed_rounds,round_completed_at';
export async function readStudentVocabulary(sb,uid,summary){
  const relation='vocadash_progress!vocadash_progress_assignment_id_fkey';
  const result=await sb.from('vocadash_assignments')
    .select(summary+',progress:'+relation+'('+PROGRESS_FIELDS+',student_id)')
    .eq('progress.student_id',uid).order('due_at',{ascending:false}).limit(200);
  if(!result.error){
    const rows=[],assignments=(result.data||[]).map(({progress,...a})=>{
      if(!Array.isArray(progress)||progress.length>1||progress.some(p=>p.student_id!==uid||p.assignment_id!==a.id))throw Error('VocaDash progress identity mismatch');
      for(const {student_id,...row} of progress)rows.push(row);
      return a;
    });
    return {assignments,rows};
  }
  // Only schema relationship errors use the old query. Do not bypass permissions.
  if(!['PGRST200','PGRST201','PGRST204'].includes(result.error.code))throw Error(result.error.message);
  const a=await sb.from('vocadash_assignments').select(summary).order('due_at',{ascending:false}).limit(200);
  if(a.error)throw Error(a.error.message);
  const assignments=a.data||[];
  const p=assignments.length?await sb.from('vocadash_progress').select(PROGRESS_FIELDS).eq('student_id',uid).in('assignment_id',assignments.map(x=>x.id)):{data:[]};
  if(p.error)throw Error(p.error.message);
  return {assignments,rows:p.data||[]};
}
// Read-only refresh backoff. No write, scoring, credential or login path is throttled.
export function createVocabularyRefreshGate({run,visible=()=>true,online=()=>true,now=()=>Date.now(),later=setTimeout,cancel=clearTimeout,random=Math.random,interval=30000,onDeferred=()=>{}}){
  let active=null,timer=null,last=-Infinity,queued=false,epoch=0,failures=0,retryAfter=0;
  function clearTimer(){if(timer!==null){cancel(timer);timer=null;}}
  function schedule(wait){if(timer===null&&visible()&&online())timer=later(()=>{timer=null;void request();},Math.max(0,wait));}
  function request(force=false){
    if(!online()){clearTimer();onDeferred('offline',0);return Promise.resolve();}
    if(force)clearTimer();
    if(active){if(force)queued=true;return active;}
    if(!force&&!visible())return Promise.resolve();
    const backoff=retryAfter-now();
    if(backoff>0){onDeferred('backoff',backoff);schedule(backoff);return Promise.resolve();}
    const wait=interval-(now()-last);
    if(!force&&wait>0){schedule(wait);return Promise.resolve();}
    clearTimer();
    const started=epoch;
    active=Promise.resolve().then(()=>run(()=>started===epoch)).then(result=>{
      if(started!==epoch)return;
      last=now();
      if(result===false){
        failures=Math.min(failures+1,6);
        retryAfter=now()+Math.min(300000,10000*2**(failures-1))+Math.floor(random()*5000);
        schedule(retryAfter-now());
      }else{failures=0;retryAfter=0;}
    }).finally(()=>{
      active=null;
      if(queued){queued=false;void request(true);}
    });
    return active;
  }
  function invalidate(){epoch++;last=-Infinity;failures=0;retryAfter=0;clearTimer();}
  function reconnect(){clearTimer();if(visible()&&online())schedule(1000+Math.floor(random()*4000));}
  function disconnect(){clearTimer();}
  return {request,invalidate,reconnect,disconnect};
}
