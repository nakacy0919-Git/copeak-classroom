import test from 'node:test';import assert from 'node:assert/strict';import {gradeMetrics,rosterRows,csvCell} from '../js/vocadash-grade-metrics.mjs';
test('gradebook separates meaning, audio and combined progress',()=>{const m=gradeMetrics(20,{challenge_meaning_count:60,challenge_complete_count:40,completed_rounds:1});assert.equal(m.total,80);assert.equal(m.meaningPct,75);assert.equal(m.readingPct,50);assert.equal(m.progressPct,50);assert.equal(m.status,'学習中');});
test('unstarted is not passed; all four rounds are required',()=>{assert.equal(gradeMetrics(20).status,'未着手');assert.equal(gradeMetrics(20,{challenge_meaning_count:80,challenge_complete_count:80,completed_rounds:3}).passed,false);assert.equal(gradeMetrics(20,{challenge_meaning_count:80,challenge_complete_count:80,completed_rounds:4}).passed,true);assert.equal(gradeMetrics(0,{completed_rounds:4}).passed,false);});
test('roster includes all members and excludes unrelated submissions',()=>{const r=rosterRows([{student_id:'a',profiles:{display_name:'A'}},{student_id:'b',profiles:{display_name:'B'}}],[{linked_student_id:'a',student_number:'10'},{linked_student_id:'b',student_number:'2'}],[{student_id:'a',challenge_meaning_count:2,challenge_complete_count:1},{student_id:'other',challenge_complete_count:80}],20);assert.deepEqual(r.map(x=>x.id),['b','a']);assert.equal(r[0].status,'未着手');assert.equal(r[1].reading,1);});
test('CSV neutralizes formula injection and escapes quotes',()=>{assert.equal(csvCell('=1+1'),'"\'=1+1"');assert.equal(csvCell('a"b'),'"a""b"');});

import {readFileSync} from 'node:fs';
test('VocaDash has a static assignment tab target and does not insert a second bottom section',()=>{const html=readFileSync(new URL('../teacher.html',import.meta.url),'utf8');const script=readFileSync(new URL('../js/vocadash-assignments.js',import.meta.url),'utf8');assert.equal((html.match(/id="vdAssignmentPanel"/g)||[]).length,1);assert.ok(html.indexOf('id="vdAssignmentPanel"')>html.indexOf('data-platform-page="assignments"'));assert.ok(html.indexOf('id="vdAssignmentPanel"')<html.indexOf('id="newAssignment"'));assert.match(script,/document\.getElementById\('vdAssignmentPanel'\)/);});

test('teacher picker embeds the real VocaDash site while student study retains popup bridge',()=>{const s=readFileSync(new URL('../js/vocadash-assignments.js',import.meta.url),'utf8');assert.match(s,/if\(kind==='pick'\)\{openPicker\(\);return;\}/);assert.match(s,/url.searchParams.set\('embed','1'\)/);assert.match(s,/source:frame.contentWindow/);assert.match(s,/e.origin!==VOCADASH\|\|!l\|\|e.source!==l.source\|\|d\?\.nonce!==l.nonce/);assert.match(s,/vocadash_teacher_unlocked/);});

test('combined unit payload keeps one assignment insert and loads all selected unit IDs',()=>{const s=readFileSync(new URL('../js/vocadash-assignments.js',import.meta.url),'utf8');assert.match(s,/unit_id,unit_ids,version,word_ids/);assert.match(s,/unit_ids:units/);assert.match(s,/units\[0\]!==p\?\.unit_id/);assert.match(s,/\.insert\(\{\.\.\.selection,class_id:/);});

import {targetMembers} from '../js/vocadash-grade-metrics.mjs';
test('individual assignments only count selected class members; legacy null retains all',()=>{const members=[{student_id:'a'},{student_id:'b'}];assert.deepEqual(targetMembers(members,null),members);assert.deepEqual(targetMembers(members,['b','other']),[members[1]]);assert.deepEqual(targetMembers(members,[]),[]);});

import {validateDeliveryStep} from '../js/vocadash-wizard-state.mjs';
test('wizard blocks incomplete materials, recipients and expired deadlines',()=>{const s={selection:{word_ids:['a']},classId:'c',scope:'individual',targets:['s'],eligible:new Set(['s']),rosterReady:true,due:'2027-01-01T00:00:00Z',now:Date.parse('2026-12-10')};assert.equal(validateDeliveryStep(3,s),'');assert.notEqual(validateDeliveryStep(0,{...s,selection:null}),'');assert.notEqual(validateDeliveryStep(1,{...s,targets:[]}),'');assert.notEqual(validateDeliveryStep(1,{...s,targets:['wrong']}),'');assert.notEqual(validateDeliveryStep(2,{...s,due:'2020-01-01'}),'');assert.equal(validateDeliveryStep(3,{...s,scope:'all',targets:[],rosterReady:false}),'');});
test('success receipt and sound are after successful insert and not dashboard refresh',()=>{const s=readFileSync(new URL('../js/vocadash-assignments.js',import.meta.url),'utf8');const insert=s.indexOf("fail(await sb.from('vocadash_assignments').insert");const done=s.indexOf('wizard.success(receipt);sound.play()',insert);const report=s.indexOf('if(saved){try{await dashboard()',done);assert.ok(insert>=0&&done>insert&&report>done);assert.match(s,/if\(publishing\)return/);});

test('VocaDash student cards are included in compact dashboard and launch bridge',()=>{const s=readFileSync(new URL('../js/copeak-student-compact.js',import.meta.url),'utf8');assert.match(s,/type:'vocadash'/);assert.match(s,/vdStudentList/);assert.match(s,/\.vd-challenge/);assert.match(s,/if\(voca\)\{quick.append/);});

test('assignment threshold and quiz mode travel in stored assignment and launch fields',()=>{const s=readFileSync(new URL('../js/vocadash-assignments.js',import.meta.url),'utf8');assert.match(s,/reading_pass_percent:Number\(threshold.value\),quiz_mode:quizMode.value/);assert.match(s,/word_count,reading_pass_percent,quiz_mode/);assert.match(s,/\[\x27音読合格基準\x27,threshold.value/);});

test('direct VocaDash bridge uses existing student auth and assignment-scoped RPC, without token handoff or polling',()=>{const s=readFileSync(new URL('../js/vocadash-connect.js',import.meta.url),'utf8');assert.match(s,/getClient\('student'\)/);assert.match(s,/e.origin!==ORIGIN\|\|e.source!==source\|\|d\?\.nonce!==nonce/);assert.match(s,/profile\?\.role!=='student'/);assert.match(s,/\.eq\('student_id',userId\)/);assert.match(s,/d.assignmentId!==active.id/);assert.match(s,/rpc\('vocadash_save_progress_accuracy'/);assert.doesNotMatch(s,/access_token|refresh_token|setInterval/);});

test('silent connection uses Classroom frame only and requires the existing authenticated student',()=>{const s=readFileSync(new URL('../js/vocadash-connect.js',import.meta.url),'utf8');assert.match(s,/embedded\?window.parent:window.opener/);assert.match(s,/if\(embedded\)\{send\(\{type:'vd-direct-login'\}\);return;\}/);assert.match(s,/await sb.auth.getUser\(\)/);assert.match(s,/await checkUser\(\)/);});

import {assignmentReadiness,activeIncomplete} from '../js/vocadash-readiness.mjs';
test('assignment readiness includes unseen words, pending reading and per-word spaced reviews',()=>{const now=1000000;assert.deepEqual(assignmentReadiness(2,null,now),{ready:2,nextReviewAt:0});assert.deepEqual(assignmentReadiness(3,{marks:{a:3,b:7,c:15},review_at:{a:now,b:now}},now),{ready:0,nextReviewAt:now+120000});assert.equal(assignmentReadiness(3,{marks:{a:3,b:5,c:15},review_at:{a:now}},now).ready,1);assert.equal(assignmentReadiness(1,{marks:{a:15}},now).nextReviewAt,null);assert.equal(activeIncomplete({word_count:1},{challenge_complete_count:4}),false);});
test('home summary does not return student names, word marks or assignment titles',()=>{const s=readFileSync(new URL('../js/vocadash-connect.js',import.meta.url),'utf8');assert.match(s,/summary\?'id,word_count':LIST/);assert.match(s,/if\(summary\)return \{unfinished:/);assert.match(s,/if\(summary\)query=query.gte\('due_at',iso\)/);});


import {assignmentPace,progressStatus,dashboardRows,summarizeRows,visibleRows,barPercent} from '../js/vocadash-progress-dashboard.mjs';
test('progress statuses use deadline pace, not a forced class ranking',()=>{
 const start=Date.parse('2026-12-11T00:00:00Z'),a={release_at:new Date(start).toISOString(),due_at:new Date(start+10*86400000).toISOString()};
 const sample={total:100,reading:10,meaning:15,rounds:0,progress:10,started:true};
 assert.equal(progressStatus(sample,assignmentPace(a,start+3600000)),'ontrack');
 assert.equal(progressStatus(sample,assignmentPace(a,start+5*86400000)),'follow');
 assert.equal(progressStatus({...sample,progress:60},assignmentPace(a,start+5*86400000)),'ahead');
 assert.equal(progressStatus({...sample,started:false},assignmentPace(a,start+5*86400000)),'unstarted');
 assert.equal(progressStatus({...sample,reading:100,meaning:100,rounds:4,progress:100},assignmentPace(a,start+10*86400000)),'passed');
 assert.equal(progressStatus(sample,assignmentPace(a,start-1)),'scheduled');
});
test('progress dashboard preserves exact percentages, roster numbers, and filtered membership',()=>{
 const a={release_at:'2026-12-11T00:00:00Z',due_at:'2027-01-07T00:00:00Z'};
 const data=[{m:{student_id:'a',profiles:{display_name:'A'}},row:{updated_at:'2026-12-11'},c:{total:960,meaning:31,complete:7,rounds:0},accuracy:55.3},{m:{student_id:'b',profiles:{display_name:'B'}},c:{total:960,meaning:0,complete:0,rounds:0},accuracy:null}];
 const rows=dashboardRows(data,[{linked_student_id:'a',student_number:'10',display_name:'山田 花'},{linked_student_id:'b',student_number:'2',display_name:'佐藤'}],a,Date.parse('2026-12-11T01:00:00Z'));
 assert.equal(rows[0].progress,7*100/960);assert.equal(rows[0].accuracy,55.3);assert.equal(rows[1].state,'unstarted');
 const summary=summarizeRows(rows);assert.equal(summary.active,1);assert.equal(summary.unstarted,1);
 assert.deepEqual(visibleRows(rows,'all','number').map(r=>r.id),['b','a']);
 assert.deepEqual(visibleRows(rows,'all','progress-desc').map(r=>r.id),['a','b']);
 assert.deepEqual(visibleRows(rows,'unstarted').map(r=>r.id),['b']);
 assert.deepEqual(visibleRows(rows,'all','number','山田花').map(r=>r.id),['a']);
 assert.equal(barPercent(rows[0],summary.max,'relative'),100);
 assert.equal(barPercent(rows[0],summary.max,'absolute'),rows[0].progress);
 assert.equal(barPercent(rows[1],0,'relative'),0);
});
test('progress dashboard is client-only and uses the existing teacher report',()=>{
 const s=readFileSync(new URL('../js/vocadash-progress-dashboard.mjs',import.meta.url),'utf8');
 const teacher=readFileSync(new URL('../js/vocadash-assignments.js',import.meta.url),'utf8');
 assert.match(teacher,/renderProgressDashboard\(\{rows:data/);
 assert.doesNotMatch(s,/\.from\(|\.rpc\(|setInterval\(|fetch\(/);
 assert.match(s,/textContent=text/);
});


test('compact reference progress layout places the report first and retains assignment management',()=>{
 const s=readFileSync(new URL('../js/vocadash-assignments.js',import.meta.url),'utf8');
 const ui=readFileSync(new URL('../js/vocadash-progress-dashboard.mjs',import.meta.url),'utf8');
 const css=readFileSync(new URL('../css/vocadash-dashboard.css',import.meta.url),'utf8');
 assert.match(s,/results\.replaceChildren\(panel,management\)/);
 assert.match(s,/\$\('details',undefined,\{class:'vd-assignment-management'\}\)/);
 assert.match(ui,/vd-progress-kpi-copy/);
 assert.match(ui,/vd-progress-vocab/);
 assert.match(ui,/colspan:'7'/);
 assert.match(css,/\.vd-progress-table\{table-layout:fixed;min-width:720px/);
});


test('the actual Gradebook VocaDash tab uses the shared visual report and preserves CSV',()=>{
 const grade=readFileSync(new URL('../js/vocadash-gradebook.js',import.meta.url),'utf8');
 const workspace=readFileSync(new URL('../js/picspeak-teacher-workspace.js',import.meta.url),'utf8');
 const html=readFileSync(new URL('../teacher.html',import.meta.url),'utf8');
 assert.match(grade,/renderProgressDashboard\(\{rows:dashboardRows/);
 assert.match(grade,/word_count,release_at,due_at/);
 assert.match(grade,/rosterRows\(targetMembers\(members,a.target_student_ids\)/);
 assert.match(grade,/\[columns,\.\.\.rows.map\(values\)\]/);
 assert.doesNotMatch(grade,/class:'psw-table'/);
 assert.match(workspace,/const vdGrade=createVocaDashGradebook\(\)/);
 assert.match(workspace,/vocadash-gradebook.js\?v=20261211-visual-gradebook/);
 assert.match(html,/picspeak-teacher-workspace.js\?v=20261211-visual-gradebook/);
});
