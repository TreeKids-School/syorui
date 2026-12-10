type Scope={officeId:string;childId:string;month:string};
type Target={scope:{officeId:string;childId:string;date:string};rows:any[]};
/** 開いている書類の行だけを編集前に準備する。一覧・出席集計からは呼ばない。 */
export async function prepareDocumentInitialRows(runtime:any,snapshot:any,scope:Scope,isCurrent:()=>boolean){
  if(!runtime.prepareInitialScope)return snapshot;
  const targets=new Map<string,Target>();
  for(const row of snapshot.docs){
    const value=row.data(),date=typeof value.date==='string'?value.date.slice(0,10):'';
    if(value.officeId!==scope.officeId||value.childId!==scope.childId||value.planMonth!==scope.month||!date.startsWith(scope.month+'-'))continue;
    const identity={officeId:scope.officeId,childId:scope.childId,date};
    if(runtime.record(identity))continue;
    const target:Target=targets.get(date)||{scope:identity,rows:[]};target.rows.push(row);targets.set(date,target);
  }
  const refreshed=new Map<string,any>();
  const queue=[...targets.values()];
  const worker=async()=>{while(queue.length&&isCurrent()){
    const target=queue.shift()!;await runtime.prepareInitialScope(target.scope);
    if(!isCurrent())return;
    for(const row of target.rows){const fresh=await runtime.getDoc(row.ref);if(isCurrent())refreshed.set(row.id,fresh);}
  }};
  await Promise.all(Array.from({length:Math.min(3,queue.length)},worker));
  return isCurrent()?{...snapshot,docs:snapshot.docs.map((row:any)=>refreshed.get(row.id)||row)}:null;
}
