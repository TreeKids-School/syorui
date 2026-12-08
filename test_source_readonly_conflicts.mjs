import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
function load(file,imports={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports,id=>imports[id]||(id.endsWith('clinicalFirestore')?imports['firebase/firestore']:undefined)||require(id));return exports;}
const offices=load('src/lib/officeUtils.ts'),office=load('src/lib/excelExportOfficeScope.ts',{'./officeUtils':offices}),dates=load('src/lib/supportOfficeAttendance.ts',{'./excelExportOfficeScope':office});
const {futurePlanConflicts,futurePlanComparisonRows}=load('src/lib/futurePlanConflicts.ts',{'./supportOfficeAttendance':dates});
const context={officeId:'office',childId:'child',childName:'検証用',month:'2026-11'};
const rows=[{date:'11月9日',content:{futurePlan:'書類の予定'}},{date:'11月10日',content:{futurePlan:''}},{date:'11月11日',content:{futurePlan:'書類だけ'}},{date:'11月12日',content:{futurePlan:'同じ予定\r\n次の行'}},{date:'11月13日',content:{futurePlan:'  '}},{date:'12月9日',content:{futurePlan:'他の月'}}];
const sources={'11月9日':'日誌の予定','11月10日':'日誌だけ','11月11日':'','11月12日':'同じ予定\n次の行','11月13日':'日誌だけ'};
const before=JSON.stringify({rows,sources}),conflicts=futurePlanConflicts(rows,sources,context);
assert.equal(conflicts.length,1);assert.equal(conflicts[0].date,'11月9日');assert.equal(conflicts[0].documentPlan,'書類の予定');assert.equal(conflicts[0].journalPlan,'日誌の予定');assert.equal(JSON.stringify({rows,sources}),before);
assert.equal(futurePlanConflicts([...rows,rows[0]],sources,context).length,1);
assert.equal(futurePlanConflicts([{date:'11月9日',content:{futurePlan:'日誌の予定'}}],sources,context).length,0);
// 日誌から表示補完しただけの予定は、空欄の書類データとして判定する。
const seeded={id:'seed',localKey:'seed',date:'11月9日',content:{futurePlan:'表示用に補完した予定'}};
assert.equal(futurePlanConflicts(futurePlanComparisonRows([seeded],[seeded],new Map([['seed','']])),sources,context).length,0);
const authored={...seeded,content:{futurePlan:'書類で追記した予定'}};
assert.equal(futurePlanConflicts(futurePlanComparisonRows([authored],[seeded],new Map([['seed','']])),sources,context).length,1);
// 保存処理を実際に抽出して実行し、通信も予定も共有元へ書かないことを確認。
const text=fs.readFileSync('src/pages/SupportImplementation.tsx','utf8'),tree=ts.createSourceFile('source.tsx',text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
let arrow;function visit(node){if(ts.isVariableDeclaration(node)&&node.name.getText(tree)==='persistDraft')arrow=node.initializer.arguments[0];ts.forEachChild(node,visit);}visit(tree);assert.ok(arrow);
const operations=[],scope='office_child_2026-11';
const row={...rows[0],id:'report',localKey:'report',childId:'child',planMonth:'2026-11',staffId:'staff',type:'tree_report',archived:false,content:{externalInfo:'参照本文',resultInfo:'変更した結果',futurePlan:'書類の予定',supportContent:[]}};
const previous={...row,content:{...row.content,resultInfo:'前の結果'}};
const sig=(_meta,rows)=>JSON.stringify(rows);
const daily=load('src/lib/supportDailyRecords.ts',{'./supportOfficeAttendance':dates,'./excelExportOfficeScope':office});
const contextVm={planMeta:{childId:'child',month:'2026-11'},childId:'child',selectedOfficeId:'office',currentMonth:'2026-11',loadedScope:{current:scope},activeScope:{current:scope},lastSavedDraft:{current:''},rows:[row],supportDraftSignature:sig,saveGeneration:{current:0},setSaveStatus:()=>{},db:{},PLAN_COL:'supportPlans',DAILY_COL:'daily_reports',writeBatch:()=>({set:(ref,payload)=>operations.push({ref,payload}),update:(ref,payload)=>operations.push({ref,payload}),commit:async()=>{}}),doc:(_db,...parts)=>parts.join('/'),collection:(_db,...parts)=>parts.join('/'),serverTimestamp:()=> 'server-time',auditBaseline:{current:{scope,snapshot:{meta:{},rows:[previous]}}},originalDocumentFutures:{current:new Map()},originalExternal:{current:new Map([['report','参照本文']])},isEmptyNewSupportRecord:()=>false,officeAttendanceDateKeys:new Set(['11月9日']),supportDateKey:dates.supportDateKey,loginStaffName:'検証用',supportDailyUpdate:daily.supportDailyUpdate,supportRowDeletions:()=>[],pendingRowDeletions:{current:new Map()},assignedSaveIds:{current:new Map()},describeSupportChanges:()=>[],invalidateMonthlyTreeCommunications:()=>{},setRows:()=>{},mergeSavedSupportIds:()=>{},latestDraft:{current:{scope,signature:''}},setTimeout:()=>{},console};
const script=ts.transpileModule('var save='+arrow.getText(tree)+';save();',{compilerOptions:{target:9,module:1}}).outputText;
contextVm.documentClinicalBatch=()=>contextVm.writeBatch();contextVm.documentAccess={};
contextVm.clinicalDocumentBases={current:new Map()};contextVm.sharedEditingRevisions={current:new Map()};contextVm.clinicalRuntime={baseRevision:()=>0};
await vm.runInNewContext(script,contextVm);
assert.ok(operations.some(op=>op.ref==='daily_reports/report'));
assert.ok(operations.every(op=>op.ref.startsWith('supportPlans/')||op.ref.startsWith('daily_reports/')));
assert.equal(operations.find(op=>op.ref==='daily_reports/report').payload['content.resultInfo'],'変更した結果');
operations.length=0;
contextVm.rows=[{...row,content:{...row.content,futurePlan:'書類で更新した予定'}}];
await vm.runInNewContext(script,contextVm);
assert.equal(operations.find(op=>op.ref==='daily_reports/report').payload['content.futurePlan'],'書類で更新した予定');
assert.ok(operations.every(op=>op.ref.startsWith('supportPlans/')||op.ref.startsWith('daily_reports/')));
assert.equal(contextVm.originalDocumentFutures.current.get('report'),'書類で更新した予定');
// 古い履歴に通信や予定があっても、復元・やり直しは共有元へ触らない。
operations.length=0;
const history=load('src/lib/importHistory.ts',{'firebase/firestore':{doc:(_db,...parts)=>parts.join('/'),serverTimestamp:()=> 'server-time'},'./firebase':{db:{}}});
const batch=()=>({set:(ref,payload)=>operations.push({ref,payload}),update:(ref,payload)=>operations.push({ref,payload}),commit:async()=>{}});
const action={officeId:'office',before:{supportPlans:[],dailyReports:[],createdDailyReportIds:[],treeComms:[{childId:'child',prefDocId:'office_2026-11-09',hadExisting:true,futurePlan:'古い予定'}]},after:{supportPlans:[],dailyReports:[],treeComms:[{childId:'child',prefDocId:'office_2026-11-09',payload:{tree_comm_text:'古い通信',future_plan:'古い予定'}}]}};
await history.performUndo(action,batch);await history.performRedo(action,batch);assert.equal(operations.length,0);
console.log('PASS: actual save and history replay never write shared sources; only two nonblank different future plans notify, with month isolation, deduplication and no automatic replacement');
