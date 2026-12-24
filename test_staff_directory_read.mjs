import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript'),exports={};
const source=ts.transpileModule(readFileSync('src/lib/staffDirectoryRead.ts','utf8'),{compilerOptions:{module:1,target:9}}).outputText;
const directoryCalls=[];
new Function('exports','require',source)(exports,id=>({
  './firebase':{auth:{currentUser:{uid:'test'}},db:{}},
  './meteredFirestore':{collection:(_,path)=>path},
  './synchronizedQuery':{getSynchronizedDocs:async(...args)=>{directoryCalls.push(args);return {docs:[]};}},
}[id]));
await Promise.all([exports.readStaffDirectory(),exports.readStaffDirectory()]);
assert.deepEqual(directoryCalls,[['staff-directory','staff',true]]);
let owner={},calls=0,release;
const read=exports.createStaffDirectoryReader(()=>owner,()=>{calls++;return new Promise(resolve=>release=resolve);});
const first=read(),second=read(),third=read();
await Promise.resolve();assert.equal(calls,1);assert.equal(first,second);assert.equal(second,third);
const snapshot={docs:Array.from({length:16},()=>({}))};release(snapshot);
assert.equal(await first,snapshot);assert.equal(await second,snapshot);await third;
const later=read();await Promise.resolve();assert.equal(calls,2);release(snapshot);await later;
const stale=read();await Promise.resolve();owner={};release(snapshot);await assert.rejects(stale,/ログイン状態/);
let attempts=0;
const retry=exports.createStaffDirectoryReader(()=>owner,async()=>{if(++attempts===1)throw Error('offline');return snapshot;});
await assert.rejects(retry(),/offline/);assert.equal(await retry(),snapshot);
owner=null;await assert.rejects(read(),/ログイン状態/);
console.log('PASS: three concurrent 16-staff reads share one 16-document result; later reads remain fresh; auth change and failures never reuse stale data');
