import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {clinicalFixture,scope,canonicalPath,reportPath} from './shared-records/sharedSaveTestFixture.mjs';
const require=createRequire(import.meta.url),ts=require('typescript');
function load(file,imports={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports,id=>imports[id]||(id.startsWith('.')?load(path.resolve(path.dirname(file),id+'.ts'),imports):require(id)));return exports;}
const treePath='children/child/app_categories/書類管理/tree_communications/2026-12-01',rowPath='daily_reports/choice-row';
const conflict={officeId:'office',childId:'child',month:'2026-12',date:'12月1日',field:'treeCommunication',documentPlan:'書類側の通信本文',journalPlan:'日誌側の通信本文'};
function setup(){const f=clinicalFixture({[reportPath]:{officeId:'office',results:{child:{D:conflict.journalPlan,futurePlan:'予定は保持'}}},[treePath]:{officeId:'office',tree_comm_text:conflict.journalPlan,future_plan:'予定は保持'},[rowPath]:{officeId:'office',childId:'child',date:scope.date,planMonth:'2026-12',content:{externalInfo:conflict.documentPlan,futurePlan:'予定は保持',resultInfo:'結果は保持'}}},{canonical:false,app:'documents'});const exports=load('src/lib/unifyFuturePlan.ts',{'./clinicalFirestore':{...f.sdk,clinicalRuntime:f.runtime},'./firebase':{db:{}}});return {...f,unify:exports.unifyFuturePlan};}
const original=setup();await original.runtime.prepareInitialScope(scope);
await assert.rejects(original.runtime.saveShared(scope,{body:conflict.documentPlan},0),error=>error.code==='clinical-initial-choice','reproduces the old red error even after choosing a displayed text');
for(const source of ['document','journal']){
  const f=setup();await f.runtime.prepareInitialScope(scope);
  const before=new Map([reportPath,treePath,rowPath].map(key=>[key,structuredClone(f.data.get(key))]));let checks=0;
  const chosen=await f.unify(conflict,source,{id:'child'},[{id:'choice-row',expected:conflict.documentPlan}],async()=>{checks++;},tx=>tx.set(f.ref('audit/choice'),{source}),0);
  assert.equal(chosen,source==='document'?conflict.documentPlan:conflict.journalPlan);assert.equal(f.data.get(canonicalPath).fields.body,chosen);assert.equal(f.data.get(canonicalPath).fields.futurePlan,'予定は保持');assert.ok(checks>=2,'lease and source verification retained during resolution');
  for(const [key,value] of before)assert.deepEqual(f.data.get(key),value,'legacy sources remain evidence: '+key);
  assert.equal(f.data.get('audit/choice').source,source);
}
const third=setup();third.data.set(treePath,{officeId:'office',tree_comm_text:'画面にない第三の本文'});await third.runtime.prepareInitialScope(scope);
await assert.rejects(third.unify(conflict,'document',{id:'child'},[{id:'choice-row',expected:conflict.documentPlan}],async()=>{},()=>{},0),error=>error.code==='clinical-initial-choice');assert.equal(third.data.has(canonicalPath),false,'never approve a different unseen text');
const changed=setup();await changed.runtime.prepareInitialScope(scope);changed.data.set(treePath,{officeId:'office',tree_comm_text:'比較後に更新された本文'});
await assert.rejects(changed.unify(conflict,'journal',{id:'child'},[{id:'choice-row',expected:conflict.documentPlan}],async()=>{},()=>{},0));assert.equal(changed.data.has(canonicalPath),false);
const denied=setup();await denied.runtime.prepareInitialScope(scope);await assert.rejects(denied.unify(conflict,'document',{id:'child'},[{id:'choice-row',expected:conflict.documentPlan}],async()=>{throw Error('編集権なし');},()=>{},0),/編集権/);assert.equal(denied.data.has(canonicalPath),false);
const racing=setup();await racing.runtime.prepareInitialScope(scope);const resolve=racing.runtime.resolve;
racing.runtime.resolve=async(...args)=>{racing.data.set(treePath,{officeId:'office',tree_comm_text:'保存直前に変わった本文'});return resolve(...args);};
await assert.rejects(racing.unify(conflict,'document',{id:'child'},[{id:'choice-row',expected:conflict.documentPlan}],async()=>{},tx=>tx.set(racing.ref('audit/race'),{chosen:true}),0));assert.equal(racing.data.has(canonicalPath),false);assert.equal(racing.data.has('audit/race'),false,'choice and audit remain atomic when source changes at resolution');
console.log('PASS: reproduce initial-choice loop; both displayed choices save through actual shared runtime, preserve the other field and legacy copies, and reject unseen changes and lost locks');
