import {isSupportPlanMonthActive} from './supportGoalPlan';

/** 有効な本案の存在を判定する。当月のsupportPlansを新たに要求しない。 */
export function registeredImplementationChildren(records:readonly {id:string;data:Record<string,unknown>}[],children:readonly {id?:string;offices?:string[]}[],officeId:string,month:string){
  const childrenIds=new Set(children.flatMap(child=>child.id?[child.id]:[]));
  return new Set(records.filter(({data})=>data.officeId===officeId&&data.status==='final'&&!data.archived
    &&typeof data.childId==='string'&&childrenIds.has(data.childId)
    &&isSupportPlanMonthActive({startMonth:typeof data.startMonth==='string'?data.startMonth:undefined,createdAt:typeof data.createdAt==='string'?data.createdAt:undefined},month))
    .map(({data})=>data.childId as string));
}
