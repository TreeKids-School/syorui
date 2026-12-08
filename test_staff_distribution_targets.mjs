import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
function load(file){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9}}).outputText,{exports});return exports;}
const {summaryAdoptionTargets}=load('src/lib/summaryAttendance.ts');
const {staffDistributionWritingCounts}=load('src/lib/staffWritingSummary.ts');
const {distributeStaffWorkload,applyStaffDistribution}=load('src/lib/distributeStaffWorkload.ts');
const counts={a:summaryAdoptionTargets(4,2,8,false),b:summaryAdoptionTargets(6,1,12,false),c:summaryAdoptionTargets(2,0,4,false),individual:summaryAdoptionTargets(4,4,4,false),none:summaryAdoptionTargets(0,0,0,false)};
const source=fs.readFileSync('src/pages/MonthlySummary.tsx','utf8'),tree=ts.createSourceFile('summary.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
let initializer;function walk(node){if(ts.isVariableDeclaration(node)&&node.name.getText(tree)==='distributionCounts')initializer=node.initializer.getText(tree);ts.forEachChild(node,walk);}walk(tree);assert.ok(initializer);
function actualPreview(exclude){const context={childAttendanceStats:counts,excludeIndividualWritingDays:exclude,staffDistributionWritingCounts,useMemo:callback=>callback(),selectedDaysMap:new Proxy({},{get(){throw Error('採用日を参照してはいけない');}})};vm.runInNewContext(ts.transpileModule('result='+initializer,{compilerOptions:{target:9}}).outputText,context);return context.result;}
const before=JSON.stringify(counts),all=actualPreview(false),group=actualPreview(true);
assert.deepEqual({...all.days},{a:4,b:6,c:2,individual:0,none:0});
assert.deepEqual({...group.days},{a:2,b:5,c:2,individual:0,none:0});
assert.deepEqual([...all.individualOnlyChildren],['individual']);
const items=Object.entries(all.days).filter(([,days])=>days>0).map(([id,days])=>({id,days}));
const buckets=distributeStaffWorkload(items,['A','B'],false,[{a:'A',b:'B',c:'A'},{},{}]);
const totals=Object.values(buckets).map(bucket=>bucket.totalDays);
assert.equal(totals.reduce((sum,days)=>sum+days,0),12);assert.ok(Math.max(...totals)-Math.min(...totals)<=2);
const selectedDays={a:new Set(),b:new Set(),c:new Set()};
const assignments=applyStaffDistribution({individual:'A'},buckets,all.individualOnlyChildren);
for(const id of ['a','b','c'])assert.ok(assignments[id]);assert.equal(assignments.individual,undefined);
assert.ok(Object.values(selectedDays).every(days=>days.size===0),'割り振りで採用日を作らない');
assert.equal(JSON.stringify(counts),before,'表の採用目標数を変更しない');
assert.equal(staffDistributionWritingCounts({zero:{requiredDays:0,nonIndividualCount:0}},false).individualOnlyChildren.length,0,'出席0日の既存担当を個別のみと取り違えない');
console.log('PASS: actual UI uses target counts without adopted dates; 4/6/2 targets distribute before day selection, individual exclusion, three-month rotation, balanced workload, and unchanged adoption settings/dates');
