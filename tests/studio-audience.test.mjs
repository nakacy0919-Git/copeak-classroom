import test from 'node:test';
import assert from 'node:assert/strict';
import {batches,saveGroups} from '../js/studio-audience.mjs';
const plan=batches([['7',['a','b']],['8',null],['9',['c']],['10',null]]);
test('mixed and individual-only class plans never expand an empty selection',()=>{
 assert.deepEqual(plan,[{classes:['8','10'],students:[]},{classes:['7'],students:['a','b']},{classes:['9'],students:['c']}]);
 assert.equal(batches([['7',['a']],['8',['x']]]).length,2);
 assert.throws(()=>batches([['7',[]]]));assert.throws(()=>batches([]));
});
function mock(){
 const rows=[],published=[];
 const client={
  from(table){return {
   select(){return {eq(k,id){
    if(table==='assignment_classes')return {data:rows[id-1].classes.map(class_id=>({class_id}))};
    const members=table==='class_members'?({7:['a','b','z'],9:['c','d']}[id]):rows[id-1].students;
    return {data:members.map(student_id=>({student_id}))};
   }}},
   update(){return {in(k,ids){return {select(){published.push(...ids);return {data:ids.map(id=>({id}))}}}}}}
  }},
  rpc(name,args){const row=rows[args.p_assignment_id-1];if(name==='set_assignment_classes')row.classes=args.p_class_ids;else row.students=args.p_student_ids;return {}}
 };
 const insert=async(_,row)=>({data:{id:rows.push(row)}});
 return {client,insert,rows,published};
}
test('all drafts linked and verified before publication, including two individual classes',async()=>{
 const {client,insert,rows,published}=mock();
 await saveGroups(client,insert,{title:'Exchange'},plan,true);
 assert.deepEqual(rows.map(r=>[r.classes,r.students,r.audience_type,r.is_published]),[[['8','10'],[],'class',false],[['7'],['a','b'],'targeted',false],[['9'],['c'],'targeted',false]]);
 assert.deepEqual(published,[1,2,3]);
});
test('membership mismatch, missing targets and draft saves never publish',async()=>{
 for(const mode of ['missing','wrong','draft']){
  const {client,insert,published}=mock();
  if(mode==='missing'){const rpc=client.rpc;client.rpc=(n,a)=>rpc(n,{...a,p_student_ids:[]})}
  if(mode==='draft')await saveGroups(client,insert,{},plan,false);
  else await assert.rejects(saveGroups(client,insert,{},mode==='wrong'?batches([['7',['c']]]):plan,true));
  assert.deepEqual(published,[]);
 }
});
import fs from 'node:fs';
import vm from 'node:vm';
test('focus palette paints selected words inside the English field and preserves raw text',()=>{
 const nodes=[];
 function createElement(tag){
  const n={tag,style:{},children:[],listeners:{},isConnected:true,setAttribute(){},before(){},insertAdjacentElement(){},
   addEventListener(k,f){this.listeners[k]=f},dispatchEvent(e){this.listeners[e.type]?.(e)},
   append(...x){this.children.push(...x)},replaceChildren(){this.children=[]}};
  nodes.push(n);return n;
 }
 const input=Object.assign(createElement('textarea'),{id:'assignmentText',value:'I came home after school.',selectionStart:7,selectionEnd:24});
 const document={createElement,head:createElement('head'),createTextNode:textContent=>({textContent}),getElementById:id=>id===input.id?input:null};
 const window={addEventListener(){}};
 vm.runInNewContext(fs.readFileSync(new URL('../js/focus-mode.js',import.meta.url),'utf8'),{document,window,Event});
 const press=label=>nodes.find(e=>e.tag==='button'&&e.textContent===label).listeners.click();
 press('ピンク');press('B 太字');press('U 下線');press('● 青');
 const [mirror,field]=nodes.find(n=>n.className==='studio-inline').children;
 assert.equal(field,input);
 const span=mirror.children.find(c=>c.tag==='span');
 assert.equal(span.style.backgroundColor,'#ffc5de');assert(span.style.color);assert(span.style.webkitTextStroke);assert.equal(span.style.textDecoration,'underline');
 assert.equal(input.value,'I came home after school.');
 press('全解除');assert.equal(window.CopeakFocus.get(input.id,input.value).length,0);
});
