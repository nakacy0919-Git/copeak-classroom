// Offline aggregate traffic assessment. No credentials, IPs, student IDs, network
// requests, automated blocking, or billing-setting changes. Feed equal time windows.
const fs=require('node:fs');
const metrics=['edgeRequests','functionInvocations','transferBytes','supabaseRequests'];
function assessTraffic(input){
 const {current,baseline,minutes,baselineMinutes=minutes}=input;
 if(!current||!baseline||!Number.isFinite(minutes)||minutes<=0||minutes!==baselineMinutes)throw Error('Use comparable, equal-duration traffic windows');
 const findings=[];
 for(const metric of metrics){
  if(current[metric]===undefined&&baseline[metric]===undefined)continue;
  const n=current[metric],b=baseline[metric];
  if(!Number.isSafeInteger(n)||!Number.isSafeInteger(b)||n<0||b<0)throw Error('Invalid metric: '+metric);
  // Volume floors avoid escalating tiny baselines. No IP-based classification.
  const floor=metric==='transferBytes'?50*1024*1024:metric==='functionInvocations'?100:500;
  const ratio=b>0?n/b:null;
  const severity=n<floor?'normal':b===0?'review':ratio>=5&&n-b>=floor?'urgent':ratio>=2&&n-b>=floor?'review':'normal';
  findings.push({metric,current:n,baseline:b,ratio,severity});
 }
 if(!findings.length)throw Error('No comparable metrics');
 return {minutes,severity:findings.some(f=>f.severity==='urgent')?'urgent':findings.some(f=>f.severity==='review')?'review':'normal',findings,action:'review-only; correlate active users, route mix and errors; never block a school IP automatically'};
}
if(require.main===module){try{const input=JSON.parse(fs.readFileSync(process.argv[2]||0,'utf8'));console.log(JSON.stringify(assessTraffic(input),null,2));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={assessTraffic};
