import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {clinicalFixture} from './shared-records/sharedSaveTestFixture.mjs';
const require=createRequire(import.meta.url),ts=require('typescript');
function load(file,imports={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports,id=>imports[id]||require(id));return exports;}
const model=load('src/lib/accountTasks.ts'),completion=load('src/lib/implementationCompletion.ts');
const children=[{id:'child',fullName:'架空児童'},{id:'other',fullName:'別担当の児童'},{id:'closed',fullName:'完了した児童'},{id:'archived',fullName:'退所した児童',archived:true}];
const assignment='offices/office/monthly_staff_assignments/',completed='offices/office/monthly_implementation_completion/';
const f=clinicalFixture({
  [assignment+'2026-11']:{assignments:{child:'staff',other:'other-staff',closed:'staff',archived:'staff'}},
  [assignment+'2026-10']:{assignments:{child:'staff'}},
  [assignment+'2026-12']:{assignments:{child:'new-staff'}},
  [assignment+'2027-01']:{assignments:{child:'staff'}},
  [assignment+'invalid']:{assignments:{child:'staff'}},
  [completed+'2026-11']:{completed:{closed:true}},
  [completed+'2026-10']:{completed:{child:true}},
  'officeSummarySettings/office':{implementationDeadlineDay:20},
});
const sdk={...f.sdk,documentId:()=>'__name__'},imports={'./clinicalFirestore':sdk,'./firebase':{db:{},auth:f.auth},'./accountTasks':model,'./implementationCompletion':completion};
const sync=load('src/lib/syncImplementationCompletionTasks.ts',imports).syncImplementationCompletionTasks;
let transactions=0,fail=false,switchAccount=false;
const history=load('src/lib/historicalImplementationTasks.ts',{
  ...imports,'./synchronizedQuery':{getSynchronizedDocs:async(_key,q)=>{const result=await sdk.getDocsFromServer(q);assert.equal(q.constraints[0].field,'__name__');assert.equal(q.constraints[0].op,'<');if(switchAccount)f.auth.currentUser={uid:'switched'};return result;}},
  './syncImplementationCompletionTasks':{syncImplementationCompletionTasks:async(...args)=>{transactions++;if(fail)throw new Error('offline');return sync(...args);}},
}).historicalImplementationMonths;
const taskPath=staff=>'staff/'+staff+'/tasks/document_implementation_completion_office_child_2026-11';
const build=months=>months.flatMap(value=>model.buildAccountTasks({today:'2026-12-12',officeId:'office',children,ownStaffId:'staff',assignments:value.assignments,completed:value.completed,plans:[],role:'manager',settings:model.DEFAULT_NOTIFICATION_SETTINGS,implementationDeadlineDay:value.deadlineDay,implementationMonth:value.month,implementationOnly:true}));
let months=await history('office','2026-12','staff',children,20),tasks=build(months);
assert.equal(tasks.length,1);assert.match(tasks[0].label,/2026年11月分/);assert.ok(tasks[0].href.endsWith('/support-plan/2026-11'));
assert.equal(tasks[0].dueDate,'2026-11-20');assert.equal(model.visibleAccountTasks(tasks,'2026-12-12',{...model.DEFAULT_TASK_DISPLAY_SETTINGS,implementation:'1d'}).length,1);
assert.equal(f.data.get(taskPath('staff')).status,'pending','unregistered historical plans remain assigned to that month’s staff');
assert.equal(f.data.has(taskPath('new-staff')),false);assert.equal(f.writes.some(path=>path.startsWith('staff/other-staff/')),false);
const count=transactions,writes=f.writes.length;await history('office','2026-12','staff',children,20);
assert.equal(transactions,count);assert.equal(f.writes.length,writes,'unchanged historical months must not be synchronized repeatedly');
f.data.set(completed+'2026-11',{completed:{child:true,closed:true}});
months=await history('office','2026-12','staff',children,20);assert.equal(build(months).length,0);assert.equal(f.data.get(taskPath('staff')).status,'completed');
f.data.set(completed+'2026-11',{completed:{closed:true}});
await history('office','2026-12','staff',children,20);
f.data.set(assignment+'2026-11',{assignments:{child:'new-staff',other:'other-staff',closed:'staff',archived:'staff'}});
months=await history('office','2026-12','staff',children,20);assert.equal(build(months).length,0);assert.equal(f.data.get(taskPath('staff')).status,'cancelled');assert.equal(f.data.get(taskPath('new-staff')).status,'pending');
f.data.set(assignment+'2026-09',{assignments:{child:'staff'}});fail=true;
await assert.rejects(history('office','2026-12','staff',children,20),/offline/);fail=false;
months=await history('office','2026-12','staff',children,20);assert.ok(build(months).some(task=>task.href.endsWith('2026-09')),'failed synchronization must remain retryable');
const before=f.writes.length;switchAccount=true;
await assert.rejects(history('office','2026-12','staff',children,20),/ログイン/);assert.equal(f.writes.length,before);
assert.ok(f.reads.every(path=>!path.startsWith('reports/')&&!path.startsWith('communicationRecords/')&&!path.startsWith('supportPlans/')),'historical tasks must not load diary bodies or plans');
assert.ok(f.writes.every(path=>path.startsWith('staff/')||path.includes('/implementation_task_index/')));
console.log('PASS: historical ownership, month links, overdue visibility, completed/archived/future exclusions, unchanged cache, reassignment, retry and account isolation without diary reads');
