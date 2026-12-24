import {auth,db} from './firebase';
import {doc,runTransaction} from './meteredFirestore';
import {planPresenceMaintenanceIO} from './planPresenceMaintenance';
import {checkedStaffMonth,preparePlanPresenceBootstrap} from './planPresenceBootstrap';
import {hasCheckedMonth,type PlanPresenceIndex} from './planPresenceIndex';
import {summaryPlanPresencePath} from './summaryReadSession';

// Pin the operator before the first read. A different session must start its own check.
export function prepareStaffPlanMonth(isCurrent:()=>boolean){
  const owner=auth.currentUser;
  return async (officeId:string,month:string,before:PlanPresenceIndex|undefined)=>{
    const check=()=>{if(!owner||auth.currentUser!==owner||!isCurrent())throw Error('表示対象が変わりました。');};
    check();
    const io=planPresenceMaintenanceIO();
    let reads=0;
    const prepared=await preparePlanPresenceBootstrap({...io,readIndex:async()=>before,
      readDocuments:async scope=>{
        const rows=await io.readDocuments(scope);
        reads+=Math.max(1,rows.length);
        return rows;
      },
      readSubmissions:async scope=>{
        const rows=await io.readSubmissions(scope);
        const [y,m]=month.split('-').map(Number);
        reads+=new Date(Date.UTC(y,m,0)).getUTCDate()+rows.length-new Set(rows.map(r=>r.data.date)).size;
        return rows;
      }
    },{officeId,month});
    check();
    const ref=doc(db,...summaryPlanPresencePath(officeId,month));
    const value=await runTransaction(db,async tx=>{
      const latest=(await tx.get(ref)).data() as PlanPresenceIndex|undefined;
      reads++;
      check();
      if(latest?.schemaVersion===2&&(latest.initialized===true||hasCheckedMonth(latest,officeId,month)))return latest;
      const next=checkedStaffMonth(latest,prepared);
      tx.set(ref,next);
      return next;
    });
    check();
    return {value,reads};
  };
}
