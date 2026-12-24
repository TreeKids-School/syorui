import {hasCheckedMonth,planPresenceChildren,type PlanPresenceIndex} from './planPresenceIndex';

type Snapshot={data:()=>unknown};
type SavedPlans={docs:unknown[];children:Record<string,Record<string,boolean>>};
type Options={allowLocalPreview?:boolean;prepareMonth?:(officeId:string,month:string,before:PlanPresenceIndex|undefined)=>Promise<{value:PlanPresenceIndex;reads:number}>};
/** The production table and offline preview use this same read decision. */
export function createSummaryPlanPresenceReader(io:{
  readIndex:(officeId:string,month:string)=>Promise<Snapshot>;
  readFallback:(officeId:string,month:string)=>Promise<SavedPlans>;
}){
  return async (officeId:string,month:string,options:Options={})=>{
    const snapshot=await io.readIndex(officeId,month);
    const index=snapshot.data() as PlanPresenceIndex|undefined;
    const preview=(index as PlanPresenceIndex&{localPreview?:{officeId:string;month:string;complete:boolean}}|undefined)?.localPreview;
    const localPreview=options.allowLocalPreview===true&&preview?.complete===true&&preview.officeId===officeId&&preview.month===month;
    if(index?.schemaVersion===2&&(index.initialized===true||localPreview||hasCheckedMonth(index,officeId,month))){
      return {docs:[snapshot],children:planPresenceChildren(index),indexed:true};
    }
    if(options.prepareMonth&&(!index||index.schemaVersion===2&&index.initialized===false)){
      const {value,reads}=await options.prepareMonth(officeId,month,index);
      return {docs:[snapshot],children:planPresenceChildren(value),indexed:true,
        incrementalReadUsage:{serverReads:1+reads,cacheDocuments:0,resumed:false}};
    }
    // An incomplete index cannot prove that an old plan is absent.
    const saved=await io.readFallback(officeId,month);
    const children=Object.fromEntries(Object.entries(saved.children).map(([child,dates])=>[child,{...dates}]));
    if(index?.schemaVersion===2)for(const [childId,dates] of Object.entries(index.sources||{})){
      for(const [date,value] of Object.entries(dates))if(value.diary===true)(children[childId]??={})[date]=true;
    }
    return {docs:[snapshot,...saved.docs],children,indexed:false};
  };
}
