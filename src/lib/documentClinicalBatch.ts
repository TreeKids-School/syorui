import type {Transaction,WriteBatch} from './clinicalFirestore';
type Operation={method:'set'|'update'|'delete';ref:any;data?:any;options?:any;documentBase?:unknown};
type Access={verify:(transaction:Transaction)=>Promise<void>;track:<T>(promise:Promise<T>)=>Promise<T>};
type FieldBases=Map<string,{body:string;futurePlan:string}>;
type Runtime={advanceDocumentBase?:(handle:any,result:unknown,scope:any)=>unknown;acceptCreatedDocument?:(result:unknown,ref:any,scope:any)=>unknown;commit:(operations:Operation[],verify:(transaction:Transaction)=>Promise<void>,expectedRevisions:Map<string,number>,fieldBases?:FieldBases)=>Promise<unknown>};

/** Freeze the editor's revisions when the batch starts. Do not substitute a
 * later display revision when the same operation is finally committed. */
export function documentClinicalBatch(runtime:Runtime,access:Access,expectedRevisions:Map<string,number>,documentBases:Map<string,unknown>=new Map(),fieldBases:FieldBases=new Map()):WriteBatch{
  const operations:Operation[]=[],revisions=new Map(expectedRevisions),bases=new Map(documentBases),fields=new Map(fieldBases);let committed=false;
  const ensureOpen=()=>{if(committed)throw new Error('保存要求は実行済みです。');};
  const batch={
    set(ref:any,data:any,options?:any){ensureOpen();operations.push({method:'set',ref,data,options,...(bases.has(ref.path)?{documentBase:bases.get(ref.path)}:{})});return batch;},
    update(ref:any,data:any){ensureOpen();operations.push({method:'update',ref,data,...(bases.has(ref.path)?{documentBase:bases.get(ref.path)}:{})});return batch;},
    delete(ref:any){ensureOpen();operations.push({method:'delete',ref,...(bases.has(ref.path)?{documentBase:bases.get(ref.path)}:{})});return batch;},
    commit(){ensureOpen();committed=true;return access.track(runtime.commit(operations,access.verify,revisions,fields.size?fields:undefined).then(result=>{for(const operation of operations){if(operation.ref.parent?.id!=='daily_reports')continue;const previous:any=bases.get(operation.ref.path);if(documentBases.get(operation.ref.path)!==previous)continue;if(operation.method==='delete'){documentBases.delete(operation.ref.path);continue;}const data=operation.data||{},scope={officeId:data.officeId||previous?.scope?.officeId,childId:data.childId||previous?.scope?.childId,date:data.date||previous?.scope?.date};if(previous&&runtime.advanceDocumentBase)documentBases.set(operation.ref.path,runtime.advanceDocumentBase(previous,result,scope));else if(operation.method==='set'&&runtime.acceptCreatedDocument)documentBases.set(operation.ref.path,runtime.acceptCreatedDocument(result,operation.ref,scope));}return undefined;}));},
  };
  return batch as WriteBatch;
}
