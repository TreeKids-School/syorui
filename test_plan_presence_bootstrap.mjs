import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
function load(name,imports={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync('src/lib/'+name+'.ts','utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports,id=>imports[id]??(id==='../../shared-records/clinicalRuntime.mjs'?require('./shared-records/clinicalRuntime.mjs'):require(id)));return exports;}
const index=load('planPresenceIndex');
const bootstrap=load('planPresenceBootstrap',{'./planPresenceIndex':index});
const sender=load('diaryPlanPresenceSend',{'./planPresenceIndex':index});
const scope={officeId:'fictional-office',month:'2026-12'},date=scope.month+'-18',childId='fictional-child';
const submission={schemaVersion:1,sourceApp:'diary',...scope,childId,date,futurePlan:'日誌からの予定',senderUid:'fictional-staff',createdAt:'2026-12-24T01:00:00.000Z'};
delete submission.month;
const id='11111111-1111-4111-8111-111111111111';
const documents=Array.from({length:40},(_,n)=>({id:[scope.officeId,'child-'+n,date].join('~'),data:{officeId:scope.officeId,childId:'child-'+n,date,revision:2,fields:{futurePlan:n?'':'書類の予定'}}}));
let saved,writes=0,fail=false,ready={protocolVersion:2,documents:true,diary:true,legacyWritesBlocked:true};
const io={readIndex:async()=>structuredClone(saved),readDocuments:async()=>documents,readSubmissions:async()=>[{id,data:submission}],commitIndex:async(_scope,prepare)=>{const value=prepare(saved,ready);if(fail)throw Error('offline write failure');saved=value;writes++;}};
const prepared=await bootstrap.preparePlanPresenceBootstrap(io,scope);
await assert.rejects(bootstrap.preparePlanPresenceBootstrap({...io,readIndex:async()=>({schemaVersion:1,children:{old:true}})},scope),/旧形式/);
assert.equal(writes,0,'preparation is read only');
assert.equal(prepared.documentCount,40);assert.equal(prepared.submissionCount,1);
ready.diary=false;
await assert.rejects(bootstrap.commitPlanPresenceBootstrap(io,prepared),/日誌/);assert.equal(saved,undefined);
ready.diary=true;ready.legacyWritesBlocked=false;
await assert.rejects(bootstrap.commitPlanPresenceBootstrap(io,prepared),/旧保存/);assert.equal(saved,undefined);
ready.legacyWritesBlocked=true;
saved=index.applyPlanPresenceChanges(undefined,[{childId:'other',date,source:'document',present:true,revision:1}]);
await assert.rejects(bootstrap.commitPlanPresenceBootstrap(io,prepared),/再取得/);
assert.equal(saved.sources.other[date].document,true,'a concurrent save cannot disappear under initialization');
const retry=await bootstrap.preparePlanPresenceBootstrap(io,scope);
fail=true;await assert.rejects(bootstrap.commitPlanPresenceBootstrap(io,retry),/offline/);assert.equal(saved.initialized,false);
fail=false;await bootstrap.commitPlanPresenceBootstrap(io,retry);
assert.equal(saved.initialized,true);assert.equal(index.planPresenceChildren(saved)[childId][date],true);
assert.equal(saved.sources['child-0'][date].documentRevision,2);
await assert.rejects(bootstrap.preparePlanPresenceBootstrap({...io,readDocuments:async()=>[{...documents[0],data:{...documents[0].data,date:'2026-12-32'}}]},scope),/対象/);
await assert.rejects(bootstrap.preparePlanPresenceBootstrap({...io,readDocuments:async()=>[{...documents[0],id:'wrong-id'}]},scope),/検証/);
console.log('PASS: read-only preparation, scope/date/ID validation, writer readiness, concurrent save refusal, initialization failure rollback');

const previewBefore={...saved,initialized:false};
const previewPrepared={...prepared,before:JSON.stringify(previewBefore)};
const preview=bootstrap.localPlanPresencePreview(previewBefore,previewPrepared,'2026-12-24T08:00:00Z');
const reordered=Object.fromEntries(Object.entries(previewBefore).reverse());
assert.equal(bootstrap.localPlanPresencePreview(reordered,previewPrepared,'2026-12-24T08:00:00Z').initialized,false,'Firestore field order alone must not be treated as a concurrent write');
assert.equal(preview.initialized,false,'local preview must never declare public writer readiness');
assert.equal(preview.localPreview.complete,true);
assert.throws(()=>bootstrap.localPlanPresencePreview({...previewBefore,generation:999},previewPrepared,'2026-12-24T08:00:00Z'),/再取得/);
assert.throws(()=>bootstrap.localPlanPresencePreview({...previewBefore,initialized:true},{...previewPrepared,before:JSON.stringify({...previewBefore,initialized:true})},'2026-12-24T08:00:00Z'),/完成済み/);
const {createSummaryPlanPresenceReader}=load('summaryPlanPresenceReader',{'./planPresenceIndex':index});
let monthly=preview,scans=0,checks=0;
const activeReader=createSummaryPlanPresenceReader({
  readIndex:async()=>{checks++;return {data:()=>monthly};},
  readFallback:async()=>{throw Error('unexpected fallback');}
});
const rollout={prepareMonth:async(office,month,before)=>{
  scans++;
  const build=await bootstrap.preparePlanPresenceBootstrap({...io,readIndex:async()=>before},{officeId:office,month});
  assert.throws(()=>bootstrap.checkedStaffMonth({...monthly,generation:monthly.generation+1},build),/変更/);
  monthly=bootstrap.checkedStaffMonth(monthly,build);
  return {value:monthly,reads:72};
}};
const firstCheck=await activeReader(scope.officeId,scope.month,rollout);
assert.equal(firstCheck.incrementalReadUsage.serverReads,73);
assert.equal(monthly.initialized,false);
assert.equal(index.hasCheckedMonth(monthly,'different',scope.month),false);
assert.equal(index.hasCheckedMonth(monthly,scope.officeId,'2026-11'),false);
monthly=index.applyPlanPresenceChanges(monthly,[{childId,date,source:'document',present:false,revision:4}]);
for(let i=0;i<3;i++){
  const read=await activeReader(scope.officeId,scope.month,rollout);
  assert.equal(read.docs.length,1);assert.equal(read.children[childId][date],true);
}
assert.equal(scans,1);assert.equal(checks,4);
console.log('PASS: checked rollout first scan, concurrent refusal, office/month isolation, three one-document refreshes');
{
  let current=true,stored,commits=0;
  const auth={currentUser:{}};
  const api=load('staffPlanMonth',{
    './firebase':{auth,db:{}},
    './planPresenceIndex':index,'./planPresenceBootstrap':bootstrap,
    './summaryReadSession':load('summaryReadSession'),
    './planPresenceMaintenance':{planPresenceMaintenanceIO:()=>io},
    './meteredFirestore':{doc:(_, ...parts)=>parts.join('/'),runTransaction:(_,work)=>work({
      get:async()=>({data:()=>stored}),set:(ref,value)=>{
        assert.equal(ref,'offices/fictional-office/summary_plan_presence/2026-12');
        stored=value;commits++;
      }
    })}
  });
  const prepareMonth=api.prepareStaffPlanMonth(()=>current);
  const result=await prepareMonth(scope.officeId,scope.month,undefined);
  assert.equal(result.reads,72);
  assert.equal(index.hasCheckedMonth(stored,scope.officeId,scope.month),true);
  await prepareMonth(scope.officeId,scope.month,undefined);
  assert.equal(commits,1,'a parallel winner cannot be overwritten');
  current=false;
  await assert.rejects(prepareMonth(scope.officeId,scope.month,undefined),/表示対象/);
  current=true;auth.currentUser={};
  await assert.rejects(prepareMonth(scope.officeId,scope.month,undefined),/表示対象/);
  assert.equal(commits,1);
}
let previewReads=0,previewFallback=0;
const previewReader=createSummaryPlanPresenceReader({readIndex:async()=>{previewReads++;return {data:()=>preview};},readFallback:async()=>{previewFallback++;return {docs:[],children:{}};}});
for(let update=0;update<4;update++)assert.equal((await previewReader(scope.officeId,scope.month,{allowLocalPreview:true})).indexed,true);
assert.equal(previewReads,4);assert.equal(previewFallback,0);
assert.equal((await previewReader(scope.officeId,scope.month)).indexed,false,'ordinary/public clients never consume a local-only readiness marker');
assert.equal(previewFallback,1);
assert.equal((await previewReader('other-office',scope.month,{allowLocalPreview:true})).indexed,false);
assert.equal(previewFallback,2);
const advanced=index.applyPlanPresenceChanges(preview,[{childId,date,source:'document',present:true,revision:9}]);
assert.deepEqual(advanced.localPreview,preview.localPreview);
console.log('PASS: explicit local preview remains publicly incomplete; repeated opted-in reads cost one; default/wrong scope cannot opt in; saves retain the marker');

const database=new Map(),indexPath=`offices/${scope.officeId}/summary_plan_presence/${scope.month}`;
database.set(indexPath,index.buildPlanPresenceIndex([{childId,date,source:'document',present:false,revision:2}]));
let failSend=false,queue=Promise.resolve();
const sendIO={transaction:work=>{const task=queue.then(async()=>{const staged=new Map(database);const result=await work({get:async path=>structuredClone(staged.get(path)),set:(path,value)=>{if(failSend&&path===indexPath)throw Error('index unavailable');staged.set(path,structuredClone(value));}});database.clear();for(const entry of staged)database.set(...entry);return result;});queue=task.catch(()=>{});return task;}};
failSend=true;await assert.rejects(sender.sendDiaryPlanWithPresence(sendIO,id,submission),/index unavailable/);
assert.equal(database.has('futurePlanSubmissions/'+id),false,'a failed index does not leave a successful submission');
failSend=false;await sender.sendDiaryPlanWithPresence(sendIO,id,submission);
assert.equal(database.get(indexPath).sources[childId][date].diary,true);
assert.equal(database.get(indexPath).sources[childId][date].document,false);
const generation=database.get(indexPath).generation;
assert.equal((await sender.sendDiaryPlanWithPresence(sendIO,id,submission)).duplicate,true);
assert.equal(database.get(indexPath).generation,generation,'retry is a no-op without a second index write');
await assert.rejects(sender.sendDiaryPlanWithPresence(sendIO,id,{...submission,futurePlan:'違う本文'}),/異なる/);
await Promise.all([sender.sendDiaryPlanWithPresence(sendIO,'22222222-2222-4222-8222-222222222222',{...submission,childId:'other-child'}),sender.sendDiaryPlanWithPresence(sendIO,'33333333-3333-4333-8333-333333333333',{...submission,date:'2026-12-19'})]);
assert.equal(database.get(indexPath).sources['other-child'][date].diary,true);
assert.equal(database.get(indexPath).sources[childId]['2026-12-19'].diary,true);
assert.equal(database.get(indexPath).sources[childId][date].documentRevision,2);
assert.ok(!Array.from(database.keys()).some(path=>path.startsWith('communicationRecords/')||path.startsWith('staff/')),'submission never adopts the text or completes a task');
console.log('PASS: diary submission/index atomic rollback, idempotent retry, changed payload refusal, concurrent child/day retention, no canonical/task writes');
