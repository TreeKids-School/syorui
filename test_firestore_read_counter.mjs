import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
function load(name){const exports={};new Function('exports',ts.transpileModule(fs.readFileSync('src/lib/'+name+'.ts','utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports);return exports;}
const {createFirestoreReadMeter,createMeteredFirestore}=load('firestoreReadMeter');
let clock=0;const meter=createFirestoreReadMeter({now:()=>++clock,limit:40});meter.setActor('account-a');
const reference={type:'document',parent:{id:'children'},path:'children/private-child-id'},query={type:'query'};
const document=(exists=true,metadata={})=>({exists:()=>exists,metadata,data:()=>({privateText:'do not log'})});
const docs=n=>({docs:Array.from({length:n},()=>document()),metadata:{}});
let calls=0,writes=0,publish,reject,stopped=false,delayed,fail;
const sdk={
  getDoc:async()=>{calls++;if(fail)throw fail;return document();},getDocFromServer:async()=>{calls++;return document(false);},
  getDocs:async()=>{calls++;return docs(10);},getDocsFromServer:async()=>{calls++;return new Promise(resolve=>delayed=resolve);},
  setDoc:async()=>{writes++;},
  onSnapshot(_reference,...args){calls++;const observer=args.find(value=>typeof value==='function'||value?.next);publish=typeof observer==='function'?observer:observer.next.bind(observer);reject=typeof observer==='function'?args[args.indexOf(observer)+1]:observer.error;return()=>{stopped=true;};},
  async runTransaction(_db,callback,options){assert.equal(options.maxAttempts,3);const tx={marker:'bound',get(){assert.equal(this.marker,'bound');calls++;return Promise.resolve(document());},set(){assert.equal(this.marker,'bound');writes++;return this;},update(){writes++;return this;},delete(){writes++;return this;}};await callback(tx);return callback(tx);},
};
const measured=createMeteredFirestore(sdk,meter);
assert.equal(createMeteredFirestore(measured,meter),measured,'wrapping the same boundary twice is a no-op');
await measured.getDoc(reference);await measured.getDocs(query);
assert.equal(meter.getSnapshot().received,11);assert.equal(calls,2);assert.equal(writes,0);
await measured.getDocFromServer(reference);assert.equal(meter.getSnapshot().received,11,'missing document is zero received documents, not a billing promise');
let notifications=0;
const stop=measured.onSnapshot(query,{includeMetadataChanges:true},{next(){notifications++;},error(){}});
publish({...docs(10),docChanges:()=>Array.from({length:10},()=>({type:'added',doc:document()}))});assert.equal(meter.getSnapshot().received,21);
publish({...docs(10),docChanges:()=>[{type:'modified',doc:document()},{type:'removed',doc:document()}]});assert.equal(meter.getSnapshot().received,22,'one changed row is +1 rather than +10');
publish({...docs(10),docChanges:()=>[]});assert.equal(meter.getSnapshot().received,22,'metadata-only acknowledgement is not another full snapshot');
publish({...docs(10),metadata:{hasPendingWrites:true},docChanges:()=>[{type:'modified',doc:document()}]});assert.equal(meter.getSnapshot().received,22);
publish({...docs(10),metadata:{fromCache:true},docChanges:()=>[{type:'modified',doc:document()}]});assert.equal(meter.getSnapshot().cached,1);assert.equal(meter.getSnapshot().received,22);
reject({code:'permission-denied'});assert.equal(meter.getSnapshot().errors,1);
const receivedBeforeStop=notifications;stop();publish({...docs(10),docChanges:()=>[{type:'added'}]});assert.equal(stopped,true);assert.equal(notifications,receivedBeforeStop);
fail=Object.assign(Error('private-child-id'),{code:'unavailable'});await assert.rejects(measured.getDoc(reference),error=>error===fail);assert.equal(meter.getSnapshot().errors,2);fail=null;
const beforeTransaction=meter.getSnapshot().received;
const value=await measured.runTransaction({},async tx=>{const result=await tx.get(reference);assert.equal(result.exists(),true);assert.equal(tx.set(reference,{}).update(reference,{}).delete(reference),tx);return 64;},{maxAttempts:3});
assert.equal(value,64);assert.equal(meter.getSnapshot().received,beforeTransaction+2,'retry performs and counts two native transaction reads');assert.equal(writes,6);
const delayedRead=measured.getDocsFromServer(query);meter.setActor('account-b');meter.setActor('account-a');delayed(docs(10));await delayedRead;assert.equal(meter.getSnapshot().received,0,'late A response cannot enter the new A epoch after A→B→A');
let late=0;const stopOld=measured.onSnapshot(query,()=>late++);meter.setActor('account-b');publish({...docs(10),docChanges:()=>[{type:'added'}]});assert.equal(late,0);stopOld();
for(let n=0;n<60;n++)await measured.getDoc(reference);assert.equal(meter.getSnapshot().entries.length,40);
meter.record({label:'private-child-id',code:'private-error-id',failed:true,documents:Infinity});
assert.doesNotMatch(JSON.stringify(meter.getSnapshot()),/private-child-id|private-error-id|privateText/);
const quiet=createMeteredFirestore(sdk,{...meter,record(){throw Error('counter failure');}});assert.equal((await quiet.getDoc(reference)).exists(),true,'meter failure never rejects a successful business read');
console.log('PASS: 1/10 documents, missing/empty semantics, query changes, cache/pending/errors, retry/this/chaining, unsubscribe and account epochs, bounded private logs');

const {createReadCounterPreference,READ_COUNTER_KEY}=load('readCounterPreference');
const storage=new Map();let deny=false;
const adapter={getItem:key=>storage.get(key)??null,setItem(key,value){if(deny)throw Error('quota');storage.set(key,value);}};
const preferences=createReadCounterPreference(adapter),businessReads=calls,businessWrites=writes;
assert.equal(preferences.getSnapshot().enabled,false);assert.equal(preferences.setEnabled(true),true);assert.equal(storage.get(READ_COUNTER_KEY),'1');
assert.equal(createReadCounterPreference(adapter).getSnapshot().enabled,true,'restart restores this browser preference');
deny=true;assert.equal(preferences.setEnabled(false),false);assert.equal(preferences.getSnapshot().enabled,true);assert.match(preferences.getSnapshot().error,/保存できません/);
deny=false;preferences.setEnabled(false);assert.equal(preferences.getSnapshot().enabled,false);
assert.equal(calls,businessReads);assert.equal(writes,businessWrites,'counter setting performs zero SDK operations');
console.log('PASS: display defaults off, browser preference persists, storage failure stays failure, toggling adds zero SDK reads/writes');

const {readCounterPosition}=load('readCounterPosition');
const blocked=[{left:900,right:1200,top:0,bottom:70}],position=readCounterPosition(blocked,{width:1200,height:800});
assert.ok(position.top>=70,'the indicator moves away from save/close buttons');
const mobile=readCounterPosition([],{width:320,height:600});assert.ok(mobile.left>=12&&mobile.left+mobile.width<=320);
assert.equal(readCounterPosition([{left:0,top:0,right:320,bottom:600}],{width:320,height:600}).hidden,true,'when no safe slot exists, preserve access to work controls rather than covering them');
const boundary=fs.readFileSync('src/lib/clinicalFirestore.ts','utf8');assert.match(boundary,/import \* as sdk from '\.\/meteredFirestore'/);
assert.match(fs.readFileSync('src/lib/monitoringPlanTransaction.ts','utf8'),/from '\.\/meteredFirestore'/);
const old=load('readDiagnostics'),counted=createMeteredFirestore({...sdk,getDocs:async()=>docs(10)},meter),start=meter.getSnapshot().received;
await old.measureRead('従来の内訳',counted.getDocs(query));assert.equal(meter.getSnapshot().received,start+10,'the old diagnostic wrapper never adds the same returned documents again to the new meter');
console.log('PASS: avoids save/close buttons, mobile bounds, native boundary connected, legacy measureRead does not double count');
