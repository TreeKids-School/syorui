import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';
import {clinicalFixture,scope} from './shared-records/sharedSaveTestFixture.mjs';
const require=createRequire(import.meta.url),ts=require('typescript'),modules=new Map();
function load(file){file=path.resolve(file);if(modules.has(file))return modules.get(file);const exports={};modules.set(file,exports);new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports,id=>id.startsWith('.')?load(path.resolve(path.dirname(file),id+'.ts')):require(id));return exports;}
const {createDeferredTreeReader,collectOfficeTreeTexts,treeRequestDates}=load('src/lib/deferredTreeCommunications.ts');
let calls=[],release,fail=false;
const reader=createDeferredTreeReader(async(child,office,month,dates)=>{calls.push({child,office,month,dates});if(fail)throw Error('quota');if(release)await release;return {docs:dates.map(date=>({id:office+'_'+date,data:()=>({tree_comm_text:'text '+date,officeId:office})}))};});
assert.equal(calls.length,0,'constructing the reader and rendering a collapsed table perform zero reads');
await reader.load('c','home','2026-11',[]);assert.equal(calls.length,0);
let finish;release=new Promise(r=>finish=r);const first=reader.load('c','home','2026-11',['2026-11-02']);const second=reader.load('c','home','2026-11',['2026-11-02']);assert.equal(calls.length,1);finish();await Promise.all([first,second]);release=null;
await reader.load('c','home','2026-11',['2026-11-02']);assert.equal(calls.length,1,'second click reuses completed data');
await reader.load('c','home','2026-11',['2026-11-02','2026-11-09']);assert.deepEqual(calls.at(-1).dates,['2026-11-09']);
await reader.load('another','home','2026-11',['2026-11-02']);await reader.load('c','other','2026-11',['2026-11-02']);assert.equal(calls.length,4,'different children and offices do not share data');
fail=true;await assert.rejects(reader.load('c','home','2026-12',['2026-12-02']),/quota/);fail=false;await reader.load('c','home','2026-12',['2026-12-02']);assert.equal(calls.length,6,'a failed attempt can be retried');reader.clear();await reader.load('c','home','2026-11',['2026-11-02']);assert.equal(calls.length,7);
assert.deepEqual(treeRequestDates('2026-11',['11月9日','2026-11-02','11月9日','12月2日']),['2026-11-02','2026-11-09']);
const child={id:'c',offices:['home']},attendance=new Set(['11月2日']);
const texts=collectOfficeTreeTexts([],[{id:'home_2026-11-02',data:{officeId:'home',tree_comm_text:'right'}},{id:'other_2026-11-02',data:{officeId:'other',tree_comm_text:'wrong'}},{id:'home_2026-11-09',data:{officeId:'home',tree_comm_text:'not attending'}}],child,'home','2026-11',attendance);assert.equal(texts['11月2日'],'right');assert.equal(Object.keys(texts).length,1);
for(const name of ['MonthlySummary','SupportImplementation']){
  const source=fs.readFileSync('src/pages/'+name+'.tsx','utf8');
  const start=source.indexOf('const fetchData =')>=0?source.indexOf('const fetchData ='):source.indexOf('const fetchData=');
  const end=source.indexOf('useEffect(',start),initial=source.slice(start,end);
  assert.ok(!/getMonthlyTreeCommunications\(|readTreeSources\(|prepareDocumentInitialRows\(/.test(initial),name+' must not read communication on open');
  assert.ok(!source.includes('useFuturePlanTaskSharing('),'background reconciliation must not read canonical bodies');
  if(name==='SupportImplementation')assert.ok(!source.includes('watchSharedClinicalMonth('));
  else assert.match(initial,/getSynchronizedDocs\([^\n]+,request,true\)/);
}
const fixture=clinicalFixture({'daily_reports/row':{...scope,planMonth:'2026-12',content:{resultInfo:'架空の結果'}}},{app:'documents'});
const raw=await fixture.runtime.getDocumentRows(fixture.sdk.query(fixture.sdk.collection({},'daily_reports')));
assert.deepEqual(fixture.reads,['daily_reports']);
assert.equal(raw.docs[0].data().content.resultInfo,'架空の結果');
assert.ok(fixture.runtime.acceptCleanDocument(raw.docs[0],scope),'a server-verified raw row still has a guarded edit base');
console.log('PASS: zero eager reads, simultaneous/repeated clicks reused, overlapping ranges fetch missing dates only, scope isolation, error retry, refresh invalidation, attendance/office filtering and safe future-only writes');
