import {test} from 'node:test';
import assert from 'node:assert/strict';
import {insertWithFreshNumbers,isNumberConflict} from '../js/assignment-number-save.mjs';
function mock({conflict=false}={}){
 let max=36;const rows=[];const reads=[];
 return {rows,reads,from(){return {select(column){return {eq(key,id){reads.push([column,key,id]);return this},not(){return this},order(){return this},limit(){return Promise.resolve({data:[{[column]:column==='week_no'?max:31}]})}}},insert(row){rows.push(row);return {select(){return {single(){if(conflict&&rows.length===1){max++;return Promise.resolve({error:{code:'23505',message:'assignments_class_id_week_no_key'}})}return Promise.resolve({data:{id:'new'}})}}}}}}}};
}
test('targeted uses live internal number but no visible gradebook number',async()=>{const db=mock();await insertWithFreshNumbers(db,{class_id:'A',audience_type:'targeted',week_no:36,gradebook_no:99});assert.equal(db.rows[0].week_no,37);assert.equal(db.rows[0].gradebook_no,null);assert.equal(db.reads.length,1)});
test('concurrent collision retries with fresh owning-class numbers',async()=>{const db=mock({conflict:true});await insertWithFreshNumbers(db,{class_id:'A',audience_type:'class'});assert.deepEqual(db.rows.map(r=>r.week_no),[37,38]);assert.equal(db.rows[1].gradebook_no,32)});
test('unrelated unique violation not mislabelled as number conflict',()=>assert.equal(isNumberConflict({code:'23505',message:'assignments_pkey'}),false));
