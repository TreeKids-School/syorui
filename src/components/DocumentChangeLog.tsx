import {useNavigate} from 'react-router-dom';
import {ClinicalDraftHistory} from './ClinicalDraftHistory';
import {OfficeReadUsageHistory} from './OfficeReadUsageHistory';
import {auditDocumentRoute} from '../lib/auditDocumentRoute';
import {AUDIT_PAGE_SIZE,cachedAuditPage,readAuditPage} from '../lib/auditRead';
import {useContext,useEffect,useRef,useState} from 'react';
import {Clock,X} from 'lucide-react';
import {ViewportModal} from './ViewportModal';
import {DropdownSelect} from './ui/DropdownSelect';
import {DocumentIcon} from './DocumentIcon';
import {auditScope,auditHistoryCategory} from '../lib/documentAuditModel';
import {readAccountDiagnostics} from '../lib/readDiagnostics';
import {StaffAccountContext} from './StaffAccountBadge';
import {describeReadError} from '../lib/readError';
import type {Child} from '../data/mockData';

type Entry={id:string;category?:string;documentType?:string;documentId?:string;book:'professional'|'implementation'|'force';childId:string;childName?:string;month:string;label:string;operation:string;actorName:string;actorColor:string;createdAt:any;changes:{field:string;action:string;date?:string}[]};
const labels={professional:'個別支援計画書',implementation:'専門的支援実施計画',force:'強行シート'};
export function DocumentChangeLog({officeId,childrenData,onClose}:{officeId:string;childrenData:Child[];onClose:()=>void}){
  const navigate=useNavigate();
  const account=useContext(StaffAccountContext);
  const [historyKind,setHistoryKind]=useState<'content'|'adoption'>('content');
  const [book,setBook]=useState(''),[child,setChild]=useState(''),[search,setSearch]=useState(''),[sort,setSort]=useState('newest');
  const [entries,setEntries]=useState<Entry[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState(''),[more,setMore]=useState(false),[diagnostic,setDiagnostic]=useState(false);
  const [hasPage,setHasPage]=useState(false);
  const [reading,setReading]=useState(readAccountDiagnostics);
  const refreshReading=()=>setReading(readAccountDiagnostics());
  const readTotal=reading.metrics.reduce((total,entry)=>total+entry.documents,0);
  const sequence=useRef(0),cursor=useRef<string|null>(null),scope=auditScope(book,child,'');
  const failedPage=useRef<{after:string|null;mode:'refresh'|'more'}|null>(null);
  const load=async(after:string|null,ticket:number,mode:'cache'|'refresh'|'more')=>{
    setLoading(true);setError('');
    failedPage.current=null;
    try{
      const cached=mode==='refresh'?null:await cachedAuditPage(officeId,scope,after);
      if(ticket!==sequence.current)return;
      const snapshot=cached||(mode==='cache'?null:await readAuditPage(officeId,scope,after));
      if(!snapshot||ticket!==sequence.current)return;
      const next=snapshot.docs.map(item=>({id:item.id,...item.data()} as Entry));
      setEntries(previous=>after?[...new Map([...previous,...next].map(entry=>[entry.id,entry])).values()]:next);
      cursor.current=snapshot.docs.at(-1)?.id||null;
      setMore(snapshot.size===AUDIT_PAGE_SIZE);
      setHasPage(true);
    }catch(error){
      if(ticket===sequence.current){
        failedPage.current={after,mode:mode==='more'?'more':'refresh'};
        setError(describeReadError(error));
      }
    }finally{if(ticket===sequence.current)setLoading(false);}
  };
  useEffect(()=>{
    const ticket=++sequence.current;
    cursor.current=null;
    setEntries([]);
    setMore(false);
    setHasPage(false);
    void load(null,ticket,'cache');
    return()=>{sequence.current++;};
  },[officeId,scope]);
  const names=new Map(childrenData.map(child=>[child.id!,child.fullName]));
  const time=(value:any)=>value?.toDate?.()||new Date(value||0);
  const sorted=entries.filter(entry=>auditHistoryCategory(entry)===historyKind).sort((a,b)=>sort==='child'?(names.get(a.childId)||a.childName||'').localeCompare(names.get(b.childId)||b.childName||'','ja'):sort==='actor'?a.actorName.localeCompare(b.actorName,'ja'):(time(a.createdAt).getTime()-time(b.createdAt).getTime())*(sort==='oldest'?1:-1));
  const availableChildren=[...new Map([...childrenData,...entries.filter(entry=>entry.childId&&entry.childName&&!names.has(entry.childId)).map(entry=>({id:entry.childId,fullName:entry.childName!,nameKana:'',archived:true}))].map(child=>[child.id,child])).values()];
  const options=availableChildren.filter(item=>item.id&&(item.id===child||!search||[item.fullName,item.nameKana].some(value=>(value||'').normalize('NFKC').includes(search.normalize('NFKC'))))).slice().sort((a,b)=>(a.nameKana||a.fullName).localeCompare(b.nameKana||b.fullName,'ja'));
  return <ViewportModal className="fixed inset-0 z-[10020] flex items-center justify-center bg-slate-900/60 p-3 print:hidden" onKeyDown={event=>{if(event.key==='Escape'&&!document.querySelector('[role=menu]'))onClose();}}><section role="dialog" aria-modal="true" aria-labelledby="document-log-title" className="flex h-[90dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
    <header className="flex shrink-0 items-center justify-between border-b bg-slate-50 px-5 py-4"><h2 id="document-log-title" className="flex items-center gap-2 font-bold"><Clock size={19}/>変更ログ</h2><button type="button" aria-label="変更ログを閉じる" onClick={onClose} className="min-h-10 rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X size={20}/></button></header>
    <div role="tablist" aria-label="履歴の種類" className="flex shrink-0 flex-wrap gap-2 border-b p-3">{([{value:'content',label:'書類の変更履歴'},{value:'adoption',label:'採用・解除の履歴'},{value:'diagnostic',label:'読み取り診断'}] as const).map(tab=><button key={tab.value} type="button" role="tab" aria-selected={tab.value==='diagnostic'?diagnostic:!diagnostic&&historyKind===tab.value} onClick={()=>{setDiagnostic(tab.value==='diagnostic');if(tab.value==='diagnostic')refreshReading();else setHistoryKind(tab.value);}} className={'min-h-10 rounded-xl px-3 text-sm '+((tab.value==='diagnostic'?diagnostic:!diagnostic&&historyKind===tab.value)?'bg-primary/10 font-semibold text-primary':'text-slate-500')}>{tab.label}</button>)}</div>
    {diagnostic?<div className="min-h-0 flex-1 overflow-auto p-5">
      {account.officeIds?.includes(officeId)
        ?<OfficeReadUsageHistory key={officeId} officeId={officeId} today={reading.day}/>
        :<section aria-label="スタッフ別の読み取り履歴" className="mb-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <h3 className="text-sm font-semibold text-slate-800">スタッフ別の読み取り履歴</h3>
          <p className="mt-1 text-xs text-slate-600">所属する事業所の履歴を表示できます。</p>
        </section>}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-800">{account.name||'ログイン中のアカウント'}</h3>
          <p className="text-xs text-slate-600">{reading.day}（日本時間）・このブラウザ</p>
        </div>
        <p className="text-sm text-slate-700">取得数の目安 <strong className="text-lg">{readTotal.toLocaleString('ja-JP')}</strong>件</p>
      </div>
      <p className="mb-4 text-xs text-slate-600">同じアカウントでこのブラウザの各タブから取得した分を集計します。未計測の処理や他の端末は集計外です。</p>
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50"><tr>{['処理','要求回数','取得数の目安','再利用','失敗'].map(label=><th key={label} className="p-3">{label}</th>)}</tr></thead>
        <tbody>{reading.metrics.map(metric=><tr key={metric.label} className="border-t">
          <td className="p-3">{metric.label}</td><td className="p-3">{metric.requests}</td><td className="p-3">{metric.documents}</td>
          <td className="p-3">{metric.reused}</td><td className="p-3">{metric.failures}</td>
        </tr>)}</tbody>
      </table>
      {!reading.metrics.length&&<p role="status" className="p-3 text-sm text-slate-600">今日の計測はまだありません。</p>}
      <button type="button" onClick={refreshReading} className="mt-4 min-h-10 rounded-xl border px-4 text-sm">表示を更新</button>
    </div>:<>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b p-3"><DropdownSelect label="書類" value={book} options={[{value:'',label:'すべての書類'},...Object.entries(labels).map(([value,label])=>({value,label,icon:<DocumentIcon type={value as Entry['book']}/>}))]} onChange={setBook}/><input type="search" aria-label="児童の候補を検索" value={search} onChange={event=>setSearch(event.target.value)} placeholder="児童を検索" className="min-h-10 min-w-0 rounded-xl border px-3 text-sm"/><DropdownSelect label="児童" value={child} options={[{value:'',label:'すべての児童'},...options.map(item=>({value:item.id!,label:item.fullName+(item.archived?'（アーカイブ）':'')}))]} onChange={setChild}/><DropdownSelect label="表示中の並べ替え" value={sort} options={[{value:'newest',label:'新しい順（表示中）'},{value:'oldest',label:'古い順（表示中）'},{value:'child',label:'児童名順（表示中）'},{value:'actor',label:'変更者順（表示中）'}]} onChange={setSort}/></div>
      <div className="min-h-0 flex-1 overflow-auto p-4"><ClinicalDraftHistory officeId={officeId} childId={child||undefined}/>{error&&<p role="alert" className="mb-3 text-sm text-rose-600">{error}<button type="button" onClick={()=>void load(failedPage.current?.after??null,sequence.current,failedPage.current?.mode??'refresh')} className="ml-3 underline">再試行</button></p>}<table className="w-full min-w-[850px] text-left text-sm"><thead className="sticky top-0 bg-slate-50"><tr>{['日時','変更者','児童名','書類名','変更内容'].map(label=><th key={label} className="px-3 py-2">{label}</th>)}</tr></thead><tbody>{sorted.map(entry=><tr key={entry.id} className="border-t align-top"><td className="whitespace-nowrap p-3 text-xs">{entry.createdAt?new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(time(entry.createdAt)):'時刻確定中'}</td><td className="p-3"><span className="mr-2 inline-block h-3 w-3 rounded-full" style={{backgroundColor:entry.actorColor||'#64748b'}}/>{entry.actorName}</td><td className="p-3 font-semibold text-slate-800"><span>{entry.childId?names.get(entry.childId)||entry.childName||'児童名未登録':'事業所共通'}</span>{entry.childId&&!names.get(entry.childId)&&!entry.childName&&<span className="mt-1 block text-xs font-normal text-slate-500">{entry.childId}</span>}</td><td className="p-3">{auditDocumentRoute(entry)?<button type="button" onClick={()=>{const path=auditDocumentRoute(entry);if(path){onClose();navigate(path);}}} className="inline-flex min-h-10 items-center gap-2 rounded-xl px-2 text-left font-semibold text-primary underline decoration-primary/30 underline-offset-4 hover:bg-primary/5"><DocumentIcon type={entry.book}/>{labels[entry.book]}</button>:<span className="inline-flex items-center gap-2"><DocumentIcon type={entry.book}/>{labels[entry.book]}</span>}<div className="mt-1 text-xs text-slate-500">{entry.month}{entry.label?'・'+entry.label:''}</div></td><td className="space-y-1 p-3"><div className="font-semibold">{entry.operation}</div>{entry.changes.map((change,index)=><div key={index} className="text-xs text-slate-600">{change.date?change.date+'・':''}{change.field}（{change.action}）</div>)}</td></tr>)}</tbody></table>{loading&&<p role="status" className="py-6 text-center text-sm text-slate-500">読み込み中…</p>}{!loading&&!sorted.length&&!error&&<p className="py-8 text-center text-sm text-slate-500">{!hasPage?'「履歴を読み込む」で表示します。':more?'表示中の範囲に該当する履歴はありません。':'条件に合う履歴はありません。'}</p>}{more&&!loading&&<button type="button" onClick={()=>void load(cursor.current,sequence.current,'more')} className="mt-4 min-h-10 w-full rounded-xl border text-sm">さらに50件表示</button>}</div>
    </>}
    <footer className="flex shrink-0 items-center justify-between gap-3 border-t bg-slate-50 px-5 py-3"><span className="text-xs text-slate-500">{diagnostic?'':'取得済みの履歴を表示します。'}</span><div className="flex shrink-0 items-center gap-2">{!diagnostic&&<button type="button" onClick={()=>void load(null,sequence.current,'refresh')} disabled={loading} className="min-h-10 rounded-xl border bg-white px-4 text-sm disabled:opacity-50">{hasPage?'履歴を更新':'履歴を読み込む'}</button>}<button type="button" onClick={onClose} className="min-h-10 rounded-xl border bg-white px-4 text-sm">閉じる</button></div></footer>
  </section></ViewportModal>;
}
