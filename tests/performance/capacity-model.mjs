// Phase 7 scenario model. No network, credentials or actual load generation.
const num=(name,defaultValue)=>{const arg=process.argv.find(x=>x.startsWith('--'+name+'='));const n=arg?Number(arg.split('=')[1]):defaultValue;if(!Number.isFinite(n)||n<0)throw Error('Invalid '+name);return n;};
const days=num('days',30),core=num('core-requests',12),lessonImages=num('lesson-images',10),homeOld=num('home-old',130),homeNew=num('home-new',20),imageKB=num('image-kb',115),miss=num('r2-miss-rate',0.1),other=num('other-project-monthly-requests',0),sessionMinutes=num('session-minutes',30),pollSeconds=num('poll-seconds',75);
if(miss>1||pollSeconds<=0)throw Error('Invalid ratio or interval');
const tiers=[{requests:1e6,usd:0},{requests:10e6,usd:20},{requests:50e6,usd:100},{requests:150e6,usd:300}];
const tier=n=>tiers.find(x=>n<=x.requests)||{requests:null,usd:null};
function scenario(daily){
  const monthly=daily*days;
  const oldVercel=monthly*(core+homeOld+lessonImages);
  const currentVercel=monthly*(core+homeNew+lessonImages);
  const afterR2=monthly*core;
  const r2Reads=monthly*(homeNew+lessonImages)*miss;
  const r2ReadUsd=Math.max(0,Math.ceil((r2Reads-10e6)/1e6))*.36;
  const polls=daily*sessionMinutes*60/pollSeconds;
  return {daily,monthly,oldVercel,currentVercel,afterR2,estimatedCurrentTier:tier(currentVercel+other),estimatedR2Tier:tier(afterR2+other),r2Reads,r2ReadUsd,mediaGBOffloaded:monthly*(homeNew+lessonImages)*imageKB/1e6,picspeakPollRPCsPerDay:polls,legacyPollCallsPerDay:polls*3,peakPollRps:daily*.1/pollSeconds};
}
console.log(JSON.stringify({assumptions:{days,core,lessonImages,homeOld,homeNew,imageKB,miss,other,sessionMinutes,pollSeconds,note:'PicSpeak users and Classroom polling are separate stress scenarios, not additive predictions. CDN tier estimates are team-level with other project load supplied separately; exclude all non-CDN fees.'},scenarios:[1000,10000,50000,100000].map(scenario)},null,2));
