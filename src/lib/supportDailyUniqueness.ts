import {collection,doc,getDocsFromServer,query,where,type DocumentData,type DocumentSnapshot,type DocumentReference,type Firestore,type Transaction} from './meteredFirestore';
import {measureRead} from './readDiagnostics';
type Change={ref:DocumentReference;before?:Record<string,any>;after?:Record<string,any>};
function scope(value:Record<string,any>|undefined){
  if(!value?.officeId||!value.childId||!value.date)return;
  const japanese=String(value.date).match(/^(\d+)月(\d+)日$/);
  const date=japanese?String(value.planMonth).slice(0,4)+'-'+japanese[1].padStart(2,'0')+'-'+japanese[2].padStart(2,'0'):String(value.date).slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return;
  return {officeId:value.officeId as string,childId:value.childId as string,date,key:JSON.stringify([value.officeId,value.childId,date])};
}
/** Reserve calendar-day identity in the same transaction as row creation.
 * Legacy rows are checked before creating, but never automatically removed.
 */
export async function prepareDailyUniqueness(db:Firestore,tx:Transaction,changes:Change[]){
  const planned=new Map(changes.map(change=>[change.ref.path,scope(change.after)]));
  const reads=new Map<string,Promise<DocumentSnapshot<DocumentData>>>();
  const read=(ref:DocumentReference)=>{let pending=reads.get(ref.path);if(!pending){pending=tx.get(ref);reads.set(ref.path,pending);}return pending;};
  const reservations=new Map<string,string>();
  const operations:{ref:DocumentReference;data?:{recordId:string;date:string;childId:string}}[]=[];
  const claimRef=(value:NonNullable<ReturnType<typeof scope>>)=>doc(db,'offices',value.officeId,'implementation_day_records',encodeURIComponent(value.childId)+'~'+value.date);
  for(const change of changes){
    const before=scope(change.before),after=scope(change.after);
    if(before&&before.key!==after?.key){const ref=claimRef(before),claim=await read(ref);if(claim.data()?.recordId===change.ref.id)operations.push({ref});}
    if(!after)continue;
    const fresh=before?.key!==after.key;
    const ref=claimRef(after),claim=await read(ref),claimed=claim.data()?.recordId;
    if(!fresh){if(!claim.exists()&&!reservations.has(after.key)){reservations.set(after.key,change.ref.id);operations.push({ref,data:{recordId:change.ref.id,date:after.date,childId:after.childId}});}continue;}
    if(reservations.has(after.key)&&reservations.get(after.key)!==change.ref.id)throw new Error(after.date+'の療育記録が同じ保存内に複数あります。');
    if(claimed&&claimed!==change.ref.id){
      const otherRef=doc(db,'daily_reports',claimed),other=await read(otherRef);
      const otherScope=planned.has(otherRef.path)?planned.get(otherRef.path):scope(other.data());
      if(other.exists()&&otherScope?.key===after.key)throw new Error(after.date+'の療育記録はすでにあります。最新の書類を開き直してください。');
    }
    const parts=after.date.split('-');
    const legacyDate=Number(parts[1])+'月'+Number(parts[2])+'日';
    const candidates=await measureRead('療育記録・新規登録時の重複確認',getDocsFromServer(query(collection(db,'daily_reports'),where('officeId','==',after.officeId),where('childId','==',after.childId),where('date','in',[after.date,legacyDate]))));
    for(const candidate of candidates.docs){
      if(candidate.id===change.ref.id)continue;
      const otherRef=doc(db,'daily_reports',candidate.id),other=await read(otherRef);
      const otherScope=planned.has(otherRef.path)?planned.get(otherRef.path):scope(other.data());
      if(other.exists()&&otherScope?.key===after.key)throw new Error(after.date+'の療育記録はすでにあります。新しい行は作成しませんでした。');
    }
    reservations.set(after.key,change.ref.id);
    operations.push({ref,data:{recordId:change.ref.id,date:after.date,childId:after.childId}});
  }
  const final=new Map<string,typeof operations[number]>();
  for(const operation of operations)if(operation.data||!final.has(operation.ref.path))final.set(operation.ref.path,operation);
  return [...final.values()];
}
