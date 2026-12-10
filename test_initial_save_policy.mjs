import assert from 'node:assert/strict';
import fs from 'node:fs';import {createRequire} from 'node:module';
import {createClinicalRuntime} from './shared-records/clinicalRuntime.mjs';
import {clinicalFixture,scope,reportPath,canonicalPath} from './shared-records/sharedSaveTestFixture.mjs';
const require=createRequire(import.meta.url),ts=require('typescript');
const rowPath='daily_reports/initial-book-row',key=Object.values(scope).join('~');
const seed=(future='')=>({
 [reportPath]:{officeId:scope.officeId,children:[{id:scope.childId}],results:{[scope.childId]:{D:'途中の通信',futurePlan:future}}},
 [rowPath]:{...scope,planMonth:scope.date.slice(0,7),archived:false,content:{externalInfo:'途中の通信',futurePlan:future,resultInfo:'元の結果'}},
});
function peer(f){return createClinicalRuntime(f.sdk,{db:{},auth:f.auth,app:'documents',storage:f.storage,onConflict:value=>f.conflicts.push(value)});}
for(const app of ['diary','documents']){
 const f=clinicalFixture(seed(),{canonical:false,app});await f.runtime.getDoc(f.ref(reportPath));await f.runtime.getDoc(f.ref(rowPath));
 await f.runtime.saveShared(scope,{futurePlan:'今回記入した予定'},0,undefined,[],{futurePlan:''});
 assert.deepEqual(f.data.get(canonicalPath).fields,{body:'途中の通信',futurePlan:'今回記入した予定'});assert.equal(f.conflicts.length,0);
}
{
 const f=clinicalFixture(seed(),{canonical:false});await f.runtime.getDoc(f.ref(reportPath));
 await f.runtime.saveShared(scope,{body:'途中の通信に続きを追加'},0,undefined,[],{body:'途中の通信'});
 assert.equal(f.data.get(canonicalPath).fields.body,'途中の通信に続きを追加');assert.equal(f.conflicts.length,0);
}
{
 const f=clinicalFixture(seed(),{canonical:false}),other=peer(f);await f.runtime.getDoc(f.ref(reportPath));await other.getDoc(f.ref(reportPath));
 await f.runtime.saveShared(scope,{body:'先に日誌の本文を保存'},0,undefined,[],{body:'途中の通信'});
 await other.saveShared(scope,{futurePlan:'書類で最初の予定を記入'},0,undefined,[],{futurePlan:''});
 assert.deepEqual(f.data.get(canonicalPath).fields,{body:'先に日誌の本文を保存',futurePlan:'書類で最初の予定を記入'});assert.equal(f.conflicts.length,0);
}
{
 const f=clinicalFixture(seed(),{canonical:false});await f.runtime.getDoc(f.ref(reportPath));
 f.data.get(reportPath).results[scope.childId].D='編集開始後に日誌で本文を更新';
 await assert.rejects(f.runtime.saveShared(scope,{body:'旧表示から続けて入力'},0,undefined,[],{body:'途中の通信'}),error=>String(error.code).startsWith('clinical-'));
 assert.equal(f.data.has(canonicalPath),false);assert.equal(f.data.get(reportPath).results[scope.childId].D,'編集開始後に日誌で本文を更新');
 assert.ok(f.runtime.savedDrafts().some(request=>request.edits.some(edit=>edit.patch?.body==='旧表示から続けて入力')));
}
{
 const f=clinicalFixture(),other=peer(f);await f.runtime.getDoc(f.ref(reportPath));await other.getDoc(f.ref(reportPath));
 await f.runtime.saveShared(scope,{body:'別画面の新しい本文'},2);await other.saveShared(scope,{futurePlan:'こちらで追加した予定'},2);
 assert.deepEqual(f.data.get(canonicalPath).fields,{body:'別画面の新しい本文',futurePlan:'こちらで追加した予定'});assert.equal(f.conflicts.length,0);
 await other.saveShared(scope,{body:'別画面の新しい本文'},2);assert.equal(f.conflicts.length,0);
}
{
 const f=clinicalFixture(),other=peer(f);await f.runtime.getDoc(f.ref(reportPath));await other.getDoc(f.ref(reportPath));
 await f.runtime.saveShared(scope,{futurePlan:''},2);
 await assert.rejects(other.saveShared(scope,{futurePlan:'古い表示から続きを記入'},2),error=>error.code==='clinical-conflict');
 assert.equal(f.data.get(canonicalPath).fields.futurePlan,'','intentional remote clearing is an edit, not an uninitialized blank');
 assert.ok(other.savedDrafts().some(request=>request.edits.some(edit=>edit.patch?.futurePlan==='古い表示から続きを記入')));
}
// The real document batch must keep its bound row baseline after silent first save.
const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync('src/lib/documentClinicalBatch.ts','utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports,require);
{
 const f=clinicalFixture(seed(),{canonical:false,app:'documents'}),ref=f.ref(rowPath),snapshot=await f.runtime.getDoc(ref);await f.runtime.getDoc(f.ref(reportPath));
 const bases=new Map([[rowPath,f.runtime.acceptCleanDocument(snapshot,scope)]]),initialHandle=bases.get(rowPath);let checks=0;
 const access={verify:async()=>{checks++;},track:value=>value};
 const batch=exports.documentClinicalBatch(f.runtime,access,new Map([[key,0]]),bases,new Map([[key,{body:'途中の通信',futurePlan:''}]]));
 batch.set(ref,{content:{futurePlan:'書類の最初の予定',isVerified:true}},{merge:true});await batch.commit();
 assert.equal(f.data.get(canonicalPath).fields.futurePlan,'書類の最初の予定');assert.equal(f.conflicts.length,0);assert.notEqual(bases.get(rowPath),initialHandle);assert.ok(checks>0);
 const revision=f.runtime.record(scope).revision,next=exports.documentClinicalBatch(f.runtime,access,new Map([[key,revision]]),bases,new Map([[key,{body:'途中の通信',futurePlan:'書類の最初の予定'}]]));
 next.set(ref,{content:{futurePlan:'書類の最初の予定に追記'}},{merge:true});await next.commit();assert.equal(f.conflicts.length,0);
 const other=peer(f);await other.getDoc(ref);const baseRevision=f.runtime.record(scope).revision;await other.saveShared(scope,{futurePlan:'日誌で更新した予定'},baseRevision);
 const before=structuredClone(f.data.get(rowPath));const conflicted=exports.documentClinicalBatch(f.runtime,access,new Map([[key,baseRevision]]),bases,new Map([[key,{body:'途中の通信',futurePlan:'書類の最初の予定に追記'}]]));
 conflicted.set(ref,{content:{futurePlan:'古い表示からさらに追記',isVerified:false}},{merge:true});await assert.rejects(conflicted.commit(),error=>error.code==='clinical-conflict');assert.deepEqual(f.data.get(rowPath),before);
}
console.log('PASS: silent same/one-sided first saves, normal continuation, different-field merge, same final value, deliberate clearing conflict, real document baseline advancement and atomic rejection');
