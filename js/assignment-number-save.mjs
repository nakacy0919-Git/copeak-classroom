// Internal week_no is not the displayed class number. Read the owning class
// directly before each insert so stale lists and cross-posts cannot allocate it.
export async function nextStoredNumber(client, classId, column) {
  const {data,error}=await client.from('assignments').select(column)
    .eq('class_id',classId).not(column,'is',null)
    .order(column,{ascending:false}).limit(1);
  if(error) throw error;
  return (Number(data?.[0]?.[column]) || 0)+1;
}
export function isNumberConflict(error) {
  return error?.code==='23505' && /assignments_class_id_week_no_key|assignments_class_gradebook_number_unique/.test(
    [error.message,error.details,error.hint].join(' '));
}
export async function insertWithFreshNumbers(client,row) {
  for(let attempt=0;attempt<4;attempt++){
    const week_no=await nextStoredNumber(client,row.class_id,'week_no');
    const gradebook_no=row.audience_type==='targeted'?null:await nextStoredNumber(client,row.class_id,'gradebook_no');
    const result=await client.from('assignments').insert({...row,week_no,gradebook_no}).select('id').single();
    if(!isNumberConflict(result.error))return result;
  }
  throw new Error('課題番号の自動取得が競合しました。少し待って再度保存してください。');
}
