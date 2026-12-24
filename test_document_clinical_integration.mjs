import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';
import * as sdk from './test_helpers/clinicalMemorySdk.mjs';
import {createClinicalRuntime} from './shared-records/clinicalRuntime.mjs';
const require=createRequire(import.meta.url),ts=require('typescript'),modules=new Map();
function load(file){file=path.resolve(file);if(modules.has(file))return modules.get(file);const exports={};modules.set(file,exports);new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports,id=>id.endsWith('clinicalFirestore')?sdk:id==='./firebase'?{db:sdk.firestore,auth:sdk.auth}:load(path.resolve(path.dirname(file),id+'.ts')));return exports;}
const save=load('src/lib/supportSaveQueue.ts'),office=load('src/lib/supportOfficeAttendance.ts'),daily=load('src/lib/supportDailyRecords.ts');
const {supportDailyIdentity}=load('src/lib/supportDailyIdentity.ts');
const review=load('src/lib/supportRecordReview.ts');
const {documentClinicalBatch}=load('src/lib/documentClinicalBatch.ts');
const {describeSupportChanges}=load('src/lib/supportChangeHistory.ts');
const {appendDocumentAudit}=load('src/lib/documentAudit.ts');
class ServerTimestamp {constructor(){this.__localTimestamp=true;}}
const source=ts.createSourceFile('SupportImplementation.tsx',fs.readFileSync('src/pages/SupportImplementation.tsx','utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
let persist,refresh;
function visit(node){if(ts.isVariableDeclaration(node)&&node.name.getText(source)==='persistDraft')persist=node.initializer.arguments[0];if(ts.isBinaryExpression(node)&&node.left.getText(source)==='refreshSharedView.current')refresh=node.right;ts.forEachChild(node,visit);}visit(source);
assert.ok(persist&&refresh);
function actual(node,context){const code=ts.transpileModule('const handler='+node.getText(source),{compilerOptions:{target:9}}).outputText;return new Function(...Object.keys(context),code+';return handler;')(...Object.values(context));}
let number=0;
async function scenario(){
  const childId='document-integration-'+(++number),officeId='demo-office',month='2026-12',scope=officeId+'_'+childId+'_'+month;
  const conflictEvents=[];let acknowledge,entered,hold=false;
  const sdkWithDelay={...sdk,serverTimestamp:()=>new ServerTimestamp(),runTransaction:async(db,callback)=>{const value=await sdk.runTransaction(db,tx=>callback({...tx,set:(ref,value,options)=>{if(state.failAudit&&ref.path.includes('/support_change_history/'))throw Error('audit failure');return tx.set(ref,value,options);}}));if(hold&&Array.isArray(value)){hold=false;entered?.();await new Promise(resolve=>acknowledge=resolve);}return value;}};
  const runtime=createClinicalRuntime(sdkWithDelay,{db:sdk.firestore,auth:sdk.auth,app:'documents',onConflict:value=>conflictEvents.push(value)});
  const rowIds=[];
  for(const day of ['01','02']){
    const date=month+'-'+day,identity={officeId,childId,date};
    await sdk.setDoc(sdk.doc(sdk.firestore,'communicationRecords',officeId+'~'+childId+'~'+date),{scope:identity,...identity,month,revision:2,fields:{body:'正本の通信'+day,futurePlan:'正本の予定'+day}});
    await sdk.setDoc(sdk.doc(sdk.firestore,'reports',officeId+'_'+date),{officeId,children:[{id:childId}],dailyTable:{},results:{}});
    const id=childId+'-'+day;rowIds.push(id);
    await sdk.setDoc(sdk.doc(sdk.firestore,'daily_reports',id),{officeId,childId,planMonth:month,date,staffId:'staff',staffName:'検証職員',type:'tree_report',archived:false,content:{externalInfo:'旧通信',resultInfo:'元の結果'+day,futurePlan:'旧予定',supportContent:['①認知・行動']},createdAt:'2026-12-01',updatedAt:'2026-12-01'});
  }
  const documentBases=new Map();
  const rows=[];for(const id of rowIds){const snapshot=await runtime.getDoc(sdk.doc(sdk.firestore,'daily_reports',id)),data=snapshot.data();documentBases.set(snapshot.ref.path,runtime.acceptCleanDocument(snapshot,{officeId,childId,date:data.date}));rows.push({...data,id,localKey:id,date:'12月'+Number(data.date.slice(8))+'日'});}
  const meta={childId,month,goals:'目標',author:'検証職員',createdAt:'2026-12-01'};
  const state={rows,status:'idle',permission:true,checks:0,failAudit:false,errors:[]};
  const access={get writable(){return state.permission;},verify:async()=>{state.checks++;if(!state.permission)throw Error('lease lost');},track:promise=>promise};
  const context={planMeta:meta,childId,selectedOfficeId:officeId,currentMonth:month,loadedScope:{current:scope},activeScope:{current:scope},lastSavedDraft:{current:scope+':'+save.supportDraftSignature(meta,rows)},sharedEditingRevisions:{current:new Map(rowIds.map((_id,index)=>[officeId+'~'+childId+'~'+month+'-0'+(index+1),2]))},
    rows,saveGeneration:{current:0},auditBaseline:{current:{scope,snapshot:{meta,rows:structuredClone(rows)}}},originalExternal:{current:new Map(rows.map(row=>[row.id,row.content.externalInfo]))},originalDocumentFutures:{current:new Map(rows.map(row=>[row.id,row.content.futurePlan]))},assignedSaveIds:{current:new Map()},pendingRowDeletions:{current:new Map()},officeAttendanceDateKeys:new Set(['12月1日','12月2日']),documentAccess:access,clinicalRuntime:runtime,documentClinicalBatch,clinicalDocumentBases:{current:documentBases},
    supportDraftSignature:save.supportDraftSignature,supportDailyUpdate:daily.supportDailyUpdate,supportDateKey:office.supportDateKey,supportRowDeletions:save.supportRowDeletions,mergeSavedSupportIds:save.mergeSavedSupportIds,isEmptyNewSupportRecord:review.isEmptyNewSupportRecord,describeSupportChanges,appendDocumentAudit,
    db:sdk.firestore,auth:sdk.auth,PLAN_COL:'supportPlans',DAILY_COL:'daily_reports',doc:sdk.doc,collection:sdk.collection,serverTimestamp:sdkWithDelay.serverTimestamp,deleteField:sdk.deleteField,loginStaffName:'検証職員',account:{name:'検証職員',color:'#16a34a'},setTimeout:()=>0,invalidateMonthlyTreeCommunications:()=>{},isLoading:false,
    console:{error:(_label,error)=>state.errors.push(error)},setRows:update=>{state.rows=typeof update==='function'?update(state.rows):update;},setSaveStatus:update=>{state.status=typeof update==='function'?update(state.status):update;},
  };
  context.latestDraft={current:{scope,signature:save.supportDraftSignature(meta,rows)}};
  const edit=(field,value)=>{state.rows=state.rows.map((row,index)=>index?row:{...row,content:{...row.content,[field]:value}});context.rows=state.rows;context.latestDraft.current.signature=save.supportDraftSignature(meta,state.rows);};
  const saveNow=()=>actual(persist,{...context,rows:state.rows})();
  const refreshNow=savedPlan=>actual(refresh,{...context,rows:state.rows,saveStatus:state.status})(savedPlan);
  const draftState={current:{}};
  const manualSource=fs.readFileSync('src/pages/SupportImplementation.tsx','utf8').replace(/\r\n/g,'\n');
  const start=manualSource.indexOf('  const planIdentity='),end=manualSource.indexOf('  useEffect(()=>{\n    const settle=',start);
  const manualCode=ts.transpileModule(manualSource.slice(start,end),{compilerOptions:{target:9}}).outputText;
  const checkedPlanDates=Object.fromEntries(['01','02'].map(day=>[JSON.stringify([sdk.auth.currentUser.uid,officeId,childId,month+'-'+day]),'ready']));
  context.supportDailyIdentity=supportDailyIdentity;
  const manualContext={...context,checkedPlanDates,draftState,manualFutureSaveFailure:load('src/lib/manualFutureSaveFailure.ts').manualFutureSaveFailure,treeRequestDates:(_month,dates)=>dates.map(date=>month+'-'+date.match(/月(\d+)日/)[1].padStart(2,'0')),putPlanDraft:(key,value)=>{if(value)draftState.current[key]=value;else delete draftState.current[key];},deferredTree:{current:{clear(){}}},refreshSharedView:{current:refreshNow}};
  const manual=new Function(...Object.keys(manualContext),manualCode+';return {editPlanCell,savePlanCell};')(...Object.values(manualContext));
  const typePlan=text=>manual.editPlanCell(state.rows[0],text),savePlan=()=>manual.savePlanCell(state.rows[0]);
  return {runtime,context,state,edit,saveNow,refreshNow,typePlan,savePlan,draftState,rowIds,conflictEvents,identity:{officeId,childId,date:month+'-01'},hold:()=>{hold=true;return new Promise(resolve=>entered=resolve);},release:()=>acknowledge()};
}

const a=await scenario(),before=sdk.inspectLocalDatabase();
a.edit('resultInfo','1日だけ結果変更');await a.saveNow();
let after=sdk.inspectLocalDatabase();
assert.equal(after['daily_reports/'+a.rowIds[0]].content.resultInfo,'1日だけ結果変更');
assert.deepEqual(after['daily_reports/'+a.rowIds[1]],before['daily_reports/'+a.rowIds[1]]);
assert.deepEqual(after['communicationRecords/'+a.identity.officeId+'~'+a.identity.childId+'~'+a.identity.date],before['communicationRecords/'+a.identity.officeId+'~'+a.identity.childId+'~'+a.identity.date]);
assert.ok(a.state.checks>0);
console.log('PASS: actual SupportImplementation save changes only the edited result/day and invokes the document access verifier');

const b=await scenario();
await sdk.setDoc(sdk.doc(sdk.firestore,'offices','demo-office','monthly_staff_assignments','2026-12'),{assignments:{[b.identity.childId]:'local-diary-staff'}});
await sdk.setDoc(sdk.doc(sdk.firestore,'offices','demo-office','document_task_index',b.identity.childId+'_2026-12'),{staffId:'local-diary-staff',childName:'検証児童',recordDates:{[b.rowIds[0]]:b.identity.date},adoptedDates:[b.identity.date],pendingDates:[b.identity.date]});

b.typePlan('入力した予定');b.edit('isVerified',true);await b.saveNow();
after=sdk.inspectLocalDatabase();
assert.equal(after['communicationRecords/'+b.identity.officeId+'~'+b.identity.childId+'~'+b.identity.date].fields.futurePlan,'正本の予定01');
assert.equal(after['daily_reports/'+b.rowIds[0]].content.isVerified,true);
await b.savePlan();after=sdk.inspectLocalDatabase();
assert.equal(after['communicationRecords/'+b.identity.officeId+'~'+b.identity.childId+'~'+b.identity.date].fields.futurePlan,'入力した予定');
assert.equal(after['staff/local-diary-staff/tasks/document_future_plan_demo-office_'+b.identity.childId+'_'+b.identity.date].status,'completed');
assert.equal(b.state.rows[0].content.futurePlan,'入力した予定');
console.log('PASS: other-field autosave never sends the plan; explicit per-cell save commits text and completes its task');

const c=await scenario();c.typePlan('書類側の下書き');
const diary=createClinicalRuntime(sdk,{db:sdk.firestore,auth:sdk.auth,app:'diary'});await diary.getDoc(sdk.doc(sdk.firestore,'daily_reports',c.rowIds[0]));
await diary.saveShared(c.identity,{futurePlan:'日誌側が先に保存'},2);const beforeConflict=sdk.inspectLocalDatabase();await c.savePlan();
assert.deepEqual(sdk.inspectLocalDatabase(),beforeConflict);
assert.equal(Object.values(c.draftState.current)[0].text,'書類側の下書き');assert.ok(Object.values(c.draftState.current)[0].requestId);assert.equal(c.conflictEvents.at(-1).code,'clinical-conflict');
console.log('PASS: same-field concurrent manual save stops, changes nothing and retains the typed draft');

const d=await scenario();d.typePlan('第3版の予定');const committed=d.hold(),pending=d.savePlan();await committed;
const external=createClinicalRuntime(sdk,{db:sdk.firestore,auth:sdk.auth,app:'diary'});await external.getDoc(sdk.doc(sdk.firestore,'daily_reports',d.rowIds[0]));await external.saveShared(d.identity,{futurePlan:'先に届く第4版の予定'},3);
const newest=sdk.inspectLocalDatabase()['communicationRecords/'+d.identity.officeId+'~'+d.identity.childId+'~'+d.identity.date];d.runtime.ingest([newest]);d.edit('resultInfo','別欄の未保存の追加入力');d.release();await pending;
assert.equal(d.runtime.record(d.identity).revision,4);assert.equal(d.state.rows[0].content.futurePlan,'先に届く第4版の予定');assert.equal(d.state.rows[0].content.resultInfo,'別欄の未保存の追加入力');
assert.equal(d.context.sharedEditingRevisions.current.get(d.identity.officeId+'~'+d.identity.childId+'~'+d.identity.date),4);
console.log('PASS: late manual acknowledgement cannot rewind newer text or lose dirty input in another field');

const e=await scenario();e.typePlan('旧日への入力');const oldCommitted=e.hold(),oldSave=e.savePlan();await oldCommitted;
e.context.activeScope.current='other-office_other-child_2027-01';e.context.originalExternal.current=new Map([['new-row','新しい児童の本文']]);e.context.originalDocumentFutures.current=new Map();e.state.rows=[{id:'new-row',content:{futurePlan:'新しい日付'}}];e.release();await oldSave;
assert.deepEqual([...e.context.originalExternal.current],[['new-row','新しい児童の本文']]);assert.equal(e.context.originalDocumentFutures.current.size,0);assert.equal(e.state.rows[0].id,'new-row');
console.log('PASS: old manual save completion cannot replace another child/month or its maps');

const f=await scenario();f.typePlan('まだ送らない予定');f.edit('isVerified',true);f.state.failAudit=true;
const beforeAuditFailure=sdk.inspectLocalDatabase();await f.saveNow();assert.equal(f.state.status,'error');assert.deepEqual(sdk.inspectLocalDatabase(),beforeAuditFailure);assert.equal(Object.values(f.draftState.current)[0].text,'まだ送らない予定');
console.log('PASS: failed other-field/history autosave changes nothing and keeps the independent plan draft');

const leaseModel=load('src/lib/documentLeaseModel.ts'),leaseRef=sdk.doc(sdk.firestore,...leaseModel.documentLeasePath('demo-office','reopen-child','implementation'));
const locks=createClinicalRuntime(sdk,{db:sdk.firestore,auth:sdk.auth,app:'documents'});
const store=leaseModel.createDocumentLeaseStore(work=>locks.transact(async tx=>work({read:async()=>{const snapshot=await tx.get(leaseRef);return snapshot.exists()?snapshot.data():null;},write:(value,merge=false)=>merge?tx.set(leaseRef,value,{merge:true}):tx.set(leaseRef,value),remove:()=>tx.delete(leaseRef)})));
const identity={uid:sdk.auth.currentUser.uid,sessionId:'document-tab-a',name:'検証職員'};
const acquired=await store.acquire(identity);assert.equal(acquired.status,'held');await locks.getDoc(leaseRef);await store.release(acquired.owner);
const reopened=await store.acquire(identity);assert.equal(reopened.status,'held');
const foreign=await store.acquire({...identity,sessionId:'document-tab-b'});assert.equal(foreign.status,'busy');
await store.release(acquired.owner);assert.equal((await sdk.getDoc(leaseRef)).data().leaseId,reopened.owner.leaseId);
await store.release(reopened.owner);assert.equal((await sdk.getDoc(leaseRef)).exists(),false);
console.log('PASS: actual document lease model through native transactions reopens cleanly and never releases the newer/foreign session');

const continuous=await scenario();continuous.edit('resultInfo','最初の自動保存');const received=continuous.hold(),first=continuous.saveNow();await received;continuous.edit('resultInfo','保存中の追加入力');continuous.release();await first;await continuous.saveNow();
assert.equal(continuous.state.status,'saved');assert.equal(sdk.inspectLocalDatabase()['daily_reports/'+continuous.rowIds[0]].content.resultInfo,'保存中の追加入力');
console.log('PASS: actual continuous autosave advances only the committed row baseline and retains typing entered during save');
const moved=await scenario();moved.state.rows=moved.state.rows.map((row,i)=>i?row:{...row,date:'12月3日'});moved.context.officeAttendanceDateKeys.add('12月3日');moved.context.latestDraft.current.signature=save.supportDraftSignature(moved.context.planMeta,moved.state.rows);await moved.saveNow();assert.equal(moved.state.status,'saved');moved.edit('resultInfo','日付変更後の追加入力');await moved.saveNow();assert.equal(moved.state.status,'saved');assert.equal(sdk.inspectLocalDatabase()['daily_reports/'+moved.rowIds[0]].date,'2026-12-03');assert.equal(sdk.inspectLocalDatabase()['daily_reports/'+moved.rowIds[0]].content.resultInfo,'日付変更後の追加入力');
console.log('PASS: actual date-change save advances the explicitly chosen destination baseline without copying a shared body');
const created=await scenario();created.state.rows=created.state.rows.map((row,i)=>i?row:{...row,id:undefined,localKey:'new-local-row'});created.context.auditBaseline.current.snapshot.rows=structuredClone(created.state.rows);created.edit('resultInfo','新規行の結果');await created.saveNow();assert.equal(created.state.status,'saved');const createdId=created.state.rows[0].id;assert.ok(createdId);created.edit('resultInfo','新規作成後の追加入力');await created.saveNow();assert.equal(created.state.status,'saved');assert.equal(sdk.inspectLocalDatabase()['daily_reports/'+createdId].content.resultInfo,'新規作成後の追加入力');
console.log('PASS: actual newly created row receives its committed editor baseline for subsequent autosave');

const restored=await scenario();
const emptyRow={localKey:'empty-virtual',childId:restored.identity.childId,planMonth:'2026-12',date:'12月3日',staffId:'',type:'tree_report',archived:true,content:{externalInfo:'',supportContent:[],resultInfo:'',futurePlan:''},createdAt:'',updatedAt:''};
assert.equal(review.isEmptyNewSupportRecord(emptyRow),true,'unselected virtual rows are not materialized by unrelated saves');
restored.context.officeAttendanceDateKeys.add(emptyRow.date);
restored.context.auditBaseline.current.snapshot.rows.push(structuredClone(emptyRow));
restored.state.rows=daily.archiveSupportRow([...restored.state.rows,emptyRow],emptyRow.localKey);
restored.context.latestDraft.current.signature=save.supportDraftSignature(restored.context.planMeta,restored.state.rows);
const beforeRestore=sdk.inspectLocalDatabase();await restored.saveNow();
assert.equal(restored.state.status,'saved');
const restoredId=supportDailyIdentity(restored.identity.officeId,restored.identity.childId,'2026-12-03');
const restoredRow=sdk.inspectLocalDatabase()['daily_reports/'+restoredId];
assert.equal(restoredRow.archived,false,'restoring an empty virtual day persists adoption');
assert.equal(restoredRow.content.futurePlan,undefined,'restore never sends an unsaved future plan');
assert.equal(sdk.inspectLocalDatabase()['communicationRecords/'+restored.identity.officeId+'~'+restored.identity.childId+'~2026-12-03'],undefined,'restore never creates shared text');
const green=daily.adoptedSupportDays({[restored.identity.childId]:{'12月3日':restoredRow}},{[restored.identity.childId]:{'12月3日':{officeId:restored.identity.officeId}}},restored.identity.officeId);
assert.equal(green[restored.identity.childId].has(3),true,'the table restores the green frame even without a plan or result');
assert.equal(daily.adoptedSupportDays({child:{'12月3日':restoredRow}},{child:{'12月3日':{officeId:'other'}}},restored.identity.officeId).child.has(3),false);
assert.equal(daily.adoptedSupportDays({child:{'12月3日':restoredRow}},{child:{'12月3日':{officeId:restored.identity.officeId,isAbsent:true}}},restored.identity.officeId).child.has(3),false);
for(const id of restored.rowIds)assert.deepEqual(sdk.inspectLocalDatabase()['daily_reports/'+id],beforeRestore['daily_reports/'+id],'restoring the day leaves other rows unchanged');
console.log('PASS: restoring a blank virtual day persists adoption and produces the green table frame without shared text or changes to other days');

const disjoint=await scenario();
disjoint.typePlan('書類で予定を入力');
const journal=createClinicalRuntime(sdk,{db:sdk.firestore,auth:sdk.auth,app:'diary'});
await journal.getDoc(sdk.doc(sdk.firestore,'daily_reports',disjoint.rowIds[0]));
await journal.saveShared(disjoint.identity,{body:'日誌で本文を保存'},2);
await disjoint.savePlan();
assert.equal(Object.keys(disjoint.draftState.current).length,0);
assert.equal(disjoint.conflictEvents.length,0);
const mergedKey=disjoint.identity.officeId+'~'+disjoint.identity.childId+'~'+disjoint.identity.date;
assert.deepEqual(sdk.inspectLocalDatabase()['communicationRecords/'+mergedKey].fields,{body:'日誌で本文を保存',futurePlan:'書類で予定を入力'});
const reloaded=await disjoint.runtime.getDoc(sdk.doc(sdk.firestore,'daily_reports',disjoint.rowIds[0]));
assert.equal(reloaded.data().content.externalInfo,'日誌で本文を保存');
assert.equal(reloaded.data().content.futurePlan,'書類で予定を入力');
console.log('PASS: actual manual per-cell save and the diary save merge separate fields without a prompt; both survive reloading');
