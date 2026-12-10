// Same per-word spacing as VocaDash courseMission.js. No additional storage.
const gaps=[0,120000,300000,900000];
const valid=new Set([0,1,3,5,7,9,11,13,15]);
export function assignmentReadiness(wordCount,row,now=Date.now()){
 const total=Math.max(0,Number(wordCount)||0),marks=row?.marks||{},times=row?.review_at||{};
 const entries=Object.entries(marks).filter(([,mark])=>valid.has(mark)).slice(0,total);
 let ready=Math.max(0,total-entries.length),nextReviewAt=ready?0:null;
 for(const [id,mark] of entries){const completed=Math.floor((mark+1)/4),meaning=Math.floor((mark+3)/4);if(completed>=4)continue;
 const due=meaning>completed||completed===0?0:(Number(times[id])||0)+gaps[completed];
 if(due<=now)ready++;
 if(nextReviewAt===null||due<nextReviewAt)nextReviewAt=due;
 }
 return {ready,nextReviewAt};
}
export function activeIncomplete(a,row){return Number(a.word_count)>0&&Number(row?.challenge_complete_count||0)<Number(a.word_count)*4;}
