import assert from 'node:assert/strict';
import * as sdk from './test_helpers/clinicalMemorySdk.mjs';
import {createClinicalRuntime}from'./shared-records/clinicalRuntime.mjs';
class ServerTimestamp{constructor(){this.__localTimestamp=true;}}
const commonSdk={...sdk,serverTimestamp:()=>new ServerTimestamp()};
const scope={officeId:'demo-office',childId:'demo-child',date:'2026-12-01'},key=Object.values(scope).join('~');
const row=sdk.doc(sdk.firestore,'daily_reports','mixed-release-row'),legacy=sdk.doc(sdk.firestore,'reports','demo-office_2026-12-01');
await sdk.setDoc(row,{...scope,planMonth:'2026-12',archived:false,content:{resultInfo:'元の結果',futurePlan:'旧予定',externalInfo:'旧通信'}});
await sdk.setDoc(legacy,{officeId:scope.officeId,children:[{id:scope.childId}],results:{[scope.childId]:{D:'旧通信',futurePlan:'旧予定'}}});
const conflicts=[],runtime=createClinicalRuntime(commonSdk,{db:sdk.firestore,auth:sdk.auth,app:'documents',onConflict:value=>conflicts.push(value)});
const initial=await runtime.getDoc(row),handle=runtime.acceptCleanDocument(initial,scope);
await runtime.saveShared(scope,{body:'新版の正本',futurePlan:'新版の予定'},1);
// Simulates an old client bypassing the common gateway. Memory SDK does not
// enforce server rules; these assertions are not a Firestore-rule test.
await sdk.updateDoc(legacy,{['results.'+scope.childId+'.D']:'旧端末が後から保存', ['results.'+scope.childId+'.futurePlan']:'旧端末の予定'});
assert.equal((await sdk.getDoc(legacy)).data().results[scope.childId].D,'旧端末が後から保存');
assert.equal((await runtime.getDoc(legacy)).data().results[scope.childId].D,'新版の正本');
assert.equal(runtime.record(scope).fields.futurePlan,'新版の予定');assert.equal(conflicts.length,0);
console.log('PASS: mixed legacy/common writes split old and new views; canonical reads neither mirror nor automatically warn about later legacy changes');
await runtime.commit([{method:'update',ref:row,data:{'content.resultInfo':'新版で保存した結果'},documentBase:handle}]);
const canonicalRevision=runtime.record(scope).revision;
await sdk.updateDoc(row,{'content.resultInfo':'古い画面の結果'});
assert.equal((await sdk.getDoc(row)).data().content.resultInfo,'古い画面の結果');assert.equal(runtime.record(scope).revision,canonicalRevision);
console.log('PASS: an old direct write can still overwrite a shared daily row without changing the canonical revision when server policy permits it');
await assert.rejects(runtime.commit([{method:'update',ref:row,data:{'content.resultInfo':'次の新版入力'}}]),error=>error.code==='clinical-row-conflict');
assert.equal((await sdk.getDoc(row)).data().content.resultInfo,'古い画面の結果');
console.log('PASS: the next common save detects changed raw row state, but does not retroactively prevent the old client overwrite');
