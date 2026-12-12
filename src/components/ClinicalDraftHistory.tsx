import {useContext,useEffect,useState} from 'react';
import {clinicalRuntime} from '../lib/clinicalFirestore';
import {clinicalBusinessItems} from '../lib/clinicalConflictView';
import {OfficeNavigationContext} from './OfficeNavigationContext';

/** Existing account-local recovery data, read only when the history is opened. */
export function ClinicalDraftHistory({officeId,childId,month}:{officeId:string;childId?:string;month?:string}){
  const navigation=useContext(OfficeNavigationContext);
  const [drafts,setDrafts]=useState<any[]>([]),[copied,setCopied]=useState(''),[error,setError]=useState('');
  useEffect(()=>{
    const update=()=>setDrafts(clinicalRuntime.savedDrafts());
    update();window.addEventListener('clinical-saved',update);window.addEventListener('clinical-conflict',update);window.addEventListener('focus',update);
    return()=>{window.removeEventListener('clinical-saved',update);window.removeEventListener('clinical-conflict',update);window.removeEventListener('focus',update);};
  },[]);
  const entries:{key:string;scope:{officeId:string;childId:string;date:string};items:ReturnType<typeof clinicalBusinessItems>}[]=drafts.flatMap(request=>(request.edits||[]).flatMap((edit:any,index:number)=>{
    const scope=edit.scope;
    if(!scope||scope.officeId!==officeId||childId&&scope.childId!==childId||month&&!scope.date?.startsWith(month))return [];
    const items=clinicalBusinessItems(edit.patch||edit.data);
    return items.length?[{key:request.id+':'+index,scope,items}]:[];
  }));
  return <details className="mb-4 rounded-2xl border border-slate-200 bg-white p-4 text-sm">
    <summary className="cursor-pointer font-semibold text-slate-700">保持した下書き（{entries.length}件）</summary>
    <p className="mt-3 text-xs text-slate-500">この端末・アカウントに残した入力です。保存済みの文章とは別に保管しています。</p>
    {!entries.length&&<p className="mt-3 text-slate-500">保持した下書きはありません。</p>}
    <div className="mt-3 space-y-3">{entries.map(entry=><section key={entry.key} className="space-y-3 rounded-xl border border-slate-200 p-4">
      <h3 className="font-semibold">{navigation?.children.find(child=>child.id===entry.scope.childId)?.fullName||'対象児童'} · {entry.scope.date}</h3>
      {entry.items.map(item=><div key={item.field}><h4 className="mb-1 text-xs font-semibold text-slate-500">{item.label}</h4><p className="whitespace-pre-wrap break-words">{item.text}</p></div>)}
      <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(entry.items.map(item=>item.label+'\n'+item.text).join('\n\n'));setCopied(entry.key);setError('');}catch{setError('コピーできませんでした。文章を選択してコピーしてください。');}}} className="min-h-10 rounded-xl border border-slate-200 px-4">{copied===entry.key?'コピーしました':'文章をコピー'}</button>
    </section>)}</div>{error&&<p role="alert" className="mt-3 text-rose-600">{error}</p>}
  </details>;
}
