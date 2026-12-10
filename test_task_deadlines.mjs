import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {clinicalFixture} from './shared-records/sharedSaveTestFixture.mjs';
import {createClinicalRuntime} from './shared-records/clinicalRuntime.mjs';
const require=createRequire(import.meta.url),ts=require('typescript');
function load(file,imports={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports,id=>imports[id]||require(id));return exports;}
const model=load('src/lib/accountTasks.ts'),completion=load('src/lib/implementationCompletion.ts');
assert.equal(model.implementationDueDate('2028-02',31),'2028-02-29');
assert.equal(model.implementationDueDate('2027-02',30),'2027-02-28');
assert.equal(model.implementationDueDate('2026-12'),'2026-12-31');
assert.equal(model.implementationDueDate('2026-12',20),'2026-12-20');
assert.equal(model.implementationDueDate('2026-13'), '');
const children=[{id:'child',fullName:'架空児童'}],base={today:'2026-12-10',officeId:'office',children,ownStaffId:'staff',assignments:{child:'staff'},completed:new Set(),plans:[],role:'staff',settings:model.DEFAULT_NOTIFICATION_SETTINGS,implementationDeadlineDay:20};
const monthTask=model.buildAccountTasks(base)[0];assert.equal(monthTask.kind,'completion');assert.equal(monthTask.dueDate,'2026-12-20');assert.equal(monthTask.notifyDate,'2026-12-13');
const daily={type:'future_plan_required',staffId:'staff',officeId:'office',childId:'child',status:'pending',date:'2026-12-10'};
const days=model.dailyFuturePlanTasks({...base,staffId:'staff',records:[daily,{...daily,date:'2026-12-09'},{...daily,date:'2026-12-11'},{...daily,status:'completed'},{...daily,status:'cancelled'},{...daily,staffId:'other'},{...daily,officeId:'other'}]});
assert.equal(days.length,2);assert.equal(days[0].dueDate,'2026-12-09');assert.equal(days[1].kind,'future-plan');assert.equal(days[1].dueDate,base.today);assert.ok(days[1].href.endsWith('taskDate=2026-12-10'));
assert.equal(model.dailyFuturePlanTasks({...base,staffId:'staff',children:[{...children[0],archived:true}],records:[daily]}).length,0);
// Real sync function; fully fictional storage. No Firebase/network clients.
const f=clinicalFixture({
  'offices/office/monthly_staff_assignments/2026-12':{assignments:{child:'staff'}},
  'officeSummarySettings/office':{implementationDeadlineDay:20,untouched:'keep'},
  'staff/staff/tasks/daily-existing':daily,
});
const sync=load('src/lib/syncImplementationCompletionTasks.ts',{'./clinicalFirestore':f.sdk,'./firebase':{db:{},auth:f.auth},'./accountTasks':model,'./implementationCompletion':completion}).syncImplementationCompletionTasks;
const taskPath='staff/staff/tasks/document_implementation_completion_office_child_2026-12';
let result=await sync('office','2026-12',children);assert.equal(result.deadlineDay,20);assert.equal(f.data.get(taskPath).status,'pending');assert.equal(f.data.get(taskPath).type,'implementation_completion_required');assert.equal(f.data.get(taskPath).dueDate,'2026-12-20');
const count=f.writes.length;await sync('office','2026-12',children);assert.equal(f.writes.length,count,'no-op refresh must not write tasks again');
const indexPath='offices/office/implementation_task_index/2026-12',savedEntry=f.data.get(indexPath).entries.child;
f.data.set(indexPath,{entries:{child:Object.fromEntries(Object.entries(savedEntry).reverse())}});
await sync('office','2026-12',children);assert.equal(f.writes.length,count,'Firestore field order must not cause redundant writes');
f.data.set('offices/office/monthly_implementation_completion/2026-12',{completed:{child:true}});
await sync('office','2026-12',children);assert.equal(f.data.get(taskPath).status,'completed');assert.deepEqual(f.data.get('staff/staff/tasks/daily-existing'),daily,'finishing a document never completes an unfilled daily plan');
f.data.set('offices/office/monthly_staff_assignments/2026-12',{assignments:{child:'new-staff'}});
await sync('office','2026-12',children);assert.equal(f.data.get(taskPath).status,'cancelled');const nextPath=taskPath.replace('staff/staff/','staff/new-staff/');assert.equal(f.data.get(nextPath).status,'completed');
f.data.set('officeSummarySettings/office',{implementationDeadlineDay:15});
f.data.set('offices/office/monthly_implementation_completion/2026-12',{completed:{child:false}});
await sync('office','2026-12',children);assert.equal(f.data.get(nextPath).dueDate,'2026-12-15');assert.equal(f.data.get(nextPath).status,'pending');
await sync('office','2026-12',[{...children[0],archived:true}]);assert.equal(f.data.get(nextPath).status,'cancelled');
assert.ok(f.reads.every(path=>!path.startsWith('reports/')&&!path.startsWith('communicationRecords/')),'task sync must not load the body or whole month of diary rows');
assert.ok(f.writes.every(path=>path.startsWith('staff/')||path.includes('/implementation_task_index/')),'only tasks and changed index entries are written');
const other=await sync('other-office','2026-12',children);assert.equal(other.deadlineDay,undefined);assert.equal(model.implementationDueDate('2026-12',other.deadlineDay),'2026-12-31');
const runtime=createClinicalRuntime(f.sdk,{db:{},auth:f.auth,app:'documents'});
const nativeSync=load('src/lib/syncImplementationCompletionTasks.ts',{'./clinicalFirestore':{...f.sdk,runTransaction:(_db,callback)=>runtime.transact(callback)},'./firebase':{db:{},auth:f.auth},'./accountTasks':model,'./implementationCompletion':completion}).syncImplementationCompletionTasks;
await nativeSync('office','2026-12',children);assert.equal(f.data.get(nextPath).status,'pending');
assert.equal(f.data.get(nextPath).dueDate,'2026-12-15');
console.log('PASS: separate daily/monthly deadlines, short months, own active children, pending/saved/withdrawn states, reassignment, office isolation and no-op/delta-only task writes');
const {scrollSupportField}=load('src/lib/scrollSupportField.ts');let selected='';
const row=date=>({dataset:{archived:'false',supportDate:date,futureFilled:'false'},querySelector:()=>({scrollIntoView:()=>{selected=date;},querySelector:()=>({focus:()=>{}})})});
const table={querySelectorAll:()=>[row('12月9日'),row('12月10日')]};
assert.equal(scrollSupportField(table,'futurePlan','12月10日'),true);assert.equal(selected,'12月10日');
assert.equal(scrollSupportField(table,'futurePlan','12月11日'),false);assert.equal(selected,'12月10日','a missing date must not focus a different day');
