import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const ts=require('typescript');
const code=ts.transpileModule(readFileSync('src/lib/supportPlanPreviewRead.ts','utf8'),{compilerOptions:{module:1,target:9}}).outputText;
const exports={};
const auth={currentUser:{getIdToken:async()=> 'test-only'}};
const requests=[];
const parent='projects/local-test/databases/(default)/documents';
const first=parent+'/communicationRecords/office~child~2026-12-01';
const second=parent+'/communicationRecords/office~child~2026-12-02';
const plan=(name,date,text,revision)=>({document:{name,fields:{
  officeId:{stringValue:'office'},childId:{stringValue:'child'},date:{stringValue:date},
  revision:{integerValue:String(revision)},fields:{mapValue:{fields:{futurePlan:{stringValue:text}}}},
}}});
let result=[plan(first,'2026-12-01','予定',4),plan(second,'2026-12-02','',5),{readTime:'2026-12-23T00:00:00Z'}];
const imports={'./firebase':{auth,db:{app:{options:{projectId:'local-test'}}}},'./firestoreReadMeter':{measureProjectedRead:(_label,promise)=>promise},'./readDiagnostics':{measureRead:(_label,promise)=>promise}};
new Function('exports','require','fetch',code)(exports,id=>imports[id],async (url,init)=>{
  requests.push({url,query:JSON.parse(init.body).structuredQuery});
  return {ok:true,json:async()=>result};
});
const read=exports.readSavedSupportPlans;
assert.equal((await read('office','child',[])).size,0);
assert.equal(requests.length,0);
const plans=await read('office','child',['2026-12-01','2026-12-02','2026-12-03','2026-12-01']);
assert.deepEqual([...plans],[['2026-12-01',{text:'予定',revision:4}],['2026-12-02',{text:'',revision:5}]]);
assert.equal(requests.length,1,'loads the visible days together');
assert.equal(requests[0].url,'https://firestore.googleapis.com/v1/'+parent+':runQuery');
assert.deepEqual(requests[0].query.select.fields.map(item=>item.fieldPath),['officeId','childId','date','revision','fields.futurePlan']);
assert.deepEqual(requests[0].query.where.fieldFilter.value.arrayValue.values.map(item=>item.referenceValue),[first,second,parent+'/communicationRecords/office~child~2026-12-03']);
result=[plan(first,'2026-12-02','別日',3)];
await assert.rejects(read('office','child',['2026-12-01']),/対象が一致しません/);
console.log('PASS: initial plan display reads only scoped projected fields, preserves blank canonicals, and rejects a mismatched date');
