import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
function load(file){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9}}).outputText,{exports});return exports;}
const attendance=load('src/lib/summaryAttendance.ts'),spacing=load('src/lib/spacedAdoptionDays.ts'),weeks=load('src/lib/autoSelectWeek.ts');
const source=fs.readFileSync('src/pages/MonthlySummary.tsx','utf8'),tree=ts.createSourceFile('summary.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX),nodes=[];
function walk(node){if(ts.isVariableDeclaration(node))nodes.push(node);ts.forEachChild(node,walk);}walk(tree);
const get=name=>{const node=nodes.find(node=>node.name.getText(tree)===name);assert.ok(node,name);return node.initializer.arguments[0].getText(tree);};
function run(mode,days,individualWeekdays,gap){
 const child={id:'synthetic',fullName:'検証用'},monthNum=11,year=2026,month=11,office='home';
 const individualCount=days.filter(day=>individualWeekdays.includes(new Date(year,month-1,day).getDay())).length;
 const context={childrenData:[child],summarySettings:{individualDaysOfWeek:individualWeekdays,addIndividualDays:mode},isChildHoukagoDay:()=>true,requiredSummaryDays:attendance.requiredSummaryDays,summaryAdoptionTargets:attendance.summaryAdoptionTargets,getChildAttendanceDetails:()=>({totalCount:days.length,individualCount}),
  isAutoSelectOpen:true,isAutoSelectGapValid:true,isRelaxedGapValid:true,autoSelectExcludedWeeks:[],minimumAutoSelectGap:gap,selectedDaysMap:{synthetic:new Set()},shortagePolicy:'partial',relaxedGap:'1',daysArray:Array.from({length:30},(_,index)=>index+1),monthNum,year,month,selectedOfficeId:office,
  mergedData:{attendance:{synthetic:Object.fromEntries(days.map(day=>['11月'+day+'日',{officeId:office}]))},dailyReports:{},treeCommFutures:{},treeCommTexts:{}},...spacing,...weeks};
 const code=ts.transpileModule('var getChildRequiredDays='+get('getChildRequiredDays')+';var childAttendanceStats=('+get('childAttendanceStats')+')();var getCombinations='+get('getCombinations')+';('+get('autoSelectionPreview')+')();',{compilerOptions:{target:9}}).outputText;
 return {selection:vm.runInNewContext(code,context),stat:context.childAttendanceStats.synthetic};
}
// 個別3日が基準2日を超える場合、「する」は3日、「しない」は2日。
for(const gap of [undefined,1]){
 const off=run(false,[2,3,4,5,6],[1,2,3],gap),on=run(true,[2,3,4,5,6],[1,2,3],gap);
 assert.equal(off.stat.requiredDays,2);assert.equal(off.selection.daysMap.synthetic.size,2);
 assert.equal(on.stat.requiredDays,3);assert.equal(on.selection.daysMap.synthetic.size,3);
}
// 基準4日・個別5日なら「する」は5日、「しない」は4日。
const off=run(false,[1,2,3,4,5,6,7,8],[0,1,2,3]),on=run(true,[1,2,3,4,5,6,7,8],[0,1,2,3]);
assert.equal(off.stat.individualCount,5);assert.equal(off.stat.requiredDays,4);assert.equal(off.selection.daysMap.synthetic.size,4);
assert.equal(on.stat.requiredDays,5);assert.equal(on.selection.daysMap.synthetic.size,5);
for(const mode of [true,false]){const normal=run(mode,[1,2,3,4,5,6,7,9],[1]);assert.equal(normal.stat.individualCount,2);assert.equal(normal.stat.requiredDays,4);assert.equal(normal.selection.daysMap.synthetic.size,4);}
console.log('PASS: actual table target calculation and auto-selection agree for excess-only/base-fixed settings, including individual counts exceeding the base target and spacing mode');
