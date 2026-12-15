import {useEffect, useMemo, useRef, useState} from 'react';
import type {ChangeEvent} from 'react';
import {FileSpreadsheet, X} from 'lucide-react';
import * as XLSX from 'xlsx';
import {useDocumentAccess} from './DocumentAccessBoundary';
import {ViewportModal} from './ViewportModal';
import {ExcelSheetPreview} from './ExcelSheetPreview';
import {DropdownSelect} from './ui/DropdownSelect';
import {menuTriggerClass} from './ui/menuStyles';
import {importTransferRecords} from '../lib/documentTransfer';
import {implementationMonthRecordIds, implementationTransferScope, loadImplementationImportMonth, readImplementationSheets, reviewImplementationSheet, validImportMonth} from '../lib/implementationWorkbookImport';
import type {ImplementationImportScope, ImplementationSheet} from '../lib/implementationWorkbookImport';

type SheetChoice = ImplementationSheet & {month:string; selected:boolean; overwrite:boolean};
type ReviewedSheet = Awaited<ReturnType<typeof reviewImplementationSheet>> & {name:string; overwrite:boolean};
type Props = {
  context:ImplementationImportScope;
  beforeReview:()=>Promise<void>;
  assertScope:()=>void;
  onClose:(saved:boolean)=>void;
};

const existingActions = [{value:'keep',label:'既存を残す'}, {value:'overwrite',label:'上書きする'}] as const;
const message = (error:unknown) => error instanceof Error ? error.message : 'Excelを確認できませんでした。';
const monthLabel = (month:string) => month ? month.replace(/-(\d{2})$/, (_,value) => '年'+Number(value)+'月') : '月未検出';

export function ImplementationWorkbookImport({context,beforeReview,assertScope,onClose}:Props) {
  const access = useDocumentAccess();
  const [fileName,setFileName] = useState('');
  const [sheets,setSheets] = useState<SheetChoice[]>([]);
  const [active,setActive] = useState(0);
  const [includeGoals,setIncludeGoals] = useState(false);
  const [existing,setExisting] = useState<Record<string,boolean>>({});
  const [review,setReview] = useState<ReviewedSheet[] | null>(null);
  const [completed,setCompleted] = useState<string[]>([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const running = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const choice = sheets[active];
  const month = choice?.month || '';
  const exists = existing[month];
  const selected = sheets.filter(sheet=>sheet.selected);
  const repeatedMonth = new Set(selected.map(sheet=>sheet.month)).size < selected.length;
  const {officeId,child} = context;
  const activeScope = useMemo(()=>implementationTransferScope({officeId,child},month),[officeId,child,month]);

  useEffect(()=>{
    if (!validImportMonth(month) || exists!==undefined || review || busy || completed.includes(month)) return;
    let cancelled = false;
    void loadImplementationImportMonth(activeScope).then(records=>{
      if (!cancelled) setExisting(previous=>({...previous,[month]:records.length>0}));
    },error=>{
      if (!cancelled) setError(message(error));
    });
    return ()=>{cancelled=true;};
  },[activeScope,busy,completed,exists,month,review]);

  async function run(work:()=>Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try { await work(); }
    catch (error) { setError(message(error)); }
    finally { running.current=false; setBusy(false); }
  }

  function updateChoice(index:number,update:Partial<SheetChoice>) {
    setSheets(previous=>previous.map((sheet,i)=>i===index?{...sheet,...update}:sheet));
    setError('');
  }

  function loadFile(event:ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    void run(async()=>{
      const workbook = XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:true});
      const entries = readImplementationSheets(workbook).map(sheet=>({...sheet,month:sheet.detected,selected:false,overwrite:false}));
      if (!entries.length) throw new Error('確認できるシートがありません。');
      setFileName(file.name);
      setReview(null);
      setSheets(entries);
      setActive(Math.max(0,entries.findIndex(sheet=>sheet.hasRecords)));
    });
  }

  function prepareReview() {
    void run(async()=>{
      if (!selected.length || repeatedMonth) return;
      assertScope();
      await beforeReview();
      const results:ReviewedSheet[] = [];
      for (const sheet of selected) {
        assertScope();
        const checked = await reviewImplementationSheet(sheet,sheet.month,context,includeGoals);
        setExisting(previous=>({...previous,[sheet.month]:checked.existing}));
        results.push({...checked,name:sheet.name,overwrite:sheet.overwrite});
      }
      setReview(results);
    });
  }

  const skipped = (sheet:ReviewedSheet) => sheet.existing && !sheet.overwrite;
  const targets = review?.filter(sheet=>!skipped(sheet)) || [];

  function save() {
    void run(async()=>{
      const savedMonths:string[] = [];
      const remaining = new Set(targets.map(sheet=>sheet.scope.month));
      try {
        for (const sheet of targets) {
          assertScope();
          const current = await loadImplementationImportMonth(sheet.scope);
          if (implementationMonthRecordIds(current)!==sheet.recordIds) {
            throw new Error(monthLabel(sheet.scope.month)+'の登録状況が変わりました。登録内容を再確認してください。');
          }
          const result = await access.track(importTransferRecords(sheet.rows.map(row=>row.record),sheet.scope,sheet.overwrite,undefined,
            async transaction=>{assertScope(); await access.verify(transaction);},'Excelインポート'));
          if (result.saved) savedMonths.push(sheet.scope.month);
          remaining.delete(sheet.scope.month);
        }
      } finally {
        setReview(null);
        if (savedMonths.length) {
          setCompleted(previous=>[...previous,...savedMonths]);
          setExisting(previous=>({...previous,...Object.fromEntries(savedMonths.map(month=>[month,true]))}));
          setSheets(previous=>previous.map(sheet=>remaining.has(sheet.month)?{...sheet,overwrite:false}:{...sheet,selected:false,overwrite:false}));
        }
      }
    });
  }

  return <ViewportModal className="fixed inset-0 z-[10020] grid place-items-center bg-slate-900/60 p-3 sm:p-4">
    <section role="dialog" aria-modal="true" aria-labelledby="implementation-workbook-title" className="flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-5">
        <div><h2 id="implementation-workbook-title" className="flex items-center gap-2 font-bold text-slate-800"><FileSpreadsheet size={18}/> Excelインポート</h2>
          <p className="break-all text-xs text-slate-500">{context.child.fullName}{fileName?' ／ '+fileName:''}</p></div>
        <button type="button" aria-label="閉じる" disabled={busy} onClick={()=>onClose(!!completed.length)} className="grid size-10 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 disabled:opacity-40"><X size={20}/></button>
      </header>
      <input ref={fileInput} type="file" accept=".xlsx,.xls,.xlsm" onChange={loadFile} className="hidden"/>
      <div className="min-h-0 overflow-y-auto p-4 sm:p-5">
        {!choice && <button type="button" disabled={busy} className={menuTriggerClass} onClick={()=>fileInput.current?.click()}>Excelファイルを選択</button>}
        {choice && !review && <div className="grid gap-4 md:grid-cols-[minmax(12rem,1fr)_minmax(0,3fr)]">
          <div className="min-w-0 space-y-2">
            <p className="text-xs font-semibold text-slate-600">検出シート</p>
            <ul className="max-h-56 divide-y divide-slate-200 overflow-y-auto rounded-xl border border-slate-200 md:max-h-[55dvh]">
              {sheets.map((sheet,index)=><li key={sheet.name} className={'flex items-center '+(index===active?'bg-primary/10':'')}>
                <label className="grid min-h-11 w-11 shrink-0 place-items-center">
                  <input type="checkbox" aria-label={sheet.name+'を取り込む'} checked={sheet.selected}
                    disabled={busy || !validImportMonth(sheet.month) || !sheet.hasRecords || completed.includes(sheet.month)}
                    onChange={event=>updateChoice(index,{selected:event.target.checked})} className="size-4 accent-green-700"/>
                </label>
                <button type="button" aria-pressed={index===active} disabled={busy} onClick={()=>setActive(index)} className="min-h-11 min-w-0 flex-1 py-2 pr-2 text-left text-sm text-slate-800">
                  <span className={'block font-semibold '+(sheet.detected?'':'text-amber-800')}>{monthLabel(sheet.detected)}</span>
                  <span className="block break-words text-xs text-slate-600">{sheet.name}{sheet.hidden?' · Excelでは非表示':''}</span>
                  {completed.includes(sheet.month)?<span className="text-xs text-green-800">登録完了</span>:existing[sheet.month]&&<span className="text-xs text-amber-800">登録済</span>}
                </button>
              </li>)}
            </ul>
            <button type="button" disabled={busy || !!completed.length} className={menuTriggerClass} onClick={()=>fileInput.current?.click()}>ファイルを変更</button>
          </div>
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-800">
              <label className={'flex flex-wrap items-center gap-2 '+(month?'':'font-semibold text-amber-800')}>
                {month?'登録月':'登録月を指定'}
                <input type="month" value={month} disabled={busy || completed.includes(month)}
                  onChange={event=>updateChoice(active,{month:event.target.value,selected:false,overwrite:false})}
                  className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-slate-800"/>
              </label>
              {exists && !completed.includes(month) && !busy && <DropdownSelect label="登録済みデータの扱い" value={choice.overwrite?'overwrite':'keep'} showSelectedLabel
                options={existingActions} onChange={value=>updateChoice(active,{overwrite:value==='overwrite'})}/>}
              {!choice.hasRecords&&<span className="text-xs text-slate-500">取込対象の記録なし</span>}
            </div>
            <ExcelSheetPreview key={choice.name} sheet={choice.sheet} name={choice.name}/>
          </div>
        </div>}
        {review && <div className="space-y-2">
          <h3 className="font-semibold text-slate-800">登録内容</h3>
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
            {review.map(sheet=><li key={sheet.name} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
              <span>{monthLabel(sheet.scope.month)} <span className="text-xs text-slate-500">{sheet.name}</span></span>
              <span className={sheet.existing?'font-semibold text-amber-800':'text-slate-700'}>{skipped(sheet)?'既存を残す':(sheet.existing?'上書きを許可':'新規')+' · '+sheet.rows.length+'件'}</span>
            </li>)}
          </ul>
        </div>}
        {busy && <p role="status" className="mt-3 text-sm text-slate-600">処理中…</p>}
        {!!completed.length && <p role="status" className="mt-3 text-sm font-semibold text-green-800">登録完了　{completed.map(monthLabel).join('、')}</p>}
        {(error || repeatedMonth) && <p role="alert" className="mt-3 text-sm text-rose-700">{error || '同じ登録月のシートは1枚だけ選んでください。'}</p>}
      </div>
      {choice && <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 sm:px-5">
        {review ? <button type="button" className={menuTriggerClass} disabled={busy} onClick={()=>setReview(null)}>戻る</button>
          : <span className="text-sm text-slate-600">選択 {selected.length}枚</span>}
        {!review && sheets.some(sheet=>sheet.hasRecords&&sheet.hasGoals) && <label className="flex min-h-10 items-center gap-2 text-sm">
          <input type="checkbox" checked={includeGoals} disabled={busy} className="size-4 accent-green-700"
            onChange={event=>setIncludeGoals(event.target.checked)}/>支援目標も取り込む
        </label>}
        <button type="button" disabled={busy || !access.writable || (review?!targets.length:!selected.length || repeatedMonth)}
          onClick={review?save:prepareReview} className="min-h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white disabled:opacity-40">{review?'登録する':'登録を確認'}</button>
      </footer>}
    </section>
  </ViewportModal>;
}
