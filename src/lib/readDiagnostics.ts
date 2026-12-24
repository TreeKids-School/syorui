type ReadMetric={label:string;requests:number;documents:number;failures:number;reused:number};
export type ReadTotals=Omit<ReadMetric,'label'>;
type ReadRecorder=(day:string,totals:ReadTotals)=>void;
type ReadBucket={key:string;metrics:Map<string,ReadMetric>};
const prefix='syorui-read-diagnostics-v1:';
const tabId=typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'?crypto.randomUUID():Math.random().toString(36).slice(2);
const formatter=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'});
const buckets=new Map<string,ReadBucket>();
let identity='';
let cleanedDay='';
let recorder:ReadRecorder|undefined;
const unassigned=new Map<string,ReadTotals>();

export const emptyReadTotals=():ReadTotals=>({requests:0,documents:0,failures:0,reused:0});
export function addReadTotals(total:ReadTotals,delta:ReadTotals){
  total.requests+=delta.requests;total.documents+=delta.documents;total.failures+=delta.failures;total.reused+=delta.reused;
}
export function setReadDiagnosticsRecorder(next?:ReadRecorder){
  recorder=next;
  if(next){for(const [day,counts] of unassigned)next(day,counts);unassigned.clear();}
}

function recordShared(owner:string,day:string,startedRecorder:ReadRecorder|undefined,counts:ReadTotals){
  if(!owner||identity!==owner)return;
  const receiver=startedRecorder||recorder;
  if(receiver){receiver(day,counts);return;}
  const total=unassigned.get(day)||emptyReadTotals();
  addReadTotals(total,counts);
  unassigned.set(day,total);
}

export function setReadDiagnosticsAccount(projectId:string,uid:string) {
  const next=uid?[projectId,uid].map(encodeURIComponent).join(':')+':':'';
  if(next!==identity){unassigned.clear();recorder=undefined;}
  identity=next;
}

function currentBucket(day=formatter.format(new Date())) {
  const key=identity?prefix+day+':'+identity+tabId:'';
  if(!buckets.has(key))buckets.set(key,{key,metrics:new Map()});
  return buckets.get(key)!;
}
function metric(metrics:Map<string,ReadMetric>,label:string) {
  if(!metrics.has(label))metrics.set(label,{label,requests:0,documents:0,failures:0,reused:0});
  return metrics.get(label)!;
}
function persist(bucket:ReadBucket) {
  if(!bucket.key||typeof localStorage==='undefined')return;
  try{
    const day=formatter.format(new Date());
    if(cleanedDay!==day){
      for(let index=localStorage.length-1;index>=0;index--){
        const key=localStorage.key(index);
        if(key?.startsWith(prefix)&&key.slice(prefix.length,prefix.length+10)<day)localStorage.removeItem(key);
      }
      cleanedDay=day;
    }
    if(bucket.key.startsWith(prefix+day+':'))localStorage.setItem(bucket.key,JSON.stringify([...bucket.metrics.values()]));
  }catch{/* 保存できない環境ではこのタブの集計を表示する。 */}
}
/** Counts observed returned documents only; not a replacement for Firebase billing metrics. */
export async function measureRead<T>(label:string,request:Promise<T>):Promise<T>{
  const owner=identity,day=formatter.format(new Date()),startedRecorder=recorder;
  const bucket=currentBucket(day),entry=metric(bucket.metrics,label),counts=emptyReadTotals();
  counts.requests=1;
  try{const value=await request,snapshot=value as any;if(snapshot?.incrementalReadUsage){counts.documents=snapshot.incrementalReadUsage.serverReads;if(snapshot.incrementalReadUsage.cacheDocuments)counts.reused++;}else if(!snapshot?.metadata?.fromCache)counts.documents=Array.isArray(snapshot?.docs)?Math.max(1,snapshot.docs.length):1;else counts.reused++;return value;}
  catch(error){counts.failures++;throw error;}
  finally{addReadTotals(entry,counts);persist(bucket);recordShared(owner,day,startedRecorder,counts);}
}
export function markReadReuse(label:string){const day=formatter.format(new Date()),bucket=currentBucket(day);metric(bucket.metrics,label).reused++;persist(bucket);recordShared(identity,day,recorder,{...emptyReadTotals(),reused:1});}
export function readDiagnostics(){return [...currentBucket().metrics.values()].map(value=>({...value}));}

export function readAccountDiagnostics() {
  const day=formatter.format(new Date()),bucket=currentBucket(day);
  const totals=new Map([...bucket.metrics].map(([label,value])=>[label,{...value}]));
  const accountPrefix=prefix+day+':'+identity;
  const countFields=['requests','documents','failures','reused'] as const;
  if(identity&&typeof localStorage!=='undefined'){
    try{
      for(let index=0;index<localStorage.length;index++){
        const key=localStorage.key(index);
        if(!key?.startsWith(accountPrefix)||key===bucket.key)continue;
        const rows:unknown=JSON.parse(localStorage.getItem(key)||'[]');
        if(!Array.isArray(rows))continue;
        for(const row of rows){
          if(typeof row?.label!=='string'||!countFields.every(field=>Number.isSafeInteger(row[field])&&row[field]>=0))continue;
          const target=metric(totals,row.label);
          for(const field of countFields)target[field]+=row[field];
        }
      }
    }catch{/* 保存できない環境でもこのタブの集計を表示する。 */}
  }
  return {day,metrics:[...totals.values()].sort((a,b)=>b.documents-a.documents)};
}

export function measureReads<T extends (...args:any[])=>Promise<any>>(label:string,read:T):T{return ((...args:Parameters<T>)=>measureRead(label,read(...args))) as T;}
