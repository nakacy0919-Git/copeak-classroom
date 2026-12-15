import {fetchGradebookSubmissions} from './gradebook-submissions.mjs';
const FIELDS='assignment_id,student_id,score,wpm,comprehension,score_version,updated_at';
async function readPages(sb,table,fields,assignmentIds,studentIds){
  const rows=[],size=500;
  for(let offset=0;;offset+=size){
    const {data,error}=await sb.from(table).select(fields)
      .in('assignment_id',assignmentIds).in('student_id',studentIds)
      .order('assignment_id',{ascending:true}).order('student_id',{ascending:true}).range(offset,offset+size-1);
    if(error)throw error;
    if(!Array.isArray(data))throw Error('Invalid Gradebook data');
    rows.push(...data);
    if(data.length<size)return rows;
  }
}
export async function fetchGradebookRows(sb,classId,assignmentIds,studentIds,{enabled=false}={}){
  if(!assignmentIds.length||!studentIds.length)return {submissions:[],manualScores:[],preservedPasses:[]};
  if(enabled){
    const {data,error}=await sb.rpc('teacher_gradebook_rows_v1',{p_class_id:classId,p_assignment_ids:assignmentIds,p_student_ids:studentIds});
    if(error&&!['PGRST202','42883'].includes(error.code))throw error;
    if(!error&&data?.status!=='fallback'){
      if(data?.status!=='ok'||data.classId!==classId)throw Error('Invalid Gradebook snapshot');
      const a=new Set(assignmentIds),s=new Set(studentIds);
      for(const key of ['submissions','manualScores','preservedPasses']){
        if(!Array.isArray(data[key])||data[key].some(r=>!a.has(r.assignment_id)||!s.has(r.student_id)))throw Error('Gradebook snapshot scope mismatch');
      }
      return {submissions:data.submissions,manualScores:data.manualScores,preservedPasses:data.preservedPasses};
    }
  }
  const [submissions,manualScores,preservedPasses]=await Promise.all([
    fetchGradebookSubmissions(sb,assignmentIds,studentIds),
    readPages(sb,'manual_scores',FIELDS,assignmentIds,studentIds),
    readPages(sb,'assignment_preserved_passes','assignment_id,student_id',assignmentIds,studentIds)
  ]);
  return {submissions,manualScores,preservedPasses};
}
