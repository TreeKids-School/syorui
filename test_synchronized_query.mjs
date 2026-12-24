import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
let now=1000000,nextTimer=0;
const storage=new Map(),listeners=[],authListeners=[],timers=new Map();
const auth={currentUser:{uid:'a'}},db={app:{options:{projectId:'project'}}};
const firestore={queryEqual:(a,b)=>a.id===b.id,onSnapshot:(query,options,next,error)=>{const entry={query,options,next,error,stopped:false};listeners.push(entry);return()=>{entry.stopped=true;};}};
const authApi={onAuthStateChanged:(_auth,callback)=>{const entry={callback,stopped:false};authListeners.push(entry);return()=>{entry.stopped=true;};}};
function load(){const exports={};new Function('exports','require','localStorage','indexedDB','Date','setTimeout','clearTimeout',ts.transpileModule(fs.readFileSync('src/lib/synchronizedQuery.ts','utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports,id=>({'./clinicalFirestore':{...firestore,decorateClinicalSnapshot:async snapshot=>snapshot},'firebase/auth':authApi,'./firebase':{auth,db}}[id]),{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)},{},class extends Date{static now(){return now;}},callback=>{timers.set(++nextTimer,callback);return nextTimer;},id=>timers.delete(id));return exports;}
const reader=load(),query={id:'home:2026-11'},docs=Array.from({length:300},(_,id)=>({id:String(id),metadata:{hasPendingWrites:false}}));
function emit(entry,fromCache,result=docs,changes=[],pending=false){const snapshot={docs:result,size:result.length,metadata:{fromCache,hasPendingWrites:pending},docChanges:()=>changes};entry.next(snapshot);return snapshot;}
function change(id,type='modified'){return {type,doc:{id,metadata:{hasPendingWrites:false}}};}
const first=reader.getSynchronizedDocs('daily:home:2026-11',query);
assert.equal(first,reader.getSynchronizedDocs('daily:home:2026-11',query));assert.equal(listeners.length,1);
let resolved=false;void first.then(()=>{resolved=true;});emit(listeners.at(-1),true);await Promise.resolve();assert.equal(resolved,false,'cache alone must never be treated as current server data');
emit(listeners.at(-1),false,docs,docs.map(doc=>({type:'added',doc})));
const initial=await first;assert.equal(initial.incrementalReadUsage.serverReads,300);assert.equal(initial.incrementalReadUsage.resumed,false);assert.ok(listeners.at(-1).stopped);assert.equal(timers.size,0);
// モジュールを再作成しても、SDKキャッシュと同期日時を再利用できる。
const reloaded=load(),second=reloaded.getSynchronizedDocs('daily:home:2026-11',query);
emit(listeners.at(-1),true);const latest=docs.filter(doc=>doc.id!=='2').concat({id:'300',metadata:{hasPendingWrites:false}});
emit(listeners.at(-1),false,latest,[change('0'),change('2','removed'),change('300','added')]);
const incremental=await second;assert.equal(incremental.docs.length,300);assert.ok(!incremental.docs.some(doc=>doc.id==='2'));assert.equal(incremental.incrementalReadUsage.serverReads,3);assert.equal(incremental.incrementalReadUsage.cacheDocuments,297);
const unchanged=reloaded.getSynchronizedDocs('daily:home:2026-11',query);emit(listeners.at(-1),true,latest);emit(listeners.at(-1),false,latest);assert.equal((await unchanged).incrementalReadUsage.serverReads,1);
const oldTime=now;now+=31*60_000;
const expired=reader.getSynchronizedDocs('daily:home:2026-11',query);emit(listeners.at(-1),true);emit(listeners.at(-1),false);assert.equal((await expired).incrementalReadUsage.serverReads,300,'long disconnections are conservatively counted as a full read');now=oldTime;
const wrongScope=reader.getSynchronizedDocs('other-scope',query);await assert.rejects(reader.getSynchronizedDocs('other-scope',{id:'another-office'}),/範囲/);emit(listeners.at(-1),false);await wrongScope;
const failed=reader.getSynchronizedDocs('failed',query);emit(listeners.at(-1),true);listeners.at(-1).error(Error('quota'));await assert.rejects(failed,/quota/);assert.ok(listeners.at(-1).stopped);
const retry=reader.getSynchronizedDocs('failed',query);emit(listeners.at(-1),false,[]);assert.equal((await retry).incrementalReadUsage.serverReads,1);
const switching=reader.getSynchronizedDocs('switch',query);emit(listeners.at(-1),true);auth.currentUser={uid:'b'};for(const entry of authListeners.filter(entry=>!entry.stopped))entry.callback(auth.currentUser);await assert.rejects(switching,/アカウント/);assert.ok(listeners.at(-1).stopped);
const newUser=reader.getSynchronizedDocs('daily:home:2026-11',query);emit(listeners.at(-1),true);emit(listeners.at(-1),false);assert.equal((await newUser).incrementalReadUsage.resumed,false,'users do not inherit another user’s verified sync timestamp');
const timeout=reader.getSynchronizedDocs('timeout',query);emit(listeners.at(-1),true);for(const callback of [...timers.values()])callback();await assert.rejects(timeout,/最新データ/);assert.ok(listeners.at(-1).stopped);assert.equal(timers.size,0);
assert.ok(authListeners.every(entry=>entry.stopped),'read-only listeners are detached after confirmation/error, without background monitoring');
assert.ok([...storage.values()].every(value=>/^\d+$/.test(value)),'the app stores only sync times, not a custom copy of clinical text');
for(const file of ['SupportImplementation','ProfessionalPerspective','ForceSheet']){
  const source=fs.readFileSync(`src/pages/${file}.tsx`,'utf8');
  const serverRead=file==='ForceSheet'?'getDocFromServer as firestoregetDoc':'getDocsFromServer as firestoregetDocs';
  assert.ok(source.includes(serverRead),file+' must verify its loaded records with the server');
  assert.ok(!source.includes('getDoc as firestoregetDoc'),'persistent offline cache must not become an editable baseline');
}
console.log('PASS: persisted resume metadata, first load vs changed-only reads, additions/deletions, cache-only refusal, duplicate request sharing, scope/user isolation, long-disconnect accounting, errors/retry, timeout and listener cleanup');
