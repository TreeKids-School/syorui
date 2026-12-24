import {applyPlanPresenceChanges,type PlanPresenceIndex} from './planPresenceIndex';

type Submission={schemaVersion:1;sourceApp:'diary';officeId:string;childId:string;date:string;futurePlan:string;senderUid:string;createdAt:string};
type SendIO={transaction:<T>(work:(tx:{get:(path:string)=>Promise<any>;set:(path:string,value:any)=>void})=>Promise<T>)=>Promise<T>};
/** Integration reference for the diary owner. No Firebase client, reads or writes until explicitly called. */
export async function sendDiaryPlanWithPresence(io:SendIO,id:string,value:Submission){
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||value.schemaVersion!==1||value.sourceApp!=='diary'
    ||!value.officeId||value.officeId.includes('/')||!value.childId||value.childId.includes('/')||!value.senderUid
    ||!/^\d{4}-\d{2}-\d{2}$/.test(value.date)||!Number.isFinite(Date.parse(value.date+'T00:00:00Z'))
    ||new Date(value.date+'T00:00:00Z').toISOString().slice(0,10)!==value.date||typeof value.futurePlan!=='string'
    ||!value.futurePlan.trim()||value.futurePlan.length>4000||!Number.isFinite(Date.parse(value.createdAt)))throw Error('送信する予定の対象・文章を確認してください。');
  const submitted=structuredClone(value),path='futurePlanSubmissions/'+id;
  const indexPath=`offices/${value.officeId}/summary_plan_presence/${value.date.slice(0,7)}`;
  return io.transaction(async tx=>{
    const [existing,index]=await Promise.all([tx.get(path),tx.get(indexPath)]);
    if(existing){
      if(Object.keys(submitted).some(key=>existing[key]!==submitted[key as keyof Submission]))throw Error('同じ送信番号で異なる予定は送信できません。');
      if((index as PlanPresenceIndex|undefined)?.sources?.[value.childId]?.[value.date]?.diary===true)return {duplicate:true};
    }
    const updated=applyPlanPresenceChanges(index,[{childId:value.childId,date:value.date,source:'diary',present:true}]);
    if(!existing)tx.set(path,submitted);
    tx.set(indexPath,updated);
    return {duplicate:!!existing};
  });
}
