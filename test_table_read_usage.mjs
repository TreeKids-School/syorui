import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
function load(path,imports={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports,id=>imports[id]||(id.endsWith('meteredFirestore')?imports['firebase/firestore']:undefined)||(id.endsWith('clinicalFirestore')?imports['firebase/firestore']:undefined)||require(id));return exports;}
const {createTableReadMeter,tableReadTotals}=load('src/lib/tableReadUsage.ts');
let clock=1000;const first=createTableReadMeter('office-a','2026-11',()=>clock),other=createTableReadMeter('office-b','2026-11',()=>clock);
const docs={docs:[{}, {}, {}],metadata:{fromCache:false}};assert.equal(await first.measure('日報',Promise.resolve(docs)),docs);
await Promise.all([first.measure('日報',Promise.resolve({docs:[],metadata:{fromCache:false}})),first.measure('設定',Promise.resolve({exists:()=>false,metadata:{fromCache:false}})),other.measure('他の操作',Promise.resolve({docs:Array(20).fill({})}))]);
await first.measure('日報',Promise.resolve({docs:[{},{}],metadata:{fromCache:true}}));first.reuse('通信',4);await assert.rejects(first.measure('通信',Promise.reject(Error('quota'))),/quota/);clock=2000;
const report=first.finish(),total=tableReadTotals(report);assert.deepEqual(total,{serverReads:5,cacheDocuments:6,reuses:2,requests:5,failures:1});assert.equal(tableReadTotals(other.finish()).serverReads,20);assert.equal(report.startedAt,1000);assert.equal(report.finishedAt,2000);
first.reuse('通信');assert.equal(report.groups.find(row=>row.label==='通信').reuses,1,'completed report is an immutable snapshot');
// Read the real communications loader with a fake server; accounting must not cause another query.
let queries=0;const firestore={collection:()=>({}),documentId:()=> '__name__',where:()=>({}),query:()=>({}),getDocsFromServer:async()=>{queries++;return {docs:[{id:'day',data:()=>({})}]};}};
const reader=load('src/lib/monthlyTreeCommunications.ts',{'firebase/firestore':firestore,'./firebase':{db:{},auth:{currentUser:{uid:'u'}}},'./readDiagnostics':{measureRead:(_label,promise)=>promise,markReadReuse:()=>{}}});
const meter=createTableReadMeter('home','2026-11');await reader.getMonthlyTreeCommunications('child','home','2026-11',['2026-11-01'],meter);assert.equal(queries,1);assert.equal(tableReadTotals(meter.finish()).serverReads,1);
const cached=createTableReadMeter('home','2026-11');await reader.getMonthlyTreeCommunications('child','home','2026-11',['2026-11-01'],cached);assert.equal(queries,1);assert.equal(tableReadTotals(cached.finish()).serverReads,0);assert.equal(tableReadTotals(cached.finish()).reuses,1);
console.log('PASS: per-load isolated counts, empty-query minimum, cache exclusion, failed partial reads, immutable reports and tree cache accounting without extra Firestore requests');

const incremental=createTableReadMeter('home','2026-11');
await incremental.measure('日報',Promise.resolve({docs:Array(300).fill({}),metadata:{fromCache:false},incrementalReadUsage:{serverReads:2,cacheDocuments:298,resumed:true}}));
assert.equal(tableReadTotals(incremental.finish()).serverReads,2);
assert.equal(tableReadTotals(incremental.finish()).cacheDocuments,298);
const diagnostics=load('src/lib/readDiagnostics.ts');
await diagnostics.measureRead('差分',Promise.resolve({docs:Array(300).fill({}),incrementalReadUsage:{serverReads:2,cacheDocuments:298,resumed:true}}));
assert.equal(diagnostics.readDiagnostics()[0].documents,2);
console.log('PASS: resumed query accounting counts 2 changed documents and 298 reused documents rather than all 300');
