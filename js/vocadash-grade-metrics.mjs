// Only stored course achievements, not inferred pronunciation scores.
export function gradeMetrics(wordCount,row){
 const total=Math.max(0,Number(wordCount)||0)*4;
 const safe=n=>Math.max(0,Math.min(total,Math.floor(Number(n)||0)));
 const meaning=safe(row?.challenge_meaning_count),reading=safe(row?.challenge_complete_count);
 const rounds=Math.max(0,Math.min(4,Math.floor(Number(row?.completed_rounds)||0)));
 const percentage=n=>total?Math.floor(n*100/total):0;
 const passed=total>0&&meaning===total&&reading===total&&rounds===4;
 return {accuracy:averageAccuracy([row]),total,meaning,reading,rounds,meaningPct:percentage(meaning),readingPct:percentage(reading),progressPct:percentage(reading),passed,status:passed?'合格':meaning||reading?'学習中':'未着手',updatedAt:row?.updated_at||null};
}
export function rosterRows(members,roster,progress,wordCount){
 const names=new Map(roster.filter(r=>r.linked_student_id).map(r=>[r.linked_student_id,r]));
 const records=new Map(progress.map(r=>[r.student_id,r]));
 const number=v=>{const s=String(v??'').normalize('NFKC').trim();return /^\d+$/.test(s)&&Number(s)>0?Number(s):Infinity};
 return [...new Map(members.map(m=>[m.student_id,m])).values()].map(m=>{const r=names.get(m.student_id);return {id:m.student_id,name:r?.display_name||m.profiles?.display_name||'登録済み生徒',number:r?.student_number||'',...gradeMetrics(wordCount,records.get(m.student_id))};}).sort((a,b)=>{const x=number(a.number),y=number(b.number);return (x===y?0:x<y?-1:1)||a.name.localeCompare(b.name,'ja',{numeric:true})||a.id.localeCompare(b.id)});
}
export const csvCell=value=>{let s=String(value??'');if(/^[\s]*[=+@\-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};

// Null targets preserve the original whole-class assignment behavior.
export function targetMembers(members,targets){if(targets==null)return members;const ids=new Set(Array.isArray(targets)?targets:[]);return members.filter(m=>ids.has(m.student_id));}

export function accuracyTotals(row){let count=0,sum=0;for(const x of Object.values(row?.reading_sessions||{})){if(Number.isInteger(x?.count)&&x.count>0&&Number.isInteger(x.sum)&&x.sum>=0&&x.sum<=x.count*100){count+=x.count;sum+=x.sum;}}return {count,sum};}
export function averageAccuracy(rows){const t=rows.reduce((a,r)=>{const x=accuracyTotals(r);return {count:a.count+x.count,sum:a.sum+x.sum}}, {count:0,sum:0});return t.count?Math.round(t.sum/t.count*10)/10:null;}
export const accuracyLabel=n=>n==null?'—':n+'%';
