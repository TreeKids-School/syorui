import assert from 'node:assert/strict';
import {createClinicalRuntime,recordKey} from './shared-records/clinicalRuntime.mjs';
const data=new Map(),history=[];let tick=0,failWrite=false,loseResponse=false;
const copy=value=>value===undefined?value:structuredClone(value);
const ref=path=>({path,id:path.split('/').at(-1),parent:{id:path.split('/').at(-2)},type:'document'});
const snapshot=r=>({ref:r,id:r.id,exists:()=>data.has(r.path),data:()=>copy(data.get(r.path))});
const setPath=(target,path,value)=>{const keys=path.split('.');let node=target;for(const key of keys.slice(0,-1))node=node[key]||={};node[keys.at(-1)]=copy(value);};
const sdk={
  doc:(base,...parts)=>ref((base.path?[base.path]:[]).concat(parts).join('/')),
  collection:(_db,path)=>({path}),where:(field,op,value)=>({field,op,value}),query:(collection,...where)=>({path:collection.path,where}),
  getDocFromServer:async r=>snapshot(r),serverTimestamp:()=>({stamp:++tick}),
  getDocsFromServer:async query=>({docs:[...data].filter(([path,value])=>path.split('/').slice(0,-1).join('/')===query.path&&query.where.every(where=>value[where.field]===where.value)).map(([path])=>snapshot(ref(path)))}),
  runTransaction:async(_db,fn)=>{
    const writes=[];let writing=false;
    const tx={get:async r=>{assert.equal(writing,false,'all transaction reads must precede writes');return snapshot(r);},set:(r,value,options)=>{writing=true;writes.push({method:'set',r,value:copy(value),options});},update:(r,value)=>{writing=true;writes.push({method:'update',r,value:copy(value)});},delete:r=>{writing=true;writes.push({method:'delete',r});}};
    const result=await fn(tx);if(failWrite)throw new Error('network');
    for(const write of writes){if(write.method==='delete'){data.delete(write.r.path);continue;}const target=write.method==='set'&&!write.options?.merge?{}:copy(data.get(write.r.path)||{});for(const [key,value]of Object.entries(write.value))setPath(target,key,value);data.set(write.r.path,target);history.push(write);}
    if(loseResponse){loseResponse=false;throw new Error('response lost after commit');}return result;
  },
};
const auth={currentUser:{uid:'user'}},storageData=new Map(),storage={getItem:key=>storageData.get(key)??null,setItem:(key,value)=>storageData.set(key,value),removeItem:key=>storageData.delete(key)};
const conflicts=[];
const app=()=>createClinicalRuntime(sdk,{db:{},auth,app:'documents',storage,onConflict:error=>conflicts.push(error)});
const scope={officeId:'office',childId:'child',date:'2026-12-03'},key=recordKey(scope),canon='communicationRecords/'+key;
const rowPath='daily_reports/row1';
data.set(rowPath,{...scope,planMonth:'2026-12',archived:false,content:{resultInfo:'元の結果',externalInfo:'元の通信',futurePlan:'元の予定'}});
data.set('reports/office_2026-12-03',{officeId:'office',children:[{id:'child'}],results:{child:{D:'別の通信',futurePlan:'別の予定'}}});
const a=app();await a.getDoc(ref(rowPath));
await assert.rejects(a.commit([{method:'update',ref:ref(rowPath),data:{'content.futurePlan':'入力中の予定'}}]),error=>error.code==='clinical-initial-choice');
assert.equal(data.has(canon),false);assert.equal(data.get(rowPath).content.futurePlan,'元の予定');
const initial=conflicts.at(-1);const selected=initial.details.candidates.findIndex(candidate=>candidate.path===rowPath);
await assert.rejects(a.resolve(initial.id,'draft',selected),error=>error.code==='clinical-initial-choice'&&error.details.field==='futurePlan');
assert.equal(data.has(canon),false,'two pre-existing disagreements must not partially commit after selecting one field');
assert.equal(data.get(rowPath).content.futurePlan,'元の予定');
await a.resolve(conflicts.at(-1).id,'draft');
assert.equal(data.get(canon).fields.futurePlan,'入力中の予定');assert.equal(data.get(canon).fields.body,'元の通信');
assert.equal(data.get(rowPath).content.futurePlan,'元の予定','legacy body is never mirrored back');
assert.equal((await a.getDoc(ref(rowPath))).data().content.futurePlan,'入力中の予定');
const b=app();await b.getDoc(ref(rowPath));
await a.saveShared(scope,{body:'新版'},a.baseRevision(scope));
const beforeDisjoint=conflicts.length;
await b.saveShared(scope,{futurePlan:'古い版からの保存'},b.baseRevision(scope));
assert.equal(conflicts.length,beforeDisjoint,'different fields merge without a prompt');
assert.equal(data.get(canon).fields.body,'新版');assert.equal(data.get(canon).fields.futurePlan,'古い版からの保存');
assert.ok(storageData.size>0,'original conflict candidates remain retained');
console.log('PASS: existing disagreements do not auto-migrate; explicit choice; shared reads; disjoint fields merge; original candidates are retained');

const c=app();await c.getDoc(ref(rowPath));
const beforeShared=copy(data.get(canon));const writes=history.length;
await c.commit([{method:'update',ref:ref(rowPath),data:{'content.resultInfo':'結果だけ変更'}}]);
assert.deepEqual(data.get(canon),beforeShared);assert.equal(data.get(rowPath).content.resultInfo,'結果だけ変更');
assert.equal(data.get(rowPath).content.externalInfo,'元の通信');
await c.commit([{method:'update',ref:ref(rowPath),data:{'content.isVerified':true}}]);
assert.equal(data.get(rowPath).content.isVerified,true);
assert.ok(!history.slice(writes).some(write=>write.r.path.startsWith('reports/')||write.r.path.includes('tree_communications')));
const stale=app();await stale.getDoc(ref(rowPath));
await c.commit([{method:'update',ref:ref(rowPath),data:{'content.resultInfo':'さらに変更'}}]);
await assert.rejects(stale.commit([{method:'update',ref:ref(rowPath),data:{'content.resultInfo':'旧画面の結果'}}]),error=>error.code==='clinical-row-conflict');
assert.equal(data.get(rowPath).content.resultInfo,'さらに変更');
console.log('PASS: result-only/verification writes never send a body; day-row CAS prevents stale rows; subsequent local saves work');

data.set('offices/office/document_task_index/child_2026-12',{staffId:'old_staff',childName:'児童',pendingDates:['2026-12-03'],adoptedDates:['2026-12-03']});
data.set('offices/office/monthly_staff_assignments/2026-12',{assignments:{child:'new_staff'}});
const d=app();await d.getDoc(ref(rowPath));
failWrite=true;await assert.rejects(d.saveShared(scope,{futurePlan:'完了予定'},d.baseRevision(scope)),/network/);
const taskId='document_future_plan_office_child_2026-12-03';
assert.equal(data.has('staff/new_staff/tasks/'+taskId),false);
failWrite=false;const futureWriteStart=history.length;await d.saveShared(scope,{futurePlan:'完了予定'},d.baseRevision(scope));
assert.ok(!JSON.stringify(history.slice(futureWriteStart)).includes('新版'),'future-only payload, audit and receipt must not resend the body');
assert.equal(data.get('staff/new_staff/tasks/'+taskId).status,'completed');
assert.equal(data.get('staff/old_staff/tasks/'+taskId).status,'cancelled');
let checked=0;await d.transact(async tx=>{checked++;await tx.get(ref('leases/lease'));tx.update(ref(rowPath),{'content.resultInfo':'ロック確認付き'});});assert.equal(checked,1);
console.log('PASS: failed future save never completes tasks; successful commit closes new assignee/cancels old one; transaction verifier preserved');

// A committed request with a lost response must be retried by the same receipt.
const e=app();await e.getDoc(ref(rowPath));const versionCount=()=>[...data.keys()].filter(key=>key.startsWith(canon+'/versions/')).length;
const countBefore=versionCount();loseResponse=true;
await assert.rejects(e.saveShared(scope,{futurePlan:'応答を失った保存'},e.baseRevision(scope)),/response lost/);
await e.saveShared(scope,{futurePlan:'応答を失った保存'},e.baseRevision(scope));
assert.equal(versionCount(),countBefore+1);
assert.equal(data.get(canon).fields.futurePlan,'応答を失った保存');
await e.saveShared(scope,{body:'',futurePlan:''},e.baseRevision(scope));
assert.equal((await e.getDoc(ref(rowPath))).data().content.externalInfo,'');
assert.equal((await e.getDoc(ref('reports/office_2026-12-03'))).data().results.child.futurePlan,'');
data.set('children/child/app_categories/書類管理/tree_communications/2026-12-03',{tree_comm_text:'古い本文',future_plan:'古い予定'});
e.setOffice('office');
const oldTree=(await e.getDoc(ref('children/child/app_categories/書類管理/tree_communications/2026-12-03'))).data();
assert.equal(oldTree.tree_comm_text,'');assert.equal(oldTree.future_plan,'');
console.log('PASS: uncertain receipt retry creates one revision; intentionally blank canonical text never falls back to legacy copies');

// Two independent rows on the same date survive. Moving one cancels only the
// moved date when the final adopted row has moved, and never carries old text.
data.set('daily_reports/row2',{...copy(data.get(rowPath)),content:{resultInfo:'二行目',externalInfo:'旧本文二行目',futurePlan:'旧予定二行目'}});
data.set('reports/office_2026-12-04',{officeId:'office',children:[{id:'child'}]});
const f=app();await f.getDoc(ref(rowPath));await f.getDoc(ref('daily_reports/row2'));
await f.commit([{method:'update',ref:ref(rowPath),data:{date:'2026-12-04'}}]);
assert.equal((await f.getDoc(ref(rowPath))).data().content.externalInfo,'');
assert.equal((await f.getDoc(ref(rowPath))).data().content.futurePlan,'');
assert.equal(data.get('daily_reports/row2').content.resultInfo,'二行目');
assert.equal(data.get('offices/office/document_task_index/child_2026-12').recordDates.row2,'2026-12-03');
assert.equal(data.get('staff/new_staff/tasks/'+taskId).status,'pending');
await f.commit([{method:'update',ref:ref('daily_reports/row2'),data:{archived:true}}]);
assert.equal(data.get('staff/new_staff/tasks/'+taskId).status,'cancelled');
assert.equal(data.get(canon).scope.date,'2026-12-03');
console.log('PASS: date move retains source text and distinct rows, does not carry body/plan, and cancels only the old adopted date');

const g=app();await g.getDoc(ref('reports/office_2026-12-03'));
const canonicalBefore=copy(data.get(canon));
const timeWriteStart=history.length;
await g.commit([{method:'update',ref:ref('reports/office_2026-12-03'),data:{'dailyTable.child.transportTime':'15:00'}}]);
assert.ok(!JSON.stringify(history.slice(timeWriteStart)).includes('別の通信'),'time-only receipt must not contain captured report bodies');
assert.equal(data.get('reports/office_2026-12-03').dailyTable.child.transportTime,'15:00');
assert.deepEqual(data.get(canon),canonicalBefore);
let permit=true;const guarded=app();await guarded.getDoc(ref(rowPath));
await guarded.transact(async tx=>{if(!permit)throw new Error('lease lost');tx.update(ref(rowPath),{'content.resultInfo':'権限付き編集'});});
const concurrent=app();await concurrent.getDoc(ref(rowPath));
await concurrent.commit([{method:'update',ref:ref(rowPath),data:{'content.resultInfo':'別の編集'}}]);
await assert.rejects(guarded.transact(async tx=>{if(!permit)throw new Error('lease lost');tx.update(ref(rowPath),{'content.resultInfo':'下書き'});}),error=>error.code==='clinical-row-conflict');
const guardedConflict=conflicts.at(-1);permit=false;await assert.rejects(guarded.resolve(guardedConflict.id,'draft'),/lease lost/);
assert.equal(data.get(rowPath).content.resultInfo,'別の編集');
console.log('PASS: time-only saves never change body; a conflict retry must still pass the current document lease verification');

const monthApp=app(),monthBefore=new Map();
for(let day=1;day<=12;day++){const path='daily_reports/month_'+day,value={officeId:'other_office',childId:'other_child',date:'2026-12-'+String(day).padStart(2,'0'),planMonth:'2026-12',archived:false,content:{resultInfo:'結果'+day}};data.set(path,value);await monthApp.getDoc(ref(path));monthBefore.set(path,copy(value));}
await monthApp.commit([{method:'update',ref:ref('daily_reports/month_7'),data:{'content.resultInfo':'7日だけ変更'}}]);
for(const [path,value]of monthBefore)if(path!=='daily_reports/month_7')assert.deepEqual(data.get(path),value);
let deliver;
const slow=()=>new Promise(resolve=>deliver=resolve),slowSdk={...sdk,getDocFromServer:slow};
const late=createClinicalRuntime(slowSdk,{db:{},auth,app:'documents',storage,initialEvidenceScope:()=>false});late.setOffice('office');
const lateRequest=late.getDoc(ref(rowPath));late.setOffice('other_office');deliver(snapshot(ref(rowPath)));
await assert.rejects(lateRequest,error=>error.code==='clinical-scope');
const lateAuth=createClinicalRuntime(slowSdk,{db:{},auth,app:'documents',storage,initialEvidenceScope:()=>false});const authRequest=lateAuth.getDoc(ref(rowPath));auth.currentUser={uid:'other_user'};deliver(snapshot(ref(rowPath)));
await assert.rejects(authRequest,error=>error.code==='clinical-auth');auth.currentUser={uid:'user'};
assert.throws(()=>recordKey({...scope,date:'2026-13-01'}),error=>error.code==='clinical-scope');
console.log('PASS: a twelve-day view changes only the edited seventh row; delayed office/account responses are rejected; invalid dates cannot save');
