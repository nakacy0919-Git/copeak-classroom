// Step validation is shared by navigation and the final publish action.
export function validateDeliveryStep(step,s){
 if((step===0||step===3)&&(!s.selection?.word_ids?.length||s.selection.word_ids.length>500))return '配信する教材を選択してください。';
 if(step===1||step===3){
  if(!s.classId)return '配信クラスを選択してください。';
  if(s.scope==='individual'&&(!s.rosterReady||!s.targets.length||s.targets.some(id=>!s.eligible.has(id))))return '配信する登録済み生徒を選択してください。';
 }
 if(step===2||step===3){const due=new Date(s.due).getTime();if(!Number.isFinite(due)||due<=s.now)return '未来の締切を指定してください。';}
 return '';
}
