import {useState} from 'react';
import {flushOfficeReadUsage,readOfficeReadUsage,type OfficeReadUsageRow} from '../lib/officeReadUsage';
import {describeReadError} from '../lib/readError';

export function OfficeReadUsageHistory({officeId,today}:{officeId:string;today:string}){
  const [day,setDay]=useState(today);
  const [result,setResult]=useState<{day:string;rows:OfficeReadUsageRow[]}|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const load=async()=>{
    setLoading(true);setError('');
    try{
      if(day===today)await flushOfficeReadUsage();
      setResult({day,rows:await readOfficeReadUsage(officeId,day)});
    }catch(reason){setError(describeReadError(reason));}finally{setLoading(false);}
  };
  const rows=result?.day===day?result.rows:null;
  return <section aria-labelledby="office-read-history" className="mb-5 rounded-xl border border-slate-200 bg-white p-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h3 id="office-read-history" className="text-sm font-semibold text-slate-800">スタッフ別の読み取り履歴</h3>
        <p className="mt-1 text-xs text-slate-600">選択中の事業所に送信済みの集計です。日付は日本時間です。</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input type="date" aria-label="読み取り履歴の日付" value={day} max={today} disabled={loading} onChange={event=>{setError('');setDay(event.target.value);}} className="min-h-10 rounded-xl border border-slate-200 px-3 text-sm"/>
        <button type="button" disabled={!day||day>today||loading} onClick={()=>void load()} className="min-h-10 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{loading?'取得中…':rows?'履歴を更新':'履歴を表示'}</button>
      </div>
    </div>
    {error&&<p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
    {rows&&rows.length===0&&<p className="mt-3 text-sm text-slate-600">この日の集計はまだありません。</p>}
    {!!rows?.length&&<div className="mt-3 overflow-x-auto">
      <table className="w-full min-w-[430px] text-left text-sm">
        <thead className="bg-slate-50"><tr>{['スタッフ','取得数の目安','要求回数','再利用','失敗'].map(label=><th key={label} scope="col" className="px-3 py-2">{label}</th>)}</tr></thead>
        <tbody>{rows.map(row=><tr key={row.uid} className="border-t border-slate-100">
          <th scope="row" className="px-3 py-2 font-medium">{row.name}</th>
          {[row.documents,row.requests,row.reused,row.failures].map((value,index)=><td key={index} className="px-3 py-2 tabular-nums">{value.toLocaleString('ja-JP')}</td>)}
        </tr>)}</tbody>
      </table>
    </div>}
  </section>;
}
