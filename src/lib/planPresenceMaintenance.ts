import {collection,doc,getDocFromServer,getDocsFromServer,query,runTransaction,where} from './meteredFirestore';
import {auth,db} from './firebase';
import {summaryPlanPresencePath} from './summaryReadSession';
import type {PresenceBootstrapIO,PresenceWriters} from './planPresenceBootstrap';
import type {PlanPresenceIndex} from './planPresenceIndex';

/** Readiness is checked before collecting the month, to avoid a wasted full read. */
export async function inspectPlanPresenceReadiness(officeId:string,month:string){
  if(!officeId||officeId.includes('/')||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))throw Error('事業所・対象月を確認してください。');
  const owner=auth.currentUser;if(!owner)throw Error('ログイン状態を確認してください。');
  const [index,protocol]=await Promise.all([
    getDocFromServer(doc(db,...summaryPlanPresencePath(officeId,month))),
    getDocFromServer(doc(db,'offices',officeId,'plan_presence_protocol','current')),
  ]);
  if(auth.currentUser!==owner)throw Error('アカウントが変わりました。');
  const writers=protocol.data() as PresenceWriters|undefined;
  return {schemaVersion:index.data()?.schemaVersion,initialized:index.data()?.initialized===true,generation:index.data()?.generation,
    protocolExists:protocol.exists(),documents:writers?.documents===true,diary:writers?.diary===true,legacyWritesBlocked:writers?.legacyWritesBlocked===true,
    canInitialize:writers?.protocolVersion===2&&writers.documents===true&&writers.diary===true&&writers.legacyWritesBlocked===true};
}

/** Explicit maintenance adapter only. Not called by page loads, saves or refreshes. */
export function planPresenceMaintenanceIO():PresenceBootstrapIO{
  const owner=auth.currentUser;if(!owner)throw Error('ログイン状態を確認してください。');
  const assertOwner=()=>{if(auth.currentUser!==owner)throw Error('アカウントが変わりました。');};
  return {
    async readIndex(scope){assertOwner();const snap=await getDocFromServer(doc(db,...summaryPlanPresencePath(scope.officeId,scope.month)));assertOwner();return snap.data() as PlanPresenceIndex|undefined;},
    async readDocuments(scope){
      assertOwner();
      const snap=await getDocsFromServer(query(collection(db,'communicationRecords'),where('officeId','==',scope.officeId),where('month','==',scope.month)));
      assertOwner();return snap.docs.map(item=>({id:item.id,data:item.data()}));
    },
    async readSubmissions(scope){
      assertOwner();
      // Equality-only day queries use the existing single-field index merge.
      // Initial maintenance must not require deploying a new range-query index.
      const [year,month]=scope.month.split('-').map(Number),days=new Date(Date.UTC(year,month,0)).getUTCDate();
      const values=[];
      for(let start=1;start<=days;start+=5){
        const snapshots=await Promise.all(Array.from({length:Math.min(5,days-start+1)},(_,offset)=>
          getDocsFromServer(query(collection(db,'futurePlanSubmissions'),where('officeId','==',scope.officeId),where('date','==',scope.month+'-'+String(start+offset).padStart(2,'0'))))));
        assertOwner();
        values.push(...snapshots.flatMap(snap=>snap.docs.map(item=>({id:item.id,data:item.data()}))));
      }
      return values;
    },
    async commitIndex(scope,prepare){
      assertOwner();
      await runTransaction(db,async tx=>{
        const ref=doc(db,...summaryPlanPresencePath(scope.officeId,scope.month));
        const readiness=doc(db,'offices',scope.officeId,'plan_presence_protocol','current');
        const [index,writers]=await Promise.all([tx.get(ref),tx.get(readiness)]);
        assertOwner();
        const prepared=prepare(index.data() as PlanPresenceIndex|undefined,writers.data() as PresenceWriters);
        tx.set(ref,prepared);
      });
    },
  };
}
