import {useMemo,useState} from 'react';
import type {ReactNode} from 'react';
import * as XLSX from 'xlsx';
import {parseProfessionalWorkbook,type ProfessionalImportOptions} from '../lib/professionalPlanImport';
import {professionalImportReviewSheets,professionalImportReviewOptions} from '../lib/professionalImportReview';
import {ViewportModal} from './ViewportModal';
import {DropdownSelect} from './ui/DropdownSelect';
import {ExcelSheetPreview} from './ExcelSheetPreview';
import {menuTriggerClass} from './ui/menuStyles';

const validMonth=(month:string)=>/^\d{4}-(0[1-9]|1[0-2])$/.test(month);
const monthLabel=(month:string)=>month.replace(/-(\d{2})$/,(_,value)=>'年'+Number(value)+'月');
const filters=[
  {value:'all',label:'すべて'}, {value:'new',label:'未登録'},
  {value:'registered',label:'登録済み'}, {value:'undated',label:'月未検出'},
] as const;
type StatusFilter=typeof filters[number]['value'];
const sheetStatus=(month:string,registeredMonths?:readonly string[])=>!validMonth(month)?'undated':!registeredMonths?'unchecked':registeredMonths.includes(month)?'registered':'new';
const statusDisplay={
  registered:{label:'登録済み',className:'bg-blue-50 text-blue-900'},
  new:{label:'未登録',className:'bg-green-50 text-green-800'},
  undated:{label:'月未検出',className:'bg-amber-50 text-amber-900'},
  unchecked:{label:'登録状況未確認',className:'bg-slate-100 text-slate-700'},
};

export function ProfessionalWorkbookReview({workbook,childId,options={},individual,onConfirm,onClose}:{workbook:XLSX.WorkBook;childId:string;options?:ProfessionalImportOptions;individual?:{fileName:string;existingControl:ReactNode;registeredMonths?:readonly string[]};onConfirm:(result:ReturnType<typeof parseProfessionalWorkbook>,options:ProfessionalImportOptions)=>void;onClose:()=>void}){
  const [detected]=useState(()=>professionalImportReviewSheets(workbook,options,!!individual));
  const [sheets,setSheets]=useState(detected),[active,setActive]=useState(()=>Math.max(0,sheets.findIndex(sheet=>sheet.enabled&&!sheet.month))),[error,setError]=useState('');
  const [filter,setFilter]=useState<StatusFilter>('all');
  const statuses=sheets.map(sheet=>sheetStatus(sheet.month,individual?.registeredMonths));
  const visible=filter==='all'?statuses.map((_,index)=>index):statuses.flatMap((status,index)=>status===filter?[index]:[]);
  const selected=sheets[active];
  const sheetName=selected?.name;
  const single=!!individual;
  const preview=useMemo(()=>{const sheet=!single&&sheetName&&workbook.Sheets[sheetName];if(!sheet)return null;const rows=XLSX.utils.sheet_to_json<unknown[]>(sheet,{header:1,raw:false,defval:''}).slice(0,120);return {rows,columns:Math.min(60,Math.max(1,...rows.map(row=>row.length))),merges:sheet['!merges']||[]};},[workbook,sheetName,single]);
  const changeMonth=(month:string)=>setSheets(previous=>previous.map((sheet,index)=>index===active?{...sheet,month}:sheet));
  const ready=sheets.some(sheet=>sheet.enabled)&&sheets.every(sheet=>!sheet.enabled||sheet.canImport&&validMonth(sheet.month));
  const confirm=()=>{try{const next=professionalImportReviewOptions(workbook,sheets);onConfirm(parseProfessionalWorkbook(workbook,childId,next),next);}catch(error){setError(error instanceof Error?error.message:'解析できませんでした。');}};
  if(individual)return <ViewportModal className="fixed inset-0 z-[10025] grid place-items-center bg-slate-900/50 p-3">
    <section role="dialog" aria-modal="true" aria-labelledby="workbook-review-title" className="flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div><h2 id="workbook-review-title" className="font-bold text-slate-800">シートの中身・登録月を確認</h2>
          <p className="break-all text-xs text-slate-500">{individual.fileName}</p></div>
        <button type="button" onClick={onClose} className="min-h-10 rounded-xl border border-slate-200 bg-white px-4 text-sm">閉じる</button>
      </header>
      <div className="min-h-0 overflow-y-auto p-4">
        {selected?<div className="grid gap-4 md:grid-cols-[minmax(12rem,1fr)_minmax(0,3fr)]">
          <div className="min-w-0 space-y-2">
            <h3 className="text-xs font-semibold text-slate-600">検出シート</h3>
            <div role="group" aria-label="登録状態で絞り込む" className="flex flex-wrap gap-1">
              {filters.map(option=><button key={option.value} type="button" aria-pressed={filter===option.value}
                className={menuTriggerClass+(filter===option.value?' border-primary bg-primary/10 text-green-800':'')}
                onClick={()=>{
                  if(option.value!=='all'&&statuses[active]!==option.value){
                    const first=statuses.indexOf(option.value);
                    if(first>=0)setActive(first);
                  }
                  setFilter(option.value);
                }}>{option.label}</button>)}
            </div>
            <ul className="max-h-56 divide-y divide-slate-200 overflow-y-auto rounded-xl border border-slate-200 md:max-h-[55dvh]">
              {!visible.length&&<li className="px-3 py-3 text-sm text-slate-600">該当するシートはありません</li>}
              {visible.map(index=>{
                const sheet=sheets[index],status=statusDisplay[statuses[index]];
                return <li key={sheet.name} className={'flex items-center '+(index===active?'bg-primary/10':'')}>
                <label className="grid min-h-11 w-11 shrink-0 place-items-center">
                  <input type="checkbox" checked={sheet.enabled} disabled={!sheet.canImport||!validMonth(sheet.month)}
                    aria-label={sheet.name+'を取り込む'} className="size-4 accent-green-700"
                    onChange={event=>{
                      const enabled=event.target.checked;
                      setSheets(previous=>previous.map((item,n)=>n===index?{...item,enabled}:item));
                      setActive(index);setError('');
                    }}/>
                </label>
                <button type="button" aria-pressed={index===active} onClick={()=>setActive(index)} className="min-h-11 min-w-0 flex-1 py-2 pr-2 text-left text-sm text-slate-800">
                  <span className="flex flex-wrap items-baseline gap-1 font-semibold">
                    {sheet.month?monthLabel(sheet.month):'登録月を指定'}
                    <span className={'rounded-md px-1.5 py-0.5 text-xs font-semibold '+status.className}>{status.label}</span>
                  </span>
                  <span className="block break-words text-xs text-slate-600">{sheet.name} · {sheet.kind}{sheet.hidden?' · Excelでは非表示':''}</span>
                  {sheet.month&&sheet.month!==detected[index].month&&<span className="block text-xs text-slate-600">{detected[index].month?'検出 '+monthLabel(detected[index].month):'登録月を手入力'}</span>}
                </button>
              </li>;})}
            </ul>
          </div>
          {visible.includes(active)&&<div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
              <label className={'flex flex-wrap items-center gap-2 '+(selected.month?'':'font-semibold text-amber-800')}>
                {selected.month?'登録月':'登録月を指定'}
                <input aria-label="登録月" type="month" value={selected.month} disabled={!selected.canImport||(selected.kind==='利用時間'&&!!selected.startDate)}
                  onChange={event=>{
                    const month=event.target.value;
                    setSheets(previous=>previous.map((sheet,index)=>index===active?{...sheet,month,enabled:validMonth(month)&&sheet.enabled}:sheet));
                    const status=sheetStatus(month,individual.registeredMonths);
                    if(filter!=='all')setFilter(status==='unchecked'?'all':status);
                    setError('');
                  }} className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-slate-800 disabled:opacity-60"/>
              </label>
              {individual.existingControl}
              {selected.startDate&&<span className="text-xs text-slate-500">元の開始日 {selected.startDate}</span>}
            </div>
            {selected.kind==='利用時間'&&!selected.startDate&&<p className="text-xs text-amber-800">
              {validMonth(selected.month)?'開始日 '+selected.month+'-01':'開始日を読み取れません。登録月の1日を開始日にします。'}
            </p>}
            {selected.warning&&(!!detected[active].month||!selected.canImport)&&<p className="text-xs text-amber-800">{selected.warning}</p>}
            <ExcelSheetPreview key={selected.name} sheet={workbook.Sheets[selected.name]} name={selected.name}/>
          </div>}
        </div>:<p className="text-sm text-amber-800">確認できる計画書・利用時間シートがありません。</p>}
        {error&&<p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 p-4">
        <span className="text-sm text-slate-600">選択 {sheets.filter(sheet=>sheet.enabled).length}枚</span>
        <button type="button" disabled={!ready} onClick={confirm} className="min-h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white disabled:opacity-40">登録を確認</button>
      </footer>
    </section>
  </ViewportModal>;
  return <ViewportModal className="fixed inset-0 z-[10025] flex items-center justify-center bg-slate-900/50 p-3"><section role="dialog" aria-modal="true" aria-labelledby="workbook-review-title" className="flex max-h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
    <header className="flex items-center justify-between gap-3 border-b p-4"><h2 id="workbook-review-title" className="font-bold">シートの中身・登録月を確認</h2><button type="button" onClick={onClose} className="min-h-10 rounded-xl border px-4 text-sm">閉じる</button></header>
    <div className="min-h-0 space-y-4 overflow-y-auto p-4"><p className="text-sm text-slate-600">取り込むシートにチェックを付けてください。開始日から登録月を候補表示します。中身を見て変更でき、選択したシートだけを登録します。まだ保存はしません。</p>
      {sheets.length?<><DropdownSelect label="確認するシート" value={String(active)} showSelectedLabel onChange={value=>setActive(Number(value))} options={sheets.map((sheet,index)=>({value:String(index),label:sheet.name+'（'+sheet.kind+'）'+(sheet.hidden?'・Excelでは非表示':'')+(sheet.enabled&&!sheet.month?'・年月未選択':'')}))}/>
      {selected&&<div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm"><label className="flex items-center gap-2"><input type="checkbox" checked={selected.enabled} disabled={!selected.canImport} onChange={event=>setSheets(previous=>previous.map((sheet,index)=>index===active?{...sheet,enabled:event.target.checked}:sheet))}/>このシートを取り込む</label><label className="flex items-center gap-2">登録月<input aria-label="登録月" type="month" value={selected.month} disabled={!selected.enabled||selected.kind==='利用時間'} onChange={event=>changeMonth(event.target.value)} className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 disabled:opacity-60"/></label><span className="text-slate-600">元の開始日：{selected.startDate||'判定できません'}</span>{selected.hidden&&<p className="w-full text-slate-600">このシートはExcelでは非表示になっています。</p>}{selected.warning&&<p className="w-full text-amber-700">{selected.warning}</p>}</div>}
      {preview&&<div className="max-h-[48dvh] overflow-auto rounded-xl border border-slate-200"><table aria-label="Excelシートのプレビュー" className="table-fixed border-collapse text-xs" style={{width:Math.max(900,preview.columns*42)}}><tbody>{preview.rows.map((row,r)=><tr key={r}>{Array.from({length:preview.columns},(_,c)=>{
        const merge=preview.merges.find(range=>r>=range.s.r&&r<=range.e.r&&c>=range.s.c&&c<=range.e.c);
        if(merge&&(r!==merge.s.r||c!==merge.s.c))return null;
        return <td key={c} colSpan={merge?Math.min(preview.columns-1,merge.e.c)-c+1:1} rowSpan={merge?Math.min(preview.rows.length-1,merge.e.r)-r+1:1} className="h-6 whitespace-pre-wrap break-words border border-slate-200 p-1 align-top">{String(row[c]??'')}</td>;
      })}</tr>)}</tbody></table></div>}
      <p className="text-xs text-slate-500">プレビューは先頭120行・60列まで表示します。登録月の変更で元の開始日やExcelの内容は変更しません。</p><ul className="space-y-1 text-xs text-slate-600">{sheets.map((sheet,index)=><li key={sheet.name} className="flex items-center gap-2"><input aria-label={sheet.name+'を取り込む'} type="checkbox" disabled={!sheet.canImport} checked={sheet.enabled} onChange={event=>setSheets(previous=>previous.map((item,n)=>n===index?{...item,enabled:event.target.checked}:item))}/><button type="button" onClick={()=>setActive(index)} className="min-h-8 text-left hover:text-primary">{sheet.enabled?'✓':'—'} {sheet.name}（{sheet.kind}）{sheet.hidden?'・Excelでは非表示':''} → {sheet.enabled?sheet.month||'登録月を選択してください':'取り込まない'}</button></li>)}</ul></>:<p className="text-sm text-amber-700">確認できる計画書・利用時間シートがありません。</p>}
      {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
    </div><footer className="flex justify-end gap-3 border-t p-4"><button type="button" onClick={onClose} className="min-h-10 rounded-xl border px-4 text-sm">キャンセル</button><button type="button" disabled={!ready} onClick={confirm} className="min-h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white disabled:opacity-40">この登録月で解析する</button></footer>
  </section></ViewportModal>;
}
