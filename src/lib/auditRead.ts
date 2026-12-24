import {collection,documentId,getDocsFromCache,limit,orderBy,query,startAfter,where} from './clinicalFirestore';
import type {DocumentData,QuerySnapshot} from './clinicalFirestore';
import {auth,db} from './firebase';
import {measureRead,markReadReuse} from './readDiagnostics';
import {getSynchronizedDocs} from './synchronizedQuery';

export const AUDIT_PAGE_SIZE=50;
const pending=new Map<string,Promise<QuerySnapshot<DocumentData>>>();
const pageReceipts=new Map<string,string>();

function auditPage(officeId:string,scope:string,after:string|null){
  const owner=auth.currentUser;
  if(!owner)throw new Error('ログイン状態を確認してください。');
  const key='syorui-audit-page-v1:'+JSON.stringify([db.app.options.projectId,owner.uid,officeId,scope,after]);
  const reference=query(collection(db,'offices',officeId,'document_change_history'),where('scopes','array-contains',scope),
    orderBy(documentId(),'asc'),...(after?[startAfter(after)]:[]),limit(AUDIT_PAGE_SIZE));
  const checkAccount=()=>{if(auth.currentUser!==owner)throw new Error('読込中にアカウントが変わりました。');};
  return {key,reference,checkAccount};
}

const pageIds=(snapshot:QuerySnapshot<DocumentData>)=>JSON.stringify(snapshot.docs.map(item=>item.id));

/** Cache-only. A partial result after SDK cache eviction cannot stand in for a full page. */
export async function cachedAuditPage(officeId:string,scope:string,after:string|null){
  const {key,reference,checkAccount}=auditPage(officeId,scope,after);
  let receipt=pageReceipts.get(key);
  if(!receipt)try{receipt=localStorage.getItem(key)||undefined;}catch{/* SDK and memory still work without local storage. */}
  if(!receipt)return null;
  let snapshot;
  try{snapshot=await getDocsFromCache(reference);}catch{return null;}
  checkAccount();
  if(snapshot.metadata.hasPendingWrites||pageIds(snapshot)!==receipt)return null;
  markReadReuse('変更ログ');
  return snapshot;
}

export function readAuditPage(officeId:string,scope:string,after:string|null){
  const {key,reference,checkAccount}=auditPage(officeId,scope,after);
  if(pending.has(key)){markReadReuse('変更ログ');return pending.get(key)!;}
  const request=measureRead('変更ログ',getSynchronizedDocs(key,reference)).then(snapshot=>{
    checkAccount();
    const receipt=pageIds(snapshot);
    pageReceipts.set(key,receipt);
    if(pageReceipts.size>100)pageReceipts.delete(pageReceipts.keys().next().value!);
    try{localStorage.setItem(key,receipt);}catch{/* Keep the receipt in memory when local storage is unavailable. */}
    return snapshot;
  });
  pending.set(key,request);const clear=()=>{if(pending.get(key)===request)pending.delete(key);};void request.then(clear,clear);return request;
}
