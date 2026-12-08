import assert from 'node:assert/strict';
import {serverTimestamp} from 'firebase/firestore';
import * as memory from './test_helpers/clinicalMemorySdk.mjs';
import {createClinicalRuntime} from './shared-records/clinicalRuntime.mjs';
function validate(value,inArray=false,path='data'){
  if(value?._methodName==='serverTimestamp'&&inArray)throw new Error('serverTimestamp() is not supported inside arrays: '+path);
  if(Array.isArray(value))value.forEach((item,index)=>validate(item,true,path+'['+index+']'));
  else if(value&&typeof value==='object')for(const [key,item]of Object.entries(value))validate(item,inArray,path+'.'+key);
}
const sdk={...memory,serverTimestamp,runTransaction:(db,callback)=>memory.runTransaction(db,tx=>callback({...tx,
  set:(ref,value,options)=>{validate(value,false,ref.path);tx.set(ref,value,options);},
  update:(ref,value,...args)=>{validate(value,false,ref.path);tx.update(ref,value,...args);},
}))};
const runtime=createClinicalRuntime(sdk,{db:memory.firestore,auth:memory.auth,app:'documents'});
const scope={officeId:'demo-office',childId:'demo-child',date:'2026-12-01'};
await runtime.getDoc(memory.doc(memory.firestore,'reports','demo-office_2026-12-01'));
const before=memory.inspectLocalDatabase();
try{
  await runtime.saveShared(scope,{futurePlan:'SDK契約のテスト'},runtime.baseRevision(scope));
  console.log('PASS: shared save contains no serverTimestamp sentinel inside Firestore arrays');
}catch(error){
  assert.deepEqual(memory.inspectLocalDatabase(),before,'rejected save must leave canonical data, related state and tasks unchanged');
  console.error('FAILED FIRESTORE CONTRACT: '+error.message);
  process.exitCode=1;
}
