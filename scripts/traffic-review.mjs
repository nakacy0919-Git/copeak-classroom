// Offline aggregate traffic triage. No network calls, identifiers, automatic blocks or charges.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const integer=(value,name)=>{if(!Number.isSafeInteger(value)||value<0)throw Error('Invalid '+name);return value;};
const median=values=>{const a=[...values].sort((x,y)=>x-y);const mid=Math.floor(a.length/2);return a.length%2?a[mid]:(a[mid-1]+a[mid])/2;};
const count=(obj,key)=>obj[key]===undefined?null:integer(obj[key],key);
export function assessTraffic(input){
 const now=input.current||{}, requests=integer(now.requests,'current.requests');
 if(input.windowMinutes!==5)throw Error('Use complete five-minute windows');
 const prior=(input.baseline||[]).map(x=>integer(x,'baseline requests'));
 const base=prior.length>=3?median(prior):null;
 const ratio=base===null||base===0?null:requests/base;
 const absolute=integer(input.absoluteThreshold??3000,'absoluteThreshold');
 const spike=requests>=absolute||(base!==null&&requests>=500&&requests>=Math.max(1,base)*3);
 const joins=count(now,'successfulJoins'),active=count(now,'authenticatedUsers'),rejects=count(now,'rejectedRequests'),staticRequests=count(now,'staticRequests');
 if(rejects!==null&&rejects>requests||staticRequests!==null&&staticRequests>requests)throw Error('Invalid request breakdown');
 const signs=[];
 if(spike)signs.push('request-volume-spike');
 if(joins!==null&&joins>=20||active!==null&&active>=40)signs.push('legitimate-classroom-activity-present');
 if(rejects!==null&&requests>0&&rejects/requests>=0.5)signs.push('high-rejection-share');
 if(staticRequests!==null&&requests>0&&staticRequests/requests>=0.8)signs.push('static-assets-dominate');
 if(base===null)signs.push('insufficient-matched-baseline');
 const limits=input.monthlyLimits||{},totals=input.monthToDate||{},budget=[];
 for(const key of ['edgeRequests','transferBytes','functionInvocations']){
  if(limits[key]===undefined||totals[key]===undefined)continue;
  const limit=integer(limits[key],key+' limit'),total=integer(totals[key],key+' used');
  if(!limit)throw Error('Limit must be positive');
  const share=total/limit;
  budget.push({metric:key,used:total,limit,percent:Math.round(share*1000)/10,level:share>=1?'exceeded':share>=0.8?'warning':'below-warning'});
 }
 const review=spike||signs.includes('high-rejection-share')||budget.some(x=>x.level!=='below-warning');
 return {level:review?'review':base===null?'insufficient-data':'no-threshold-crossed',requests,baselineMedian:base,ratio,signs,budget,action:review?'inspect CDN paths, auth outcomes and school schedule; do not block by IP':'continue observation',automaticBlocking:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const input=JSON.parse(readFileSync(process.argv[2]||0,'utf8'));
 console.log(JSON.stringify(assessTraffic(input),null,2));
}
