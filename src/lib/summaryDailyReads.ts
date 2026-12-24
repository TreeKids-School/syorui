import {collection,doc,getDoc,query,where} from './clinicalFirestore';
import {db} from './firebase';
import {getSynchronizedDocs} from './synchronizedQuery';
import {changedSummaryDailyIds,patchSummaryDaily,summaryDailyRevisionPath,type SummaryDailyRevision,type SummaryReadSession} from './summaryReadSession';
import {measureRead} from './readDiagnostics';
import type {TableReadMeter} from './tableReadUsage';
import {getDocFromServer as getRawDoc} from './meteredFirestore';

export async function readSummaryDaily(session:SummaryReadSession,officeId:string,month:string,refresh:boolean,meter:TableReadMeter){
  const tableLabel='当月の日報';
  const previous=session.daily,pending=new Map(session.waitingDaily);
  if(previous&&!refresh&&!pending.size){meter.reuse(tableLabel,previous.docs.length);return previous.docs;}
  const source=collection(db,'daily_reports');
  const filter=[where('planMonth','==',month),where('officeId','==',officeId)];
  const scope=JSON.stringify([officeId,month]);
  const label='実施状況・当月の日報';
  const latest=refresh||!previous
    ?(await meter.measure('日報の変更記録',measureRead('実施状況・日報の変更確認',getDoc(doc(db,...summaryDailyRevisionPath(officeId,month)))))).data() as SummaryDailyRevision|undefined
    :undefined;
  const revision=latest?.revision??(refresh?0:previous?.revision??0);
  let docs;
  if(!previous||(refresh&&revision<previous.revision)){
    docs=(await meter.measure(tableLabel,measureRead(label,getSynchronizedDocs(scope+':daily_reports',query(source,...filter),true)))).docs;
  }else{
    const ids=[...new Set([...pending.keys(),...(latest?changedSummaryDailyIds(previous.revision,latest):[])])].sort();
    if(!ids.length)meter.reuse(tableLabel,previous.docs.length);
    const changes=new Map<string,typeof previous.docs[number]|null>();
    for(let index=0;index<ids.length;index+=25){
      await Promise.all(ids.slice(index,index+25).map(async id=>{
        const item=await meter.measure(tableLabel,measureRead(label,getRawDoc(doc(source,id))));
        const value=item.data();
        changes.set(id,item.exists()&&value?.officeId===officeId&&value.planMonth===month?item:null);
      }));
    }
    docs=patchSummaryDaily(previous.docs,changes);
  }
  session.daily={revision,docs};
  for(const [id,version] of pending)if(session.waitingDaily.get(id)===version)session.waitingDaily.delete(id);
  return docs;
}
