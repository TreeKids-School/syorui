// @ts-nocheck
export * from './meteredFirestore';
import * as sdk from './meteredFirestore';
import {db,auth} from './firebase';
import {createClinicalRuntime} from '../../shared-records/clinicalRuntime.mjs';
import {verifySharedDocumentSave} from './documentSaveAccess';
import {documentLeasePath} from './documentLeaseModel';
import {runTransactionWithMonitoring} from './monitoringPlanTransaction';

const event=(name,detail)=>window.dispatchEvent(new CustomEvent(name,{detail}));
export const clinicalRuntime=createClinicalRuntime({...sdk,runTransaction:runTransactionWithMonitoring},{db,auth,app:'documents',
  // The document transaction wrapper owns the monthly presence index (never update twice).
  maintainPlanPresence:false,
  initialEvidenceScope:()=>false,
  verifyDocument:(tx,scope)=>verifySharedDocumentSave(tx,scope,(officeId,childId)=>sdk.doc(db,...documentLeasePath(officeId,childId,'implementation'))),
  storage:typeof localStorage==='undefined'?undefined:localStorage,
  onConflict:value=>event('clinical-conflict',value),onSaved:value=>event('clinical-saved',value)});
export const getDoc:typeof sdk.getDoc=ref=>clinicalRuntime.getDoc(ref);
export const getDocFromServer=getDoc;
export const getDocs:typeof sdk.getDocs=query=>clinicalRuntime.getDocs(query);
export const getDocsFromServer=getDocs;
export const decorateClinicalSnapshot=snapshot=>clinicalRuntime.decorate(snapshot);
export function watchSharedClinicalMonth(officeId,childId,month,changed,failed){
  return sdk.onSnapshot(sdk.query(sdk.collection(db,'communicationRecords'),sdk.where('officeId','==',officeId),sdk.where('childId','==',childId),sdk.where('month','==',month)),snapshot=>{clinicalRuntime.ingest(snapshot.docs.map(item=>item.data()));changed();},failed);
}
export const onSnapshot:typeof sdk.onSnapshot=(reference,...args)=>{
  const callbackIndex=args.findIndex(value=>typeof value==='function'||value&&typeof value.next==='function');
  if(callbackIndex<0)return sdk.onSnapshot(reference,...args);
  const original=args[callbackIndex],receive=typeof original==='function'?original:original.next.bind(original);
  const failed=args[callbackIndex+1]||original.error;
  let active=true,sequence=0,last;const actor=auth.currentUser?.uid;
  const publish=async snapshot=>{const token=++sequence;if(auth.currentUser?.uid!==actor)return;try{const projected=await clinicalRuntime.decorate(snapshot);if(active&&token===sequence&&auth.currentUser?.uid===actor)receive(projected);}catch(error){if(active)failed?.(error);}};
  args[callbackIndex]=snapshot=>{last=snapshot;void publish(snapshot);};
  const stop=sdk.onSnapshot(reference,...args);
  let stopCanonical=()=>{};
  if(reference.type==='document'&&reference.parent.id==='reports'){
    const date=reference.id.match(/(20\d{2}-\d{2}-\d{2})$/)?.[1],officeId=reference.id.slice(0,-11);
    if(date&&officeId)stopCanonical=sdk.onSnapshot(sdk.query(sdk.collection(db,'communicationRecords'),sdk.where('officeId','==',officeId),sdk.where('date','==',date)),snapshot=>{clinicalRuntime.ingest(snapshot.docs.map(item=>item.data()));if(last)void publish(last);},failed);
  }
  return()=>{active=false;stop();stopCanonical();};
};
export const runTransaction:typeof sdk.runTransaction=(_database,callback)=>clinicalRuntime.transact(callback);
export function writeBatch(_database):sdk.WriteBatch{
  const operations=[];let committed=false;
  const batch={set(ref,data,options){operations.push({method:'set',ref,data,options});return batch;},update(ref,data){operations.push({method:'update',ref,data});return batch;},delete(ref){operations.push({method:'delete',ref});return batch;},commit(){if(committed)throw new Error('保存要求は実行済みです。');committed=true;return clinicalRuntime.commit(operations);}};
  return batch;
}
export const setDoc:typeof sdk.setDoc=(ref,data,options)=>clinicalRuntime.commit([{method:'set',ref,data,options}]);
export const updateDoc:typeof sdk.updateDoc=(ref,data,...args)=>clinicalRuntime.commit([{method:'update',ref,data,...(args.length?{args}:{})}]);
export const deleteDoc:typeof sdk.deleteDoc=ref=>clinicalRuntime.commit([{method:'delete',ref}]);
export const addDoc:typeof sdk.addDoc=async(reference,data)=>{const ref=sdk.doc(reference);await setDoc(ref,data);return ref;};
