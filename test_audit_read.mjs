import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url),ts=require('typescript');
const history=fs.readFileSync('src/lib/auditRead.ts','utf8');
function load(source,imports={}){
  const exports={};
  new Function('exports','require',ts.transpileModule(source,{compilerOptions:{module:1,target:9}}).outputText)(exports,id=>imports[id]||require(id));
  return exports;
}
const diag=load(fs.readFileSync('src/lib/readDiagnostics.ts','utf8'));
const requests=[],stored=new Map(),cached=new Map();
globalThis.localStorage={getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value)};
const auth={currentUser:{uid:'u'}};
const snapshot=(docs,extra={})=>({docs,size:docs.length,metadata:{hasPendingWrites:false},...extra});
const firestore={
  collection:(_db,...parts)=>parts.join('/'),documentId:()=> '__name__',
  where:(...args)=>({kind:'where',args}),orderBy:(...args)=>({kind:'order',args}),
  startAfter:value=>({kind:'after',value}),limit:value=>({kind:'limit',value}),
  query:(path,...constraints)=>({path,constraints}),
  getDocsFromCache:async request=>cached.get(JSON.stringify(request))||snapshot([]),
};
let resolve;
const synchronized={getSynchronizedDocs:(_key,request)=>{
  requests.push(request);
  return new Promise(done=>{resolve=value=>{cached.set(JSON.stringify(request),value);done(value);};});
}};
const reader=()=>load(history,{'./clinicalFirestore':firestore,'./firebase':{db:{app:{options:{projectId:'project'}}},auth},
  './readDiagnostics':diag,'./synchronizedQuery':synchronized});
const audit=reader(),scope='type:professional|child:c';
assert.equal(await audit.cachedAuditPage('home',scope,null),null);
const first=audit.readAuditPage('home',scope,null);
assert.equal(first,audit.readAuditPage('home',scope,null));
assert.equal(requests.length,1);
assert.equal(requests[0].path,'offices/home/document_change_history');
assert.equal(requests[0].constraints.find(item=>item.kind==='limit').value,50);
assert.deepEqual(requests[0].constraints.find(item=>item.kind==='where').args,['scopes','array-contains',scope]);
assert.deepEqual(requests[0].constraints.find(item=>item.kind==='order').args,['__name__','asc']);
const docs=Array.from({length:50},(_,index)=>({id:'id-'+index}));
resolve(snapshot(docs));
await first;
assert.deepEqual((await reader().cachedAuditPage('home',scope,null)).docs,docs,'reopen after JS reload via persisted receipt');
assert.equal(requests.length,1);
assert.equal(await audit.cachedAuditPage('other-office',scope,null),null);
auth.currentUser={uid:'other'};
assert.equal(await audit.cachedAuditPage('home',scope,null),null,'account-scoped cache');
auth.currentUser={uid:'u'};
cached.set(JSON.stringify(requests[0]),snapshot(docs.slice(0,10)));
assert.equal(await audit.cachedAuditPage('home',scope,null),null,'partial SDK cache is not a completed page');
const more=audit.readAuditPage('home',scope,docs.at(-1).id);
assert.equal(requests[1].constraints.find(item=>item.kind==='after').value,docs.at(-1).id);
resolve(snapshot([]));
await more;
const refresh=audit.readAuditPage('home',scope,null);
resolve(snapshot([{id:'new'},...docs.slice(0,49)],{incrementalReadUsage:{serverReads:1,cacheDocuments:49}}));
await refresh;
const metrics=diag.readDiagnostics()[0];
assert.equal(metrics.requests,3);
assert.equal(metrics.documents,52);
assert.ok(metrics.reused>=3);
const source=fs.readFileSync('src/components/DocumentChangeLog.tsx','utf8');
for(const label of ['児童の候補を検索','表示中の並べ替え','読み取り診断','履歴を読み込む','履歴を更新'])assert.ok(source.includes(label));
assert.ok(source.includes("void load(null,ticket,'cache')"));
assert.ok(!source.includes('onSnapshot'));
console.log('PASS: verified history pages persist locally, no server read on reopen, scoped pagination, partial cache rejection and explicit incremental refresh');
