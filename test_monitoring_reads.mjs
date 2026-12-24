import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import * as memory from './test_helpers/clinicalMemorySdk.mjs';
import {createClinicalRuntime} from './shared-records/clinicalRuntime.mjs';

const require=createRequire(import.meta.url),ts=require('typescript');
function load(name,imports={}){
  const exports={};
  const code=ts.transpileModule(fs.readFileSync('src/lib/'+name+'.ts','utf8'),{compilerOptions:{module:1,target:9}}).outputText;
  new Function('exports','require',code)(exports,id=>imports[id]??(id.endsWith('meteredFirestore')?imports['firebase/firestore']:undefined)??(id==='../../shared-records/clinicalRuntime.mjs'?require('./shared-records/clinicalRuntime.mjs'):require(id)));
  return exports;
}
const diagnostics=load('readDiagnostics');
const index=load('monitoringPlanIndex',{'./supportGoalPlan':load('supportGoalPlan')});
const {auth,firestore:db}=memory;
const queries=[];
let fail=false;
const sdk={...memory,getDocsFromServer:async request=>{
  queries.push(request);
  if(fail)throw Error('quota');
  return memory.getDocsFromServer(request);
}};
const session=load('summaryReadSession');
const imports={'firebase/firestore':sdk,'./firebase':{auth,db},'./monitoringPlanIndex':index,'./readDiagnostics':diagnostics,'./summaryReadSession':session,'./planPresenceIndex':load('planPresenceIndex'),'./supportDailyUniqueness':load('supportDailyUniqueness',{'firebase/firestore':sdk,'./readDiagnostics':diagnostics})};
const {runTransactionWithMonitoring}=load('monitoringPlanTransaction',imports);
const {getMonitoringPlans,getRegisteredMonitoringMonth}=load('monitoringPlans',imports);
const runtime=createClinicalRuntime({...sdk,runTransaction:runTransactionWithMonitoring},{db,auth,app:'documents'});
const office='monitoring-office',month='2026-12';
const plan=(id,childId,startMonth,data={})=>({
  ref:memory.doc(db,'professionalPlans',id),
  value:{officeId:office,childId,status:'final',startMonth,...data},
});
const a=plan('a','child-a','2026-07',{longTermGoal:'archival source only'});
const b=plan('b','child-b','2026-06');
const draft=plan('draft','child-b','2026-12',{status:'draft'});
const legacy=plan('legacy','child-c','',{createdAt:'2026-10-02'});
for(const {ref,value} of [a,b,draft,legacy])await memory.setDoc(ref,value);

const [registered,notices]=await Promise.all([getRegisteredMonitoringMonth(office,month),getMonitoringPlans(office)]);
assert.deepEqual([...registered.ids],['child-a','child-c']);
assert.equal(notices.length,3);
assert.ok(notices.every(plan=>!('longTermGoal' in plan)));
assert.equal(queries.length,1,'table and notifications share the office bootstrap');
assert.deepEqual(queries[0].constraints.map(({field,value})=>[field,value]),[['officeId',office],['status','final']]);
const path=index.monitoringIndexPath(office).join('/');
assert.deepEqual(memory.inspectLocalDatabase()[path].months[month],['child-a','child-c']);
assert.deepEqual([...(await getRegisteredMonitoringMonth(office,'2027-01')).ids],['child-c']);
const beforeReopen=diagnostics.readDiagnostics().find(row=>row.label==='個別支援計画・期限一覧').documents;
await getRegisteredMonitoringMonth(office,month);
assert.equal(diagnostics.readDiagnostics().find(row=>row.label==='個別支援計画・期限一覧').documents,beforeReopen+1);
assert.equal(queries.length,1,'next month and reopened month never re-read office finals');

const guards=[];
async function save(body){
  await runtime.transact(async tx=>{guards.push('verified');await body(tx);});
}
await assert.rejects(runtime.transact(async tx=>{tx.set(b.ref,{startMonth:month},{merge:true});throw Error('lease');}),/lease/);
assert.deepEqual(memory.inspectLocalDatabase()[path].months[month],['child-a','child-c']);
await save(tx=>tx.set(b.ref,{startMonth:month,createdAt:'2026-12-01'},{merge:true}));
assert.deepEqual([...(await getRegisteredMonitoringMonth(office,month)).ids],['child-a','child-b','child-c']);
await save(tx=>tx.update(b.ref,{archived:true}));
assert.deepEqual([...(await getRegisteredMonitoringMonth(office,month)).ids],['child-a','child-c']);
await save(tx=>tx.set(b.ref,{archived:false},{merge:true}));
assert.deepEqual([...(await getRegisteredMonitoringMonth(office,'2027-01')).ids],['child-b','child-c']);
await save(tx=>tx.delete(b.ref));
assert.deepEqual([...(await getRegisteredMonitoringMonth(office,'2027-01')).ids],['child-c']);
assert.ok(!(await getMonitoringPlans(office)).some(plan=>plan.id==='b'));
assert.equal(guards.length,4);
const generation=memory.inspectLocalDatabase()[path].generation;
await save(tx=>tx.update(a.ref,{longTermGoal:'edited text only'}));
await save(tx=>tx.update(draft.ref,{startMonth:'2027-02'}));
assert.equal(memory.inspectLocalDatabase()[path].generation,generation);
assert.equal(queries.length,1,'save, archive, restore and delete do not query other children');

fail=true;
await assert.rejects(getMonitoringPlans('failed-office'),/quota/);
fail=false;
assert.deepEqual(await getMonitoringPlans('failed-office'),[]);
assert.equal(queries.length,3,'failure retries and other offices have isolated indexes');
console.log('PASS: office bootstrap shared once, persisted month reuse, and atomic child-only deadline changes');

const {createTableReadMeter}=load('tableReadUsage');
const documentReads=[];
const {readSummaryDaily}=load('summaryDailyReads',{
  ...imports,'firebase/firestore':{...sdk,getDocFromServer:ref=>{documentReads.push(ref.path);return sdk.getDocFromServer(ref);}},
  './clinicalFirestore':{...sdk,getDoc:ref=>{documentReads.push(ref.path);return sdk.getDoc(ref);}},
  './synchronizedQuery':{getSynchronizedDocs:(_key,request)=>sdk.getDocsFromServer(request)},
});
const table=session.summaryReadSession(auth.currentUser,office,month);
const readTable=(value=table,refresh=false)=>readSummaryDaily(value,office,month,refresh,createTableReadMeter(office,month));
const row=id=>memory.doc(db,'daily_reports',id);
const daily={officeId:office,planMonth:month,childId:'child-a',date:month+'-01',type:'tree_report',content:{}};
await memory.setDoc(row('row-a'),daily);
await memory.setDoc(row('row-b'),{...daily,date:month+'-02'});
const begin=queries.length;
assert.deepEqual((await readTable()).map(item=>item.id),['row-a','row-b']);
await readTable();
await readTable();
assert.equal(queries.length,begin+1,'opening the same table repeatedly queries daily reports once');
const reference=memory.doc(db,...session.summaryDailyRevisionPath(office,month));
await assert.rejects(runTransactionWithMonitoring(db,async tx=>{tx.delete(row('row-b'));throw Error('lease');}),/lease/);
assert.equal((await memory.getDoc(reference)).exists(),false);
await runTransactionWithMonitoring(db,async tx=>{tx.set(row('row-a'),{archived:true},{merge:true});});
assert.equal((await readTable()).find(item=>item.id==='row-a').data().archived,true);
assert.equal(documentReads.at(-1),'daily_reports/row-a');

const other=session.summaryReadSession({},office,month);
await readTable(other);
const beforeRemote=documentReads.length;
await runTransactionWithMonitoring(db,async tx=>{tx.delete(row('row-b'));});
assert.deepEqual((await readTable(other,true)).map(item=>item.id),['row-a']);
assert.equal(documentReads.at(-1),'daily_reports/row-b');
assert.equal(documentReads.length,beforeRemote+2,'manual refresh reads the revision and changed ID only');
await readTable(other,true);
assert.equal(documentReads.length,beforeRemote+3,'unchanged manual refresh reads only the revision document');
assert.equal(queries.length,begin+2,'only each session first load queries the whole month');
console.log('PASS: reopening a month avoids daily reads, local saves patch the touched row, and manual refresh applies deletions');
