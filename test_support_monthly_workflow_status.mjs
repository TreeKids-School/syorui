import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
function load(file,imports={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports,id=>imports[id]||require(id));return exports;}
const office=load('src/lib/officeUtils.ts'),scope=load('src/lib/excelExportOfficeScope.ts',{'./officeUtils':office}),dates=load('src/lib/supportOfficeAttendance.ts',{'./excelExportOfficeScope':scope});
const {supportMonthlyWorkflowStatus:status}=load('src/lib/supportMonthlyWorkflowStatus.ts',{'./supportOfficeAttendance':dates});
const attendance=new Set(['11月2日','11月3日']);
const row={childId:'child',planMonth:'2026-11',date:'11月2日',archived:false,content:{resultInfo:'',futurePlan:'',isVerified:false,supportContent:[]}};
const skipped={...row,date:'11月3日',archived:true};let rows=[structuredClone(row),skipped];
const check=()=>status(rows,'child','2026-11',attendance,false,false);
assert.deepEqual(check(),[false,false,false,false,false,false]);
rows[0].content.resultInfo='結果';assert.deepEqual(check(),[true,false,false,false,false,false]);
rows[0].content.isVerified=true;assert.deepEqual(check(),[true,true,false,false,false,false]);
rows[0].content.supportContent=['①認知・行動'];assert.deepEqual(check(),[true,true,true,false,false,false]);
rows[0].content.futurePlan='予定';assert.deepEqual(check(),[true,true,true,true,false,false]);
assert.deepEqual(status(rows,'child','2026-11',attendance,true,true),[true,true,true,true,true,true]);
rows.push({...row,childId:'other'},{...row,planMonth:'2026-12'},{...row,date:'11月4日'});assert.deepEqual(check(),[true,true,true,true,false,false],'他児童・他月・対象事業所の出席日以外は含めない');
rows[0].content.resultInfo='   ';assert.equal(check()[0],false);assert.equal(check()[1],false,'空白だけの結果を確認済みとはしない');
rows[0].content.supportContent=[''];rows[0].content.futurePlan='\n';assert.equal(check()[2],false);assert.equal(check()[3],false);
assert.deepEqual(status([],'child','2026-11',attendance,false,false),[false,false,false,false,false,false]);
rows=[{...row,archived:true}];assert.deepEqual(check(),[false,false,false,false,false,false],'採用日なしでは自動完了にしない');
// 実際の印刷設定ボタンの処理を抽出し、開くだけではなく印刷実行後に記録する。
const source=fs.readFileSync('src/components/SupportImplementationPrintSettings.tsx','utf8'),tree=ts.createSourceFile('print.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let action;
function visit(node){if(ts.isJsxAttribute(node)&&node.name.getText(tree)==='onClick'&&node.initializer?.expression?.getText(tree).includes('await printSupportDocument'))action=node.initializer.expression.getText(tree);ts.forEachChild(node,visit);}visit(tree);assert.ok(action);
let recorded=0,printed=0,fail=false;
const context={forceDocument:undefined,isProfessional:false,isBatch:false,documentData:{},rows:[{key:'selected'},{key:'excluded'}],selected:new Set(['selected']),settings:{},setPrinting:()=>{},setError:()=>{},onPrinted:async()=>{recorded++;},printSupportDocument:async(_doc,rows)=>{assert.equal(rows.length,1);if(fail)throw Error('blocked');printed++;}};
vm.runInNewContext(ts.transpileModule('run='+action,{compilerOptions:{target:9}}).outputText,context);assert.equal(recorded,0);await context.run();assert.equal(printed,1);assert.equal(recorded,1);fail=true;await context.run();assert.equal(recorded,1,'印刷画面を開けなかった場合は実行済みにしない');
// 保存先は既存の月次完了文書だけで、児童ごとの新しい監視は増やさない。
const page=fs.readFileSync('src/pages/SupportImplementation.tsx','utf8'),pageTree=ts.createSourceFile('page.tsx',page,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);let mark;
function find(node){if(ts.isVariableDeclaration(node)&&node.name.getText(pageTree)==='markMonthPrinted')mark=node.initializer.getText(pageTree);ts.forEachChild(node,find);}find(pageTree);assert.ok(mark);
let savedState={scope:'home_child_2026-11',completed:true,printed:false},operations=[];
const environment={completionScope:savedState.scope,childId:'child',completionReady:true,activeScope:{current:savedState.scope},monthCompletion:savedState,selectedOfficeId:'home',currentMonth:'2026-11',db:{},implementationCompletionPath:(office,month)=>['offices',office,'monthly_implementation_completion',month],doc:(_db,...path)=>path.join('/'),writeBatch:()=>({set:(...args)=>operations.push(args),commit:async()=>{}}),appendDocumentAudit:()=>{},setMonthCompletion:update=>{savedState=update(savedState);}};
vm.runInNewContext(ts.transpileModule('mark='+mark,{compilerOptions:{target:9}}).outputText,environment);await environment.mark();assert.ok(savedState.printed);assert.ok(savedState.completed);assert.equal(operations[0][0],'offices/home/monthly_implementation_completion/2026-11');assert.equal(operations[0][1].printed.child,true);assert.equal(operations[0][2].merge,true);
environment.monthCompletion=savedState;await environment.mark();assert.equal(operations.length,1,'印刷済みの再クリックでは履歴を重ねない');
console.log('PASS: six workflow conditions, adopted-only/empty-day safety, live reversal, successful print-button callback, persisted print flag in existing scoped completion document, completion retained and repeated-write suppression');
