import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import * as sdk from './test_helpers/clinicalMemorySdk.mjs';
import {createClinicalRuntime} from './shared-records/clinicalRuntime.mjs';
const require=createRequire(import.meta.url),ts=require('typescript');
function load(name,imports={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync('src/lib/'+name+'.ts','utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports,id=>imports[id]??(id.endsWith('meteredFirestore')?imports['firebase/firestore']:undefined)??(id==='../../shared-records/clinicalRuntime.mjs'?require('./shared-records/clinicalRuntime.mjs'):require(id)));return exports;}
const index=load('planPresenceIndex'),session=load('summaryReadSession');
const office='index-test-office',month='2026-12',path=session.summaryPlanPresencePath(office,month).join('/');
const changes=Array.from({length:130},(_,n)=>({childId:'child-'+(n%40),date:month+'-0'+(1+Math.floor(n/40)),source:'document',present:true,revision:1}));
const initial=index.buildPlanPresenceIndex(changes);
await sdk.setDoc(sdk.doc(sdk.firestore,path),initial);
let failIndex=false,reads=0,fallback=0;
const wrapped={...sdk,runTransaction:(db,callback,options)=>sdk.runTransaction(db,tx=>callback({...tx,set(ref,...args){if(failIndex&&ref.path===path)throw Error('fixture index write failed');return tx.set(ref,...args);}}),options)};
const diagnostics={measureRead:(_label,request)=>request};
const imports={'firebase/firestore':wrapped,'./firebase':{db:sdk.firestore,auth:sdk.auth},'./planPresenceIndex':index,'./summaryReadSession':session,'./readDiagnostics':diagnostics,'./monitoringPlanIndex':load('monitoringPlanIndex',{'./supportGoalPlan':load('supportGoalPlan')}),'./supportDailyUniqueness':load('supportDailyUniqueness',{'firebase/firestore':sdk,'./readDiagnostics':diagnostics})};
const {runTransactionWithMonitoring}=load('monitoringPlanTransaction',imports);
const runtime=createClinicalRuntime({...sdk,runTransaction:runTransactionWithMonitoring},{db:sdk.firestore,auth:sdk.auth,app:'documents'});
const scope={officeId:office,childId:'child-0',date:month+'-01'},canonical='communicationRecords/'+[office,scope.childId,scope.date].join('~');
await sdk.setDoc(sdk.doc(sdk.firestore,canonical),{scope,...scope,month,revision:1,fields:{body:'通信を保持',futurePlan:''}});
await runtime.loadMonth(office,scope.childId,month);
await runtime.saveShared(scope,{futurePlan:'保存した予定'},1,async()=>{});
assert.equal(sdk.inspectLocalDatabase()[canonical].fields.futurePlan,'保存した予定');
assert.deepEqual(sdk.inspectLocalDatabase()[path].sources[scope.childId][scope.date],{document:true,documentRevision:2});
assert.equal(sdk.inspectLocalDatabase()[path].initialized,true);
assert.equal(sdk.inspectLocalDatabase()[path].generation,initial.generation+1,'document wrapper and common runtime must not update the index twice');
const before=sdk.inspectLocalDatabase();failIndex=true;
await assert.rejects(runtime.saveShared(scope,{futurePlan:'失敗する予定'},2,async()=>{}),/fixture/);
assert.deepEqual(sdk.inspectLocalDatabase(),before,'index failure rolls back canonical text and receipt/history too');failIndex=false;
const second={...scope,childId:'child-1'};
await Promise.all([
  runTransactionWithMonitoring(sdk.firestore,async tx=>tx.set(sdk.doc(sdk.firestore,'communicationRecords',office+'~child-0~'+scope.date),{revision:3,fields:{futurePlan:''}},{merge:true})),
  runTransactionWithMonitoring(sdk.firestore,async tx=>tx.set(sdk.doc(sdk.firestore,'communicationRecords',office+'~child-1~'+scope.date),{scope:second,...second,month,revision:1,fields:{body:'他児童の通信',futurePlan:'他児童'}},{merge:true})),
]);
let saved=sdk.inspectLocalDatabase()[path];
assert.equal(saved.sources['child-0'][scope.date].document,false);
assert.equal(saved.sources['child-1'][scope.date].document,true);
await runTransactionWithMonitoring(sdk.firestore,async tx=>tx.set(sdk.doc(sdk.firestore,'futurePlanSubmissions','fictional-submission'),{schemaVersion:1,sourceApp:'diary',...scope,futurePlan:'日誌から届いた予定'}));
saved=sdk.inspectLocalDatabase()[path];
assert.equal(index.planPresenceChildren(saved)['child-0'][scope.date],true,'a diary submission also supplies the mark');
assert.equal(saved.sources['child-0'][scope.date].document,false,'receiving does not adopt or overwrite document text');
assert.equal(sdk.inspectLocalDatabase()[canonical].fields.futurePlan,'');
const reader=load('summaryPlanPresenceRead',{
  './summaryPlanPresenceReader':load('summaryPlanPresenceReader',{'./planPresenceIndex':index}),
  ...imports,'firebase/firestore':{...sdk,getDocFromServer:ref=>{reads++;return sdk.getDocFromServer(ref);}},
  './summarySavedPlans':{readSummarySavedPlans:async()=>{fallback++;return {docs:[],children:{old:{[scope.date]:true}}};}},
});
const result=await reader.readSummaryPlanPresence(office,month);
assert.equal(reads,1,'forty children require one monthly index document');assert.equal(fallback,0);
assert.equal(result.children['child-0'][scope.date],true);
assert.equal(Object.keys(result.children).length,40);
for(let refresh=0;refresh<5;refresh++){
  const before=reads;
  const next=await reader.readSummaryPlanPresence(office,month);
  assert.equal(reads-before,1,'each real reader refresh fetches only the monthly index');
  assert.equal(fallback,0,'none of 130 records are queried again');
  assert.equal(next.children['child-0'][scope.date],true,'diary-only presence survives refresh');
}
const clearing=createClinicalRuntime({...sdk,runTransaction:runTransactionWithMonitoring},{db:sdk.firestore,auth:sdk.auth,app:'documents'});
await clearing.loadMonth(office,second.childId,month);
await clearing.saveShared(second,{futurePlan:''},1,async()=>{});
assert.equal(index.planPresenceChildren(sdk.inspectLocalDatabase()[path])['child-1'][scope.date],false,'explicit plan clearing also removes the mark in the same transaction');
const bodyOnly=createClinicalRuntime({...sdk,runTransaction:runTransactionWithMonitoring},{db:sdk.firestore,auth:sdk.auth,app:'documents'});
await bodyOnly.loadMonth(office,scope.childId,month);
await bodyOnly.saveShared(scope,{body:'本文だけを変更'},3,async()=>{});
assert.equal(sdk.inspectLocalDatabase()[path].sources['child-0'][scope.date].document,false,'a body edit does not manufacture a document plan');
assert.equal(index.planPresenceChildren(sdk.inspectLocalDatabase()[path])['child-0'][scope.date],true,'a body edit preserves the diary submission mark');
assert.equal(sdk.inspectLocalDatabase()[path].sources['child-0'][scope.date].documentRevision,4,'body-only changes advance the canonical revision in the index');
await runTransactionWithMonitoring(sdk.firestore,async tx=>tx.update(sdk.doc(sdk.firestore,canonical),{'fields.body':'本文だけの部分更新',revision:5}));
assert.equal(sdk.inspectLocalDatabase()[path].sources['child-0'][scope.date].documentRevision,5,'a partial body patch also advances the revision');
assert.equal(sdk.inspectLocalDatabase()[path].sources['child-0'][scope.date].document,false);
assert.equal(sdk.inspectLocalDatabase()[path].sources['child-0'][scope.date].diary,true);
await assert.rejects(runTransactionWithMonitoring(sdk.firestore,async tx=>tx.delete(sdk.doc(sdk.firestore,canonical))),/削除/);
await sdk.deleteDoc(sdk.doc(sdk.firestore,path));
const uninitialized=await reader.readSummaryPlanPresence(office,month);
assert.equal(uninitialized.indexed,false);assert.equal(uninitialized.children.old[scope.date],true);
assert.equal(fallback,1);assert.equal(sdk.inspectLocalDatabase()[path],undefined,'reading does not create or migrate real indexes');
assert.equal(index.applyPlanPresenceChanges(undefined,changes).initialized,false,'one new save cannot declare an entire legacy month complete');
console.log('PASS: 130 records / 40 children, five consecutive refreshes each read one index and zero detail records; canonical/index atomic rollback; diary OR document; uninitialized fallback never migrates');
const rowValue={officeId:office,childId:'duplicate-child',date:month+'-18',planMonth:month,type:'tree_report',content:{resultInfo:'元の記録'}};
await sdk.setDoc(sdk.doc(sdk.firestore,'daily_reports','legacy-duplicate-test'),rowValue);
await assert.rejects(runTransactionWithMonitoring(sdk.firestore,async tx=>tx.set(sdk.doc(sdk.firestore,'daily_reports','another-new-id'),rowValue)),/すでにあります/);
assert.equal(sdk.inspectLocalDatabase()['daily_reports/another-new-id'],undefined);
const otherRow={...rowValue,childId:'simultaneous-new'};
const attempts=await Promise.allSettled(['new-a','new-b'].map(id=>runTransactionWithMonitoring(sdk.firestore,async tx=>tx.set(sdk.doc(sdk.firestore,'daily_reports',id),otherRow))));
assert.equal(attempts.filter(result=>result.status==='fulfilled').length,1,'two different creation paths cannot create the same day');
assert.equal(attempts.filter(result=>result.status==='rejected').length,1);
console.log('PASS: legacy day already present rejects new ID; simultaneous day reservations permit only one row');
