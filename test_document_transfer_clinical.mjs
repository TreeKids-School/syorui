import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';
import * as sdk from './test_helpers/clinicalMemorySdk.mjs';import {createClinicalRuntime} from './shared-records/clinicalRuntime.mjs';
const require=createRequire(import.meta.url),ts=require('typescript'),cache=new Map();
class ServerTimestamp {constructor(){this.__localTimestamp=true;}}
const testSdk={...sdk,serverTimestamp:()=>new ServerTimestamp()};
const runtime=createClinicalRuntime(testSdk,{db:sdk.firestore,auth:sdk.auth,app:'documents'});
const facade={...testSdk,clinicalRuntime:runtime,getDoc:ref=>runtime.getDoc(ref),getDocs:query=>runtime.getDocs(query),runTransaction:(_db,callback)=>runtime.transact(callback)};
function load(file){file=path.resolve(file);if(cache.has(file))return cache.get(file);const exports={};cache.set(file,exports);new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports,id=>id.endsWith('clinicalFirestore')?facade:id==='./firebase'?{db:sdk.firestore,auth:sdk.auth}:id.startsWith('.')?load(path.resolve(path.dirname(file),id+'.ts')):require(id));return exports;}
const engine=load('src/lib/documentTransfer.ts');
const identity={officeId:'demo-office',childId:'demo-child',date:'2026-12-01'},key=identity.officeId+'~'+identity.childId+'~'+identity.date;
const rowRef=sdk.doc(sdk.firestore,'daily_reports','transfer-row');
await sdk.setDoc(rowRef,{...identity,planMonth:'2026-12',archived:false,staffId:'staff',type:'tree_report',content:{externalInfo:'旧コピー',futurePlan:'旧予定',resultInfo:'結果の原文'}});
const sourceBody=sdk.inspectLocalDatabase()['communicationRecords/'+key].fields.body;
const record={kind:'daily_reports',id:'transfer-row',officeId:identity.officeId,childId:identity.childId,childName:'検証児童',month:'2026-12',data:{date:identity.date,archived:false,staffId:'staff',content:{externalInfo:sourceBody,futurePlan:'取込で更新した予定',resultInfo:'取込で更新した結果'}}};
const scope={book:'implementation',officeId:identity.officeId,month:'2026-12',childId:identity.childId,children:[{id:identity.childId,fullName:'検証児童',offices:[identity.officeId]}]};
await engine.previewTransfer([record],scope);
const beforeSkip=sdk.inspectLocalDatabase();const skipped=await engine.importTransferRecords([record],scope,false);assert.equal(skipped.skipped,1);assert.deepEqual(sdk.inspectLocalDatabase(),beforeSkip);
const result=await engine.importTransferRecords([record],scope,true);assert.equal(result.saved,1);
let db=sdk.inspectLocalDatabase();assert.equal(db['communicationRecords/'+key].fields.futurePlan,'取込で更新した予定');assert.equal(db[rowRef.path].content.resultInfo,'取込で更新した結果');assert.equal(db[rowRef.path].content.externalInfo,'旧コピー');assert.equal(db['communicationRecords/'+key].fields.body,sourceBody);
console.log('PASS: actual CSV/JSON transfer uses one gateway commit for future plan and row result, preserving old copies and default skip');

const changed={...record,data:{...record.data,content:{...record.data.content,futurePlan:'ファイルの下書き',resultInfo:'次の結果'}}};
await engine.previewTransfer([changed],scope);
const diary=createClinicalRuntime(testSdk,{db:sdk.firestore,auth:sdk.auth,app:'diary'});await diary.getDoc(rowRef);await diary.saveShared(identity,{futurePlan:'プレビュー後の日誌変更'},diary.baseRevision(identity));
const beforeConflict=sdk.inspectLocalDatabase();await assert.rejects(engine.importTransferRecords([changed],scope,true),error=>error.code==='clinical-conflict');assert.deepEqual(sdk.inspectLocalDatabase(),beforeConflict);assert.equal(changed.data.content.futurePlan,'ファイルの下書き');
console.log('PASS: canonical changes after import preview reject both file text and related results and retain the uploaded candidate');

const restore={...record,data:{...record.data,content:{...record.data.content,resultInfo:'明示復元する結果'}}};
await engine.previewTransfer([restore],scope);await engine.importTransferRecords([restore],scope,true);
assert.equal(sdk.inspectLocalDatabase()['communicationRecords/'+key].fields.futurePlan,'取込で更新した予定');
assert.equal(sdk.inspectLocalDatabase()[rowRef.path].content.resultInfo,'明示復元する結果');
console.log('PASS: an explicitly confirmed preview can restore the earlier future plan even when it equals the old editor base');

const newRow={...record,id:'new-transfer-row',data:{...record.data,content:{...record.data.content,futurePlan:'既存の共有予定を変更するファイル'}}};
const sharedPreview=await engine.previewTransfer([newRow],scope);assert.equal(sharedPreview[0].exists,false);assert.equal(sharedPreview[0].sharedOverwrite,true);
const beforeSharedSkip=sdk.inspectLocalDatabase();assert.equal((await engine.importTransferRecords([newRow],scope,false)).skipped,1);assert.deepEqual(sdk.inspectLocalDatabase(),beforeSharedSkip);
console.log('PASS: a new row cannot silently overwrite an already registered shared future plan without explicit overwrite selection');

await engine.previewTransfer([changed],scope);
const other=createClinicalRuntime(sdk,{db:sdk.firestore,auth:sdk.auth,app:'documents'});await other.getDoc(rowRef);await other.commit([{method:'update',ref:rowRef,data:{'content.resultInfo':'他の画面の新しい結果'}}]);
const beforeOwnConflict=sdk.inspectLocalDatabase();await assert.rejects(engine.importTransferRecords([changed],scope,true),/確認後に更新/);assert.deepEqual(sdk.inspectLocalDatabase(),beforeOwnConflict);
console.log('PASS: native transaction refresh cannot relabel a stale file preview as the latest related row state');

await engine.previewTransfer([changed],scope);await engine.importTransferRecords([changed],scope,true);
assert.equal(sdk.inspectLocalDatabase()[rowRef.path].content.resultInfo,changed.data.content.resultInfo);
console.log('PASS: explicit re-preview accepts the fresh row baseline after another editor changed it without rebasing old previews');

const {unifyFuturePlan}=load('src/lib/unifyFuturePlan.ts');const choiceSnapshot=await runtime.getDoc(rowRef);const choiceBases=new Map([[rowRef.path,runtime.acceptCleanDocument(choiceSnapshot,identity)]]);const previousPlan=runtime.record(identity).fields.futurePlan;await unifyFuturePlan({officeId:identity.officeId,childId:identity.childId,month:'2026-12',date:'12月1日',documentPlan:previousPlan,journalPlan:'明示選択した日誌の予定'},'journal',{id:identity.childId},[{id:rowRef.id,expected:previousPlan}],async()=>{},()=>{},runtime.record(identity).revision,choiceBases);
assert.equal(sdk.inspectLocalDatabase()['communicationRecords/'+key].fields.futurePlan,'明示選択した日誌の予定');await runtime.commit([{method:'update',ref:rowRef,data:{'content.resultInfo':'明示統一の後の結果入力'},documentBase:choiceBases.get(rowRef.path)}]);assert.equal(sdk.inspectLocalDatabase()[rowRef.path].content.resultInfo,'明示統一の後の結果入力');
console.log('PASS: actual explicit-unification helper commits related metadata and advances its own row baseline for the next input');
