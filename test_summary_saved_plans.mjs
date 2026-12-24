import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
const code=ts.transpileModule(readFileSync('src/lib/summarySavedPlans.ts','utf8'),{compilerOptions:{module:1,target:9}}).outputText;
const auth={currentUser:{getIdToken:async()=> 'test-only'}},requests=[];
const parent='projects/local-test/databases/(default)/documents';
const plan=(child,date,text)=>({document:{name:parent+'/communicationRecords/'+['office',child,date].join('~'),fields:{
  officeId:{stringValue:'office'},childId:{stringValue:child},date:{stringValue:date},
  fields:{mapValue:{fields:{futurePlan:{stringValue:text},body:{stringValue:'not requested'}}}},
}}});
let entries=[plan('child','2026-12-01','保存済みの予定'),plan('child','2026-12-04',''),plan('other','2026-12-08','別の予定')];
const exports={};
new Function('exports','require','fetch',code)(exports,id=>id==='./firestoreReadMeter'?{measureProjectedRead:(_label,promise)=>promise}:{auth,db:{app:{options:{projectId:'local-test'}}}},async (_url,init)=>{
  requests.push(JSON.parse(init.body).structuredQuery);
  return {ok:true,json:async()=>entries};
});
const result=await exports.readSummarySavedPlans('office','2026-12');
assert.deepEqual(result.children,{child:{'2026-12-01':true,'2026-12-04':false},other:{'2026-12-08':true}});
assert.deepEqual(requests[0].select.fields.map(item=>item.fieldPath),['officeId','childId','date','fields.futurePlan']);
assert.deepEqual(requests[0].where.compositeFilter.filters.map(item=>item.fieldFilter.value.stringValue),['office','2026-12']);
entries=[plan('child','2026-11-01','別月')];
await assert.rejects(exports.readSummarySavedPlans('office','2026-12'),/対象が一致/);
entries=[{error:{message:'denied'}}];
await assert.rejects(exports.readSummarySavedPlans('office','2026-12'),/確認できません/);
const page=readFileSync('src/pages/MonthlySummary.tsx','utf8');
assert.match(page,/useSource\(presenceSource/);
assert.match(page,/localPlanPresencePreviewEnabled\(import\.meta\.env\.DEV/);
assert.doesNotMatch(page,/summaryPlanPresencePath/);
console.log('PASS: table uses scoped canonical saved plans, preserves explicit blanks, and requests no communication body');
