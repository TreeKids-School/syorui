import {useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import {DropdownPanel} from './ui/DropdownPanel';
import {tableReadTotals} from '../lib/tableReadUsage';
import type {TableReadUsage as Usage} from '../lib/tableReadUsage';
export function TableReadUsage({report,loading}:{report:Usage|null;loading:boolean}){
  const [slot,setSlot]=useState<HTMLElement|null>(null);
  useEffect(()=>{setSlot(document.getElementById('summary-read-usage-slot'));},[]);
  if(!slot)return null;
  if(!report)return loading?createPortal(<p role="status" className="text-[10px] leading-3 text-slate-400">表の読み取りを計測中…</p>,slot):null;
  const totals=tableReadTotals(report);
  return createPortal(<div className="flex min-w-0 justify-end print:hidden"><DropdownPanel label="今回の表の読み取り" preferredHeight={480} variant="caption" triggerContent={<span className="truncate whitespace-nowrap text-[10px] leading-3 text-slate-400">{loading?'表の読み取りを計測中…':'今回の表：読み取りの目安 '+totals.serverReads.toLocaleString()+'件'+(totals.failures?'（一部取得失敗）':'')}</span>}>
    <div className="space-y-3 p-3 text-sm text-slate-700"><p>{new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(report.finishedAt)}　{report.month}分</p>
      <p className="font-semibold">サーバー読み取りの目安：{totals.serverReads.toLocaleString()}件</p>
      <dl className="space-y-2">{report.groups.map(group=><div key={group.label} className="flex justify-between gap-3 border-b border-slate-100 pb-2"><dt>{group.label}</dt><dd className="whitespace-nowrap">{group.serverReads.toLocaleString()}件</dd></div>)}</dl>
      <p className="text-xs text-slate-500">キャッシュ等の再利用：{totals.reuses}回（{totals.cacheDocuments.toLocaleString()}文書）</p>
      <p className="text-xs leading-relaxed text-slate-500">同期時の差分とキャッシュ再利用の目安です。初回・キャッシュ消失・長時間切断後は全件取得になる場合があります。起動・通知・ほかの画面や端末は含みません。空の検索や変更なしの確認は最低1件として計算し、インデックス・再試行などを含む請求件数とは一致しない場合があります。</p>
      {totals.failures>0&&<p role="alert" className="text-xs text-rose-600">{totals.failures}回の取得に失敗したため、不完全な計測です。</p>}
    </div>
  </DropdownPanel></div>,slot);
}
