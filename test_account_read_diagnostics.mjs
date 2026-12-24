import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const ts=require('typescript');
const script=ts.transpileModule(fs.readFileSync('src/lib/readDiagnostics.ts','utf8'),{compilerOptions:{module:1,target:9}}).outputText;
const storage=new Map();
const localStorage={
  get length(){return storage.size;},
  key:index=>[...storage.keys()][index]||null,
  getItem:key=>storage.get(key)??null,
  setItem:(key,value)=>storage.set(key,value),
  removeItem:key=>storage.delete(key),
};
let instant='2026-12-19T14:00:00Z';
class Clock extends Date {
  constructor(){super(instant);}
}
const newTab=id=>{
  const exports={};
  vm.runInNewContext(script,{exports,localStorage,crypto:{randomUUID:()=>id},Date:Clock});
  return exports;
};
const snapshot=count=>Promise.resolve({docs:Array(count).fill({})});
const tab1=newTab('tab1'),tab2=newTab('tab2');
tab1.setReadDiagnosticsAccount('project','accountA');
tab2.setReadDiagnosticsAccount('project','accountA');
await tab1.measureRead('本案',snapshot(3));
await tab2.measureRead('本案',snapshot(2));
tab2.markReadReuse('本案');
assert.equal(tab1.readDiagnostics()[0].documents,3);
assert.equal(tab1.readAccountDiagnostics().metrics[0].documents,5);
assert.equal(tab1.readAccountDiagnostics().metrics[0].reused,1);
assert.equal(tab1.readAccountDiagnostics().day,'2026-12-19');

let finish;
const pending=tab1.measureRead('日報',new Promise(resolve=>{finish=resolve;}));
tab1.setReadDiagnosticsAccount('project','accountB');
finish(await snapshot(4));
await pending;
assert.equal(tab1.readAccountDiagnostics().metrics.length,0);
assert.equal(tab2.readAccountDiagnostics().metrics.find(row=>row.label==='日報').documents,4);

const reloaded=newTab('reloaded');
reloaded.setReadDiagnosticsAccount('project','accountA');
assert.equal(reloaded.readAccountDiagnostics().metrics.find(row=>row.label==='本案').documents,5);
reloaded.setReadDiagnosticsAccount('otherProject','accountA');
assert.equal(reloaded.readAccountDiagnostics().metrics.length,0);
instant='2026-12-19T15:00:00Z';
assert.equal(tab2.readAccountDiagnostics().day,'2026-12-20');
assert.equal(tab2.readAccountDiagnostics().metrics.length,0);
await assert.rejects(tab2.measureRead('日報',Promise.reject(new Error('quota'))),/quota/);
assert.equal(tab2.readAccountDiagnostics().metrics[0].failures,1);
const recorded=[];
const recorderTab=newTab('shared');
recorderTab.setReadDiagnosticsAccount('project','accountA');
await recorderTab.measureRead('起動時',snapshot(3));
recorderTab.setReadDiagnosticsRecorder((day,value)=>recorded.push({office:'a',day,value}));
assert.equal(recorded[0].value.documents,3);
let finishOffice;
const officePending=recorderTab.measureRead('日報',new Promise(resolve=>{finishOffice=resolve;}));
recorderTab.setReadDiagnosticsRecorder((day,value)=>recorded.push({office:'b',day,value}));
finishOffice(await snapshot(5));
await officePending;
await recorderTab.measureRead('履歴',snapshot(2));
assert.deepEqual(recorded.map(item=>[item.office,item.value.documents]),[['a',3],['a',5],['b',2]]);
console.log('PASS: browser tab totals, reload recovery, account/project isolation, in-flight ownership and midnight rollover in Japan');
