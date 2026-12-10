import test from 'node:test';
import assert from 'node:assert/strict';
import {createClinicalRuntime} from './clinicalRuntime.mjs';
import {clinicalFixture,scope,reportPath,canonicalPath} from './sharedSaveTestFixture.mjs';
function setup(allow=()=>false){
 const rows={};
 for(let day=1;day<=30;day++){
  const date=`2026-12-${String(day).padStart(2,'0')}`;
  rows[`reports/office_${date}`]={officeId:'office',results:Object.fromEntries(Array.from({length:40},(_,i)=>[`child${i}`,{D:`架空本文${i}`,futurePlan:''}]))};
 }
 rows[reportPath].results.child={D:'編集元',futurePlan:''};
 const row='daily_reports/row';rows[row]={...scope,planMonth:'2026-12',content:{externalInfo:'編集元',futurePlan:''}};
 const f=clinicalFixture(rows,{canonical:false});
 const runtime=createClinicalRuntime(f.sdk,{db:{},auth:f.auth,app:'documents',storage:f.storage,initialEvidenceScope:allow});
 return {...f,runtime,row};
}
test('40 children × 30 reports in a read-only list cause zero initial-detail reads',async()=>{
 const f=setup();await f.runtime.getDocs(f.sdk.collection({},'reports'));
 assert.deepEqual(f.reads,['reports','communicationRecords']);assert.equal(f.writes.length,0);
 await f.runtime.getDocs(f.sdk.collection({},'daily_reports'));
 assert.deepEqual(f.reads,['reports','communicationRecords','daily_reports']);assert.equal(f.writes.length,0);
});
test('only explicitly prepared child/day is explored; month discovery is reused',async()=>{
 const f=setup();await f.runtime.getDocs(f.sdk.collection({},'reports'));let start=f.reads.length;
 await f.runtime.prepareInitialScope(scope);
 const extra=f.reads.slice(start);
 assert.equal(extra.filter(p=>p==='daily_reports').length,1);assert.equal(extra.length,6);
 assert.ok(extra.every(p=>p==='daily_reports'||p===f.row||p.includes(scope.date)));
 start=f.reads.length;await f.runtime.prepareInitialScope({...scope,date:'2026-12-02'});
 assert.equal(f.reads.slice(start).filter(p=>p==='daily_reports').length,0);assert.equal(f.reads.length-start,4);assert.equal(f.writes.length,0);
});
test('callback limits list discovery to exactly its active scope',async()=>{
 const f=setup(s=>s.childId===scope.childId&&s.date===scope.date);
 await f.runtime.getDocs(f.sdk.collection({},'reports'));
 assert.equal(f.reads.filter(p=>p==='daily_reports').length,1);
 assert.equal(f.reads.filter(p=>p.includes('tree_communications')).length,2);
 assert.equal(f.writes.length,0);
});
test('explicit preparation retains field baseline and stops changes made after preparing',async()=>{
 const f=setup();await f.runtime.prepareInitialScope(scope);await f.runtime.getDoc(f.ref(reportPath));
 f.data.get(f.row).content.externalInfo='他者が変更';
 await assert.rejects(f.runtime.saveShared(scope,{body:'入力の追記'},0,undefined,[],{body:'編集元'}),{code:'clinical-initial-choice'});
 assert.equal(f.data.has(canonicalPath),false);assert.equal(f.writes.length,0);
});
test('known canonical records need no legacy reads when preparing',async()=>{
 const f=clinicalFixture();const runtime=createClinicalRuntime(f.sdk,{db:{},auth:f.auth,app:'diary',initialEvidenceScope:()=>false});
 await runtime.prepareInitialScope(scope);assert.deepEqual(f.reads,['communicationRecords']);
 await runtime.prepareInitialScope(scope);assert.equal(f.reads.length,1);assert.equal(f.writes.length,0);
});
