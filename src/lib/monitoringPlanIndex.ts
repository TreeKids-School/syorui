import {isSupportPlanMonthActive} from './supportGoalPlan';

export type MonitoringPlan={
  id:string;
  childId:string;
  officeId:string;
  startMonth:string;
  createdAt:string;
  isPrimary:boolean;
  variantIndex:number;
};
export type MonitoringIndex={
  initialized:boolean;
  generation:number;
  byChild:Record<string,MonitoringPlan[]>;
  months:Record<string,string[]>;
};
export type MonitoringChange={before:MonitoringPlan|null;after:MonitoringPlan|null};
export const MONITORING_CHANGED='syorui-professional-monitoring-changed';

export function monitoringIndexPath(officeId:string){
  return ['offices',officeId,'documentSettings','professionalPlanMonitoring'] as const;
}

export function monitoringPlan(id:string,value:Record<string,unknown>|null|undefined):MonitoringPlan|null{
  if(!value||value.status!=='final'||value.archived||typeof value.childId!=='string'||!value.childId
    ||typeof value.officeId!=='string'||!value.officeId)return null;
  const createdAt=typeof value.createdAt==='string'?value.createdAt:'';
  return {id,childId:value.childId,officeId:value.officeId,
    startMonth:(typeof value.startMonth==='string'&&value.startMonth)||createdAt.slice(0,7),
    createdAt,isPrimary:value.isPrimary===true,variantIndex:typeof value.variantIndex==='number'?value.variantIndex:0};
}

export function emptyMonitoringIndex():MonitoringIndex{
  return {initialized:false,generation:0,byChild:{},months:{}};
}

export function initializeMonitoringIndex(index:MonitoringIndex,plans:MonitoringPlan[]):MonitoringIndex{
  const byChild=new Map<string,MonitoringPlan[]>();
  for(const plan of plans){
    const group=byChild.get(plan.childId)||[];
    group.push(plan);
    byChild.set(plan.childId,group);
  }
  return {...index,initialized:true,byChild:Object.fromEntries(byChild)};
}

export function registeredMonitoringMonth(index:MonitoringIndex,month:string):string[]{
  return Object.entries(index.byChild).filter(([,plans])=>plans.some(plan=>isSupportPlanMonthActive(plan,month)))
    .map(([childId])=>childId).sort();
}

export function applyMonitoringChanges(index:MonitoringIndex,changes:MonitoringChange[]):MonitoringIndex{
  const next={...index,generation:index.generation+1};
  // An initialization transaction must retry if any final changed during its query.
  if(!index.initialized)return next;
  const byChild=new Map(Object.entries(index.byChild));
  const updates=new Map<string,MonitoringPlan[]>();
  for(const {before,after} of changes){
    if(before){
      const plans=updates.get(before.childId)??byChild.get(before.childId)??[];
      updates.set(before.childId,plans.filter(plan=>plan.id!==before.id));
    }
    if(after){
      const plans=updates.get(after.childId)??byChild.get(after.childId)??[];
      updates.set(after.childId,[...plans.filter(plan=>plan.id!==after.id),after]);
    }
  }
  for(const [childId,plans] of updates){
    if(plans.length)byChild.set(childId,plans);
    else byChild.delete(childId);
  }
  next.byChild=Object.fromEntries(byChild);
  next.months=Object.fromEntries(Object.entries(index.months).map(([month,ids])=>{
    const registered=new Set(ids);
    for(const [childId,plans] of updates){
      if(plans.some(plan=>isSupportPlanMonthActive(plan,month)))registered.add(childId);
      else registered.delete(childId);
    }
    return [month,[...registered].sort()];
  }));
  return next;
}

export function indexedMonitoringPlans(index:MonitoringIndex){
  return Object.values(index.byChild).flat().sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
}
