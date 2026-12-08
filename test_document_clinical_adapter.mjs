import assert from 'node:assert/strict';import fs from 'node:fs';import{createRequire}from'node:module';const require=createRequire(import.meta.url),ts=require('typescript');
function load(file){const exports={};new Function('exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports);return exports;}
const {clinicalRefreshMatches}=load('src/lib/clinicalRefreshScope.ts');
assert.equal(clinicalRefreshMatches({officeId:'a',childId:'c',date:'2026-12-03'},'a','2026-12','c'),true);
for(const scope of [undefined,{officeId:'b',childId:'c',date:'2026-12-03'},{officeId:'a',childId:'d',date:'2026-12-03'},{officeId:'a',childId:'c',date:'2026-11-03'},{officeId:'a',childId:'c',date:'12月3日'}])assert.equal(clinicalRefreshMatches(scope,'a','2026-12','c'),false);
const {documentClinicalBatch}=load('src/lib/documentClinicalBatch.ts');const revisions=new Map([['scope',2]]),handle={},bases=new Map([['daily_reports/one',handle]]);let sent,verified=0,tracked=0;
const access={verify:async()=>{verified++;},track:promise=>{tracked++;return promise;}},runtime={commit:async(operations,verify,versions)=>{await verify();sent={operations,versions};}};
const batch=documentClinicalBatch(runtime,access,revisions,bases);batch.update({path:'daily_reports/one'},{'content.resultInfo':'changed'});revisions.set('scope',4);bases.clear();await batch.commit();
assert.equal(sent.versions.get('scope'),2);assert.equal(sent.operations[0].documentBase,handle);assert.equal(verified,1);assert.equal(tracked,1);assert.throws(()=>batch.commit(),/実行済み/);assert.throws(()=>batch.delete({}),/実行済み/);
console.log('PASS: refresh ignores another office/child/month; clinical batch freezes editor revisions and row handles and preserves lease tracking');
