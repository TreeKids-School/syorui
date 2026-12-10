import test from 'node:test';
import assert from 'node:assert/strict';
import {createClinicalRuntime} from './clinicalRuntime.mjs';
import {clinicalFixture,scope,key,reportPath,canonicalPath} from './sharedSaveTestFixture.mjs';
const row='daily_reports/fictional';
const mirror=`children/${scope.childId}/tree_communications/${scope.officeId}_${scope.date}`;
const seed=(body='途中の通信',plan='')=>({
 [reportPath]:{officeId:scope.officeId,children:[{id:scope.childId}],results:{child:{D:body,futurePlan:plan}}},
 [row]:{...scope,planMonth:'2026-12',title:'元の行',content:{externalInfo:body,futurePlan:plan}},
});
const fixture=(data=seed(),app='diary')=>clinicalFixture(data,{canonical:false,app});
const peer=f=>createClinicalRuntime(f.sdk,{db:{},auth:f.auth,app:'documents',storage:f.storage});
const fields=f=>f.data.get(canonicalPath)?.fields;
const conflict=f=>f.conflicts.at(-1);
const change=(f,path,body)=>{const value=f.data.get(path);if(path===reportPath)value.results.child.D=body;else value.content.externalInfo=body;};

for(const app of ['diary','documents'])for(const route of ['shared','commit','transact'])test(`initial identical copies and normal continuation: ${app}/${route}`,async()=>{
 const f=fixture({...seed(),[mirror]:{tree_comm_text:'途中の通信',future_plan:''}},app);
 const snap=await f.runtime.getDoc(f.ref(reportPath));assert.equal(snap.data().results.child.D,'途中の通信');
 if(route==='shared')await f.runtime.saveShared(scope,{body:'途中の通信に追記'},0,undefined,[],{body:'途中の通信'});
 if(route==='commit')await f.runtime.commit([{method:'update',ref:f.ref(reportPath),data:{'results.child.D':'途中の通信に追記'}}]);
 if(route==='transact')await f.runtime.transact(async tx=>{await tx.get(f.ref(reportPath));tx.update(f.ref(reportPath),{'results.child.D':'途中の通信に追記'});});
 assert.deepEqual(fields(f),{body:'途中の通信に追記',futurePlan:''});assert.equal(f.conflicts.length,0);
});
for(const app of ['diary','documents'])test(`complementary fields project together without writes: ${app}`,async()=>{
 const data=seed('本文','');data[row].content={externalInfo:'',futurePlan:'予定'};const f=fixture(data,app);
 const snapshot=await f.runtime.getDoc(f.ref(row));assert.equal(snapshot.data().content.externalInfo,'本文');assert.equal(snapshot.data().content.futurePlan,'予定');assert.equal(f.writes.length,0);
 await f.runtime.saveShared(scope,{futurePlan:'予定に追記'},0);
 assert.deepEqual(fields(f),{body:'本文',futurePlan:'予定に追記'});
});
for(const next of ['別画面の本文',''])test(`same field legacy update requires confirmation, including clear: ${JSON.stringify(next)}`,async()=>{
 const f=fixture();await f.runtime.getDoc(f.ref(reportPath));change(f,row,next);
 await assert.rejects(f.runtime.saveShared(scope,{body:'自分の追記'},0),{code:'clinical-initial-choice'});
 assert.equal(fields(f),undefined);assert.equal(conflict(f).details.editedField,true);
 assert.ok(f.runtime.savedDrafts().some(x=>x.edits.some(e=>e.patch?.body==='自分の追記')));
 await f.runtime.resolve(conflict(f).id,'draft');assert.equal(fields(f).body,'自分の追記');
});
test('unrelated legacy field changes are preserved without confirmation',async()=>{
 const f=fixture();await f.runtime.getDoc(f.ref(reportPath));f.data.get(row).content.futurePlan='他画面の予定';
 await f.runtime.saveShared(scope,{body:'追記'},0);assert.deepEqual(fields(f),{body:'追記',futurePlan:'他画面の予定'});assert.equal(f.conflicts.length,0);
});
for(const same of [false,true])test(`two initial editors: ${same?'equal final':'different fields'}`,async()=>{
 const f=fixture(),b=peer(f);await f.runtime.getDoc(f.ref(reportPath));await b.getDoc(f.ref(row));
 await f.runtime.saveShared(scope,{body:'追記'},0);await b.saveShared(scope,same?{body:'追記'}:{futurePlan:'予定'},0);
 assert.deepEqual(fields(f),{body:'追記',futurePlan:same?'':'予定'});
});
test('initial writers cannot replace another writer’s changed field',async()=>{
 const f=fixture(),b=peer(f);await f.runtime.getDoc(f.ref(reportPath));await b.getDoc(f.ref(row));
 await f.runtime.saveShared(scope,{body:'先に保存'},0);
 await assert.rejects(b.saveShared(scope,{body:'後から保存'},0),{code:'clinical-conflict'});assert.equal(fields(f).body,'先に保存');
});
test('candidate saves selected prose, preserves other edits and related state',async()=>{
 const data=seed();data[row].content.externalInfo='書類の別本文';const f=fixture(data);
 const snap=await f.runtime.getDoc(f.ref(row)),base=f.runtime.acceptCleanDocument(snap,scope);
 await assert.rejects(f.runtime.saveShared(scope,{body:'入力中の文章',futurePlan:'追加の予定'},0,undefined,[{method:'update',ref:f.ref(row),data:{title:'更新した行'},documentBase:base}]),{code:'clinical-initial-choice'});
 assert.equal(f.data.get(row).title,'元の行');
 const c=conflict(f);assert.equal(c.details.editedField,true);
 const result=await f.runtime.resolve(c.id,'candidate',c.details.candidates.findIndex(x=>x.fields.body==='書類の別本文'));
 assert.deepEqual(fields(f),{body:'書類の別本文',futurePlan:'追加の予定'});assert.equal(f.data.get(row).title,'更新した行');
 const advanced=f.runtime.advanceDocumentBase(base,result);assert.equal(advanced.revision,1);
 await f.runtime.commit([{method:'update',ref:f.ref(row),data:{title:'連続入力'},documentBase:advanced}]);assert.equal(f.data.get(row).title,'連続入力');
});
test('draft approval can save new prose when old sources differ',async()=>{
 const data=seed();data[row].content.externalInfo='別本文';const f=fixture(data);await f.runtime.getDoc(f.ref(reportPath));
 await assert.rejects(f.runtime.saveShared(scope,{body:'両方と異なる新しい文'},0),{code:'clinical-initial-choice'});
 await f.runtime.resolve(conflict(f).id,'draft');assert.equal(fields(f).body,'両方と異なる新しい文');
});
test('candidate must be rechecked if the source changes while comparison is open',async()=>{
 const data=seed();data[row].content.externalInfo='別本文';const f=fixture(data);await f.runtime.getDoc(f.ref(reportPath));
 await assert.rejects(f.runtime.saveShared(scope,{body:'下書き'},0),{code:'clinical-initial-choice'});
 const c=conflict(f),index=c.details.candidates.findIndex(x=>x.fields.body==='別本文');change(f,row,'比較中に変わった');
 await assert.rejects(f.runtime.resolve(c.id,'candidate',index),{code:'clinical-initial-choice'});assert.equal(fields(f),undefined);assert.equal(f.writes.length,0);
});
test('an explicitly cleared candidate is selectable and stays empty',async()=>{
 const f=fixture();await f.runtime.getDoc(f.ref(reportPath));change(f,reportPath,'');change(f,row,'');
 await assert.rejects(f.runtime.saveShared(scope,{body:'古い下書き'},0),{code:'clinical-initial-choice'});
 const c=conflict(f);await f.runtime.resolve(c.id,'candidate',c.details.candidates.findIndex(x=>x.fields.body===''));assert.equal(fields(f).body,'');
});
test('initial selection followed by verify failure is atomic',async()=>{
 const data=seed();data[row].content.externalInfo='別本文';const f=fixture(data);await f.runtime.getDoc(f.ref(row));let fail=false;
 await assert.rejects(f.runtime.saveShared(scope,{body:'下書き'},0,async()=>{if(fail)throw Error('権限確認失敗');},[{method:'update',ref:f.ref(row),data:{title:'更新'}}]),{code:'clinical-initial-choice'});
 fail=true;await assert.rejects(f.runtime.resolve(conflict(f).id,'draft'),/権限確認失敗/);assert.equal(f.writes.length,0);assert.equal(f.data.get(row).title,'元の行');
});
test('new-row replay with only timestamps/revision different is a no-op and yields a usable base',async()=>{
 const f=clinicalFixture(),ref=f.ref('daily_reports/new');
 const data={...scope,planMonth:'2026-12',type:'tree_report',staffId:'',content:{supportContent:[],resultInfo:'',isVerified:false},archived:true,createdAt:'sentinel'};
 // Model an earlier successful create whose acknowledgement was not adopted.
 f.data.set(ref.path,{...structuredClone(data),createdAt:'resolved-time',updatedAt:'resolved-time',_clinicalRevision:1});
 const result=await f.runtime.commit([{method:'set',ref,data}]);
 assert.equal(f.writes.filter(x=>x===ref.path||x.startsWith(ref.path+'/versions/')).length,0);
 assert.equal(f.data.get(ref.path).createdAt,'resolved-time');
 const base=f.runtime.acceptCreatedDocument(result,ref,scope);assert.equal(base.revision,1);
 await f.runtime.commit([{method:'update',ref,data:{staffName:'追加職員'},documentBase:base}]);assert.equal(f.data.get(ref.path)._clinicalRevision,2);
});
test('new-row replay never ignores another business value or silently overwrites it',async()=>{
 const f=clinicalFixture(),ref=f.ref('daily_reports/new'),data={...scope,title:'古い値'};
 f.data.set(ref.path,{...data,title:'他者の値',_clinicalRevision:1,updatedAt:'time'});
 await assert.rejects(f.runtime.commit([{method:'set',ref,data}]),{code:'clinical-row-conflict'});assert.equal(f.data.get(ref.path).title,'他者の値');assert.equal(f.writes.length,0);
});
test('old row handle may replay an identical final row, but not a partial match',async()=>{
 const f=clinicalFixture({[row]:{...scope,title:'元',staffName:'A',_clinicalRevision:1}});
 const base=f.runtime.acceptCleanDocument(await f.runtime.getDoc(f.ref(row)),scope);
 f.data.set(row,{...scope,title:'新',staffName:'A',_clinicalRevision:2,updatedAt:'time'});
 const result=await f.runtime.commit([{method:'update',ref:f.ref(row),data:{title:'新'},documentBase:base}]);
 assert.equal(f.runtime.advanceDocumentBase(base,result).revision,2);assert.equal(f.writes.includes(row),false);
 f.data.get(row).staffName='B';
 await assert.rejects(f.runtime.commit([{method:'update',ref:f.ref(row),data:{title:'新'},documentBase:base}]),{code:'clinical-row-conflict'});
});
test('clearing just one source remains an explicit empty candidate',async()=>{
 const f=fixture();await f.runtime.getDoc(f.ref(reportPath));change(f,row,'');
 await assert.rejects(f.runtime.saveShared(scope,{body:'下書き'},0),{code:'clinical-initial-choice'});
 const c=conflict(f),index=c.details.candidates.findIndex(x=>x.fields.body==='');assert.notEqual(index,-1);
 await f.runtime.resolve(c.id,'candidate',index);assert.equal(fields(f).body,'');
});
test('separate choices for both fields survive without silently replacing either',async()=>{
 const data=seed('本文A','予定A');data[row].content={externalInfo:'本文B',futurePlan:'予定B'};const f=fixture(data);await f.runtime.getDoc(f.ref(reportPath));
 await assert.rejects(f.runtime.saveShared(scope,{body:'下書き'},0),{code:'clinical-initial-choice'});
 let c=conflict(f);await assert.rejects(f.runtime.resolve(c.id,'candidate',c.details.candidates.findIndex(x=>x.fields.body==='本文B')),{code:'clinical-initial-choice'});
 c=conflict(f);assert.equal(c.details.field,'futurePlan');await f.runtime.resolve(c.id,'candidate',c.details.candidates.findIndex(x=>x.fields.futurePlan==='予定A'));
 assert.deepEqual(fields(f),{body:'本文B',futurePlan:'予定A'});
});
test('latest choice is read-only and does not rebase an existing draft handle',async()=>{
 const f=fixture(),ref=f.ref(row);const base=f.runtime.acceptCleanDocument(await f.runtime.getDoc(ref),scope);change(f,row,'更新後');
 await assert.rejects(f.runtime.saveShared(scope,{body:'下書き'},0,undefined,[{method:'update',ref,data:{title:'編集'},documentBase:base}]),{code:'clinical-initial-choice'});
 await f.runtime.resolve(conflict(f).id,'latest');assert.equal(f.writes.length,0);
 await assert.rejects(f.runtime.saveShared(scope,{body:'下書き'},0,undefined,[{method:'update',ref,data:{title:'編集'},documentBase:base}]),{code:'clinical-initial-choice'});
 const fresh=f.runtime.acceptCleanDocument(await f.runtime.getDoc(ref),scope);
 assert.notEqual(fresh,base);
 // Both sources now agree, so a genuinely reopened editor can continue.
 change(f,reportPath,'更新後');
 const clean=f.runtime.acceptCleanDocument(await f.runtime.getDoc(ref),scope);
 await f.runtime.saveShared(scope,{body:'更新後に追記'},0,undefined,[{method:'update',ref,data:{title:'新画面'},documentBase:clean}]);assert.equal(fields(f).body,'更新後に追記');
});
test('exact new-row replay remains idempotent after acknowledgement loss',async()=>{
 const f=clinicalFixture(),ref=f.ref('daily_reports/new'),data={...scope,title:'同じ',createdAt:'sentinel'};
 f.data.set(ref.path,{...data,createdAt:'resolved',updatedAt:'resolved',_clinicalRevision:4});
 const run=f.sdk.runTransaction;let lose=true;f.sdk.runTransaction=async(...args)=>{const result=await run(...args);if(lose){lose=false;throw Error('lost ACK');}return result;};
 await assert.rejects(f.runtime.commit([{method:'set',ref,data}]),/lost ACK/);const count=f.writes.length;
 const result=await f.runtime.commit([{method:'set',ref,data}]);assert.equal(f.writes.length,count);assert.equal(f.runtime.acceptCreatedDocument(result,ref,scope).revision,4);
});
test('unchanged metadata transaction reads reuse initial source evidence',async()=>{
 const f=fixture();await f.runtime.getDoc(f.ref(reportPath));const scans=f.reads.filter(x=>x==='daily_reports').length;
 await f.runtime.transact(async tx=>{await tx.get(f.ref(reportPath));});await f.runtime.transact(async tx=>{await tx.get(f.ref(reportPath));});assert.equal(f.reads.filter(x=>x==='daily_reports').length,scans);
});
test('explicit row-conflict resolution binds its result to the original editor',async()=>{
 const f=clinicalFixture({[row]:{...scope,title:'元',_clinicalRevision:1}}),ref=f.ref(row);
 const base=f.runtime.acceptCleanDocument(await f.runtime.getDoc(ref),scope);
 f.data.set(row,{...scope,title:'他者',_clinicalRevision:2});
 await assert.rejects(f.runtime.commit([{method:'update',ref,data:{title:'入力'},documentBase:base}]),{code:'clinical-row-conflict'});
 const result=await f.runtime.resolve(conflict(f).id,'draft');const next=f.runtime.advanceDocumentBase(base,result);assert.equal(next.revision,3);
 await f.runtime.commit([{method:'update',ref,data:{title:'入力に追記'},documentBase:next}]);assert.equal(f.data.get(row)._clinicalRevision,4);
});
test('explicit creation conflict resolution returns a created-document base',async()=>{
 const f=clinicalFixture(),ref=f.ref('daily_reports/new');f.data.set(ref.path,{...scope,title:'他者',_clinicalRevision:1});
 await assert.rejects(f.runtime.commit([{method:'set',ref,data:{...scope,title:'入力'}}]),{code:'clinical-row-conflict'});
 const result=await f.runtime.resolve(conflict(f).id,'draft');const next=f.runtime.acceptCreatedDocument(result,ref,scope);assert.equal(next.revision,2);
 await f.runtime.commit([{method:'update',ref,data:{title:'次の入力'},documentBase:next}]);assert.equal(f.data.get(ref.path).title,'次の入力');
});
