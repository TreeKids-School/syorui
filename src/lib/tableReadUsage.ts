export type TableReadUsage={startedAt:number;finishedAt:number;officeId:string;month:string;groups:{label:string;requests:number;serverReads:number;cacheDocuments:number;reuses:number;failures:number}[]};
/** 戻ってきた結果だけを数える。計測用のデータベース読取りは行わない。 */
export function createTableReadMeter(officeId:string,month:string,now=Date.now){
  const startedAt=now(),groups=new Map<string,TableReadUsage['groups'][number]>();
  const group=(label:string)=>{let value=groups.get(label);if(!value){value={label,requests:0,serverReads:0,cacheDocuments:0,reuses:0,failures:0};groups.set(label,value);}return value;};
  return {
    async measure<T>(label:string,request:Promise<T>):Promise<T>{const entry=group(label);entry.requests++;try{const snapshot=await request,value=snapshot as {docs?:unknown[];metadata?:{fromCache?:boolean};incrementalReadUsage?:{serverReads:number;cacheDocuments:number;resumed:boolean}};const documents=Array.isArray(value.docs)?value.docs.length:1;if(value.incrementalReadUsage){entry.serverReads+=value.incrementalReadUsage.serverReads;entry.cacheDocuments+=value.incrementalReadUsage.cacheDocuments;if(value.incrementalReadUsage.resumed)entry.reuses++;}else if(value.metadata?.fromCache){entry.cacheDocuments+=documents;entry.reuses++;}else entry.serverReads+=Math.max(1,documents);return snapshot;}catch(error){entry.failures++;throw error;}},
    skip(label:string){group(label);},
    reuse(label:string,documents=0){const entry=group(label);entry.reuses++;entry.cacheDocuments+=documents;},
    finish():TableReadUsage{return {officeId,month,startedAt,finishedAt:now(),groups:[...groups.values()].map(value=>({...value}))};},
  };
}
export type TableReadMeter=ReturnType<typeof createTableReadMeter>;
export function tableReadTotals(report:TableReadUsage){return report.groups.reduce((total,value)=>({serverReads:total.serverReads+value.serverReads,cacheDocuments:total.cacheDocuments+value.cacheDocuments,reuses:total.reuses+value.reuses,requests:total.requests+value.requests,failures:total.failures+value.failures}),{serverReads:0,cacheDocuments:0,reuses:0,requests:0,failures:0});}
