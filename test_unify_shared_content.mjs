import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
function load(file,imports={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports,id=>imports[id]||require(id));return exports;}
const offices=load('src/lib/officeUtils.ts'),scope=load('src/lib/excelExportOfficeScope.ts',{'./officeUtils':offices});
const dates=load('src/lib/supportOfficeAttendance.ts',{'./excelExportOfficeScope':scope});
const futures=load('src/lib/supportFuturePlans.ts',{'./excelExportOfficeScope':scope,'./supportOfficeAttendance':dates});
const trees=load('src/lib/deferredTreeCommunications.ts',{'./excelExportOfficeScope':scope,'./supportOfficeAttendance':dates});
let memory,writes,verified;
const firestore={doc:(_db,...parts)=>({path:parts.join('/')}),serverTimestamp:()=> 'server-time',runTransaction:async(_db,body)=>{
  const pending=[];
  await body({get:async ref=>({ref,id:ref.path.split('/').at(-1),exists:()=>memory.has(ref.path),data:()=>structuredClone(memory.get(ref.path))}),update:(ref,patch)=>pending.push({ref,patch}),set:(ref,patch)=>pending.push({ref,patch,set:true})});
  const next=structuredClone(memory);
  for(const op of pending){const data=op.set?{}:next.get(op.ref.path);assert.ok(data);for(const [key,value] of Object.entries(op.patch)){const parts=key.split('.');let target=data;for(const part of parts.slice(0,-1))target=target[part]??={};target[parts.at(-1)]=value;}next.set(op.ref.path,data);}
  memory=next;writes=pending;
}};
const {unifyFuturePlan}=load('src/lib/unifyFuturePlan.ts',{'firebase/firestore':firestore,'./firebase':{db:{}},'./excelExportOfficeScope':scope,'./supportFuturePlans':futures,'./deferredTreeCommunications':trees,'./supportOfficeAttendance':dates});
const {treeCommunicationConflicts,futurePlanConflicts}=load('src/lib/futurePlanConflicts.ts',{'./supportOfficeAttendance':dates});
const child={id:'child',offices:['home']},context={officeId:'home',childId:'child',childName:'検証用',month:'2026-11'};
const treeBase='children/child/app_categories/書類管理/tree_communications/';
const report={officeId:'home',updatedAt:'2026-11-09',results:{child:{D:'日誌の本文',futurePlan:'日誌の予定',future_plan:'日誌の予定'},other:{D:'他児童の本文',futurePlan:'他児童の予定'}}};
const tree={officeId:'home',childId:'child',date:'2026-11-09',tree_comm_text:'日誌の本文',future_plan:'日誌の予定',futurePlan:'日誌の予定',updatedAt:'2026-11-09'};
const own={officeId:'home',childId:'child',planMonth:'2026-11',date:'2026-11-09',externalInfo:'書類の本文',archived:false,content:{externalInfo:'書類の本文',futurePlan:'書類の予定',resultInfo:'結果を保持'}};
function reset(){verified=0;writes=[];memory=new Map([['reports/home_2026-11-09',structuredClone(report)],['reports/2026-11-09',structuredClone(report)],[treeBase+'home_2026-11-09',structuredClone(tree)],[treeBase+'2026-11-09',structuredClone(tree)],['daily_reports/own',structuredClone(own)],['reports/home_2026-11-18',structuredClone(report)],[treeBase+'other_2026-11-09',{...tree,officeId:'other'}]]);}
const verify=async()=>{verified++;},audit=tx=>tx.set({path:'audit/choice'},{label:'統一'});
for(const isTree of [false,true])for(const source of ['document','journal']){
  reset();const before=structuredClone(memory),field=isTree?{field:'treeCommunication'}:{};
  const conflict={...context,id:'conflict',date:'11月9日',documentPlan:isTree?'書類の本文':'書類の予定',journalPlan:isTree?'日誌の本文':'日誌の予定',...field};
  const chosen=source==='document'?conflict.documentPlan:conflict.journalPlan;
  await unifyFuturePlan(conflict,source,child,[{id:'own',expected:conflict.documentPlan}],verify,audit);
  assert.equal(verified,1);assert.ok(memory.has('audit/choice'));
  assert.equal(memory.get('daily_reports/own').content[isTree?'externalInfo':'futurePlan'],chosen);
  assert.equal(memory.get('daily_reports/own').content.resultInfo,own.content.resultInfo);
  for(const id of ['2026-11-09','home_2026-11-09']){
    assert.equal(memory.get('reports/'+id).results.child[isTree?'D':'futurePlan'],chosen);
    assert.equal(memory.get(treeBase+id)[isTree?'tree_comm_text':'future_plan'],chosen);
    assert.deepEqual(memory.get('reports/'+id).results.other,report.results.other);
    assert.equal(memory.get('reports/'+id).updatedAt,report.updatedAt);
    assert.equal(memory.get('reports/'+id).results.child[isTree?'futurePlan':'D'],report.results.child[isTree?'futurePlan':'D']);
    assert.equal(memory.get(treeBase+id)[isTree?'future_plan':'tree_comm_text'],tree[isTree?'future_plan':'tree_comm_text']);
  }
  for(const path of ['reports/home_2026-11-18',treeBase+'other_2026-11-09'])assert.deepEqual(memory.get(path),before.get(path));
  const rows=[{date:'11月9日',content:memory.get('daily_reports/own').content}];
  assert.equal((isTree?treeCommunicationConflicts:futurePlanConflicts)(rows,{'11月9日':chosen},context).length,0);
}
const conflict={...context,id:'conflict',date:'11月9日',documentPlan:'書類の予定',journalPlan:'日誌の予定'};
for(const scenario of ['source-changed','document-changed','lease-lost','different-date','different-office']){
  reset();if(scenario==='source-changed')for(const [path,value]of memory)if(path.startsWith(treeBase)&&value.officeId==='home')value.future_plan='日誌で直前に編集';
  if(scenario==='document-changed')memory.get('daily_reports/own').content.futurePlan='直前に編集';
  if(scenario==='different-date')memory.get('daily_reports/own').date='2026-11-18';
  if(scenario==='different-office')memory.get('daily_reports/own').officeId='other';
  const before=structuredClone(memory);
  await assert.rejects(()=>unifyFuturePlan(conflict,'document',child,[{id:'own',expected:'書類の予定'}],scenario==='lease-lost'?async()=>{throw Error('lease lost');}:verify,audit));
  assert.deepEqual(memory,before);assert.equal(writes.length,0);
}
reset();memory.delete(treeBase+'home_2026-11-09');
await unifyFuturePlan(conflict,'document',child,[{id:'own',expected:'書類の予定'}],verify,audit);
assert.equal(memory.get(treeBase+'home_2026-11-09').future_plan,'書類の予定');
assert.equal(memory.get(treeBase+'home_2026-11-09').tree_comm_text,undefined,'予定統一で本文を複製しない');
const oldResolution={date:'11月9日',content:{futurePlan:'書類の予定',futurePlanResolution:{source:'document',documentPlan:'書類の予定',journalPlan:'日誌の予定'}}};
assert.equal(futurePlanConflicts([oldResolution],{'11月9日':'日誌の予定'},context).length,1);
assert.equal(treeCommunicationConflicts([{date:'11月9日',content:{externalInfo:'書類の本文'}}],{},context).length,0,'未取得本文は比較しない');
console.log('PASS: 本文・予定の両方向統一、他項目・他児童・他日・他事業所の保持、編集権・直前変更の拒否と原子的保存、旧選択の再判定、未取得本文の除外');
