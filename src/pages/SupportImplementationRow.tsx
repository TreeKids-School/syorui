import {SUPPORT_CONTENT_OPTIONS,orderedSupportContent} from '../lib/supportContentOptions';
import {ReviewTextArea} from '../components/DocumentReview';
import {buildSingleDayTreeCommunicationCopy} from '../lib/treeCommunicationCopy';
import React, { useId, useRef, useEffect, useState } from 'react';
import { 
  Archive, Trash2, 
  ArchiveRestore, 
  Check, 
  Pencil,
  ExternalLink,
  ClipboardPaste,
  X
} from 'lucide-react';
import type { DailyReport } from '../types/supportPlan';



export const SupportImplementationRow = React.memo(({ 
  row, idx, supportGoals, isEditingDate, onEditDate, onFinishEditDate,
  updateRowDate, toggleSupportContent, updateRowContent, onReadNewsletter, treeLoading, archiveRow, onDeleteRow, newsletters,
  isSelectionMode, isSelected, onToggleSelect, isRecentlyImported, planCell
}: {
  row: DailyReport;
  supportGoals: string;
  idx: number;
  isEditingDate: boolean;
  onEditDate: () => void;
  onFinishEditDate: () => void;
  updateRowDate: (idx: number, date:string) => boolean;
  toggleSupportContent: (idx: number, content: string) => void;
  updateRowContent: (idx: number, field: keyof DailyReport['content'], val: any) => void;
  onReadNewsletter: (row:DailyReport)=>Promise<string>;
  treeLoading:boolean;
  archiveRow: (idx: number) => void;
  onDeleteRow: (idx: number) => void;
  newsletters: Record<string, string>;
  isSelectionMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: () => void;
  onSingleAiConvert: (idx: number) => void;
  isRecentlyImported?: boolean;
  planCell?: {diaryPlans?:(onPreview:(text:string|null)=>void)=>React.ReactNode;text:string;status?:string;disabled:boolean;canSave:boolean;onFocus:()=>void;onChange:(text:string)=>void;onSave:()=>void};
}) => {
  const [diaryPreview,setDiaryPreview]=useState<string|null>(null);
  useEffect(()=>setDiaryPreview(null),[row.localKey,row.date]);
  const [openTreeDate,setOpenTreeDate]=useState('');
  const [readingTree,setReadingTree]=useState(false);
  const treeButton=useRef<HTMLButtonElement>(null);
  const treePanelId=useId();
  const treeOpen=openTreeDate===row.date&&Object.hasOwn(newsletters,row.date);
  const closeRowTree=()=>{
    setOpenTreeDate('');
    treeButton.current?.focus();
  };
  const showRowTree=async()=>{
    if(Object.hasOwn(newsletters,row.date)){setOpenTreeDate(row.date);return;}
    setReadingTree(true);
    try{await onReadNewsletter(row);setOpenTreeDate(row.date);}catch{/* The parent shows the read error. */}
    finally{setReadingTree(false);}
  };
  const [dateMonth,setDateMonth]=useState('');
  const [dateDay,setDateDay]=useState('');
  useEffect(()=>{if(isEditingDate){setDateMonth(row.date.match(/(\d+)月/)?.[1]||'');setDateDay(row.date.match(/(\d+)日/)?.[1]||'');}},[isEditingDate,row.date]);
  // textareaの上でスクロール（ホイール）したときに、親のメインコンテナをスクロールさせるヘルパー
  const handleTextAreaWheel = (e: React.WheelEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    // 内部スクロールが不要な場合（自動リサイズされているため常に不要）
    if (el.scrollHeight <= el.clientHeight) {
      const container = el.closest('.overflow-y-auto');
      if (container) {
        container.scrollTop += e.deltaY;
      }
    }
  };

  const copyingSource=useRef(false);
  const handleOpenGemini = async () => {
    if(copyingSource.current)return;copyingSource.current=true;
    try{
    const textToCopy = newsletters[row.date]||'';
    if (!textToCopy.trim()) {
      alert('コピーするツリー通信がありません。');
      return;
    }
    
    // クリップボードにコピー
    await navigator.clipboard.writeText(buildSingleDayTreeCommunicationCopy(row.planMonth,row.date,textToCopy,supportGoals))
      .then(() => {
        // コピー成功時に専用のGemini URLを新しいタブで開く
        window.open('https://gemini.google.com/gem/673e06b69513', '_blank');
      })
      .catch(err => {
        console.error('クリップボードへのコピーに失敗しました', err);
        alert('クリップボードへのコピーに失敗しました。お使いのブラウザの設定をご確認ください。');
      });
    }catch(error){alert(error instanceof Error?error.message:'ツリー通信を取得できませんでした。');}finally{copyingSource.current=false;}
  };

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) {
        alert('クリップボードが空です。');
        return;
      }
      updateRowContent(idx, 'resultInfo', text);
      if (row.content.isVerified) updateRowContent(idx, 'isVerified', false);
    } catch (err) {
      console.error('クリップボードの読み取りに失敗しました', err);
      alert('クリップボードを読み取れませんでした。ブラウザの権限ポップアップで「許可」を押してください。');
    }
  };

  return (
    <div
      data-support-record
      data-support-date={row.date}
      data-archived={row.archived?'true':'false'}
      data-result-verified={row.content.isVerified?'true':'false'}
      data-support-chosen={row.content.supportContent?.length?'true':'false'}
      data-future-filled={row.content.futurePlan?.trim()?'true':'false'}
      className={`border-b border-slate-300 ${row.archived ? 'opacity-40 bg-slate-100 print:hidden' : 'print:table-row'}
      flex flex-col gap-4 p-4 md:table-row md:p-0 print:p-0 relative transition-colors duration-200 ${
        isSelected 
          ? 'bg-primary/5 border-l-4 border-l-primary' 
          : isRecentlyImported 
            ? 'bg-emerald-50/40 md:bg-emerald-50/20 border-l-4 border-l-emerald-500 shadow-2xs' 
            : ''
      }`}
      style={{ touchAction: 'pan-y' }}
    >
      
      <button type="button" onClick={()=>onDeleteRow(idx)} aria-label={`${row.date}の行を削除`} className="absolute right-3 top-3 rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 md:hidden print:hidden"><Trash2 size={16}/></button>

      {/* 選択チェックボックス */}
      {isSelectionMode && (
        <div className="p-0 md:p-4 border-r border-slate-300 w-full md:w-[50px] flex items-center justify-center md:table-cell print:hidden bg-primary/5">
          <input 
            type="checkbox" 
            checked={isSelected} 
            onChange={onToggleSelect}
            className="w-6 h-6 md:w-5 md:h-5 rounded-lg border-2 border-primary text-primary focus:ring-primary transition-all cursor-pointer"
          />
        </div>
      )}

      {/* モバイル用アクションボタン */}
      <div className="absolute top-4 right-4 md:hidden print:hidden z-10 flex items-center gap-2">
        <button onClick={() => archiveRow(idx)} className="text-slate-400 p-2 bg-white rounded-full shadow-sm border border-slate-100">
          {row.archived ? <ArchiveRestore size={18} /> : <Archive size={18} />}
        </button>
      </div>

      {/* 日付 */}
      <div
        className={`p-0 md:p-2 border-r border-slate-300 w-full md:w-[70px] ${
          isRecentlyImported ? 'bg-emerald-50/50 md:bg-emerald-50/30' : 'bg-slate-50/50 md:bg-transparent'
        } rounded-xl md:rounded-none print:rounded-none flex flex-col md:table-cell print:table-cell`}
        style={{ touchAction: 'pan-y' }}
      >
        <div className="md:hidden print:hidden text-[11px] font-bold text-slate-500 bg-slate-200/50 px-3 py-1.5 border-b border-slate-200">日付</div>
        <div className="p-3 md:p-0">
          {isEditingDate ? (
            <div className="flex flex-col items-center gap-2">
              <div className="flex items-center gap-1 justify-center">
                <input
                  type="number"
                  className="w-12 h-10 text-center font-bold outline-none bg-white border border-slate-300 rounded-lg text-lg"
                  style={{ touchAction: 'pan-y' }}
                  value={dateMonth}
                  onChange={e => setDateMonth(e.target.value)}
                />
                <span className="text-slate-400 font-bold">/</span>
                <input
                  type="number"
                  className="w-12 h-10 text-center font-bold outline-none bg-white border border-slate-300 rounded-lg text-lg"
                  style={{ touchAction: 'pan-y' }}
                  value={dateDay}
                  onChange={e => setDateDay(e.target.value)}
                />
              </div>
              <button
                onClick={()=>{if(updateRowDate(idx,dateMonth+'月'+dateDay+'日'))onFinishEditDate();}}
                className="flex items-center gap-2 text-xs text-primary font-bold bg-primary/10 hover:bg-primary/20 rounded-full px-4 py-1.5"
              >
                <Check size={14} /> 完了
              </button>
              <button type="button" onClick={onFinishEditDate} className="text-xs text-slate-500 px-3 py-2">キャンセル</button>
            </div>
          ) : (
            <div className="flex flex-col items-center md:items-start gap-1 group">
              <div className="flex items-center gap-1 flex-wrap justify-center md:justify-start">
                <span className="font-bold text-lg md:text-sm print:text-[20px] text-slate-800">
                  {row.date || '─'}
                </span>
                {isRecentlyImported && (
                  <span className="text-[9px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300 px-1 py-0.2 rounded-full shadow-2xs print:hidden whitespace-nowrap">
                    📥 反映
                  </span>
                )}
              </div>
              {!row.archived && (
                <button
                  onClick={onEditDate}
                  className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-primary md:opacity-0 md:group-hover:opacity-100 transition-opacity bg-white px-3 py-1 rounded-full border border-slate-100 shadow-sm md:shadow-none md:border-0 md:bg-transparent print:hidden"
                >
                  <Pencil size={12} /> 編集
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ツリー通信 */}
      <div
        className={`scroll-mt-28 p-0 md:p-3 border-r border-slate-300 align-top w-full flex flex-col md:table-cell bg-white border-2 border-primary/20 md:border-0 md:bg-primary/5 rounded-xl md:rounded-none print:hidden ${treeOpen?'md:w-[280px] md:min-w-[280px]':'md:w-[150px] md:min-w-[150px]'}`}
        style={{ touchAction: 'pan-y' }}
      >
        
        <div className="md:hidden print:hidden text-[11px] font-bold text-primary bg-primary/5 px-3 py-1.5 border-b border-primary/10">ツリー通信</div>
        
        <div className="p-4 md:p-0">
          <button ref={treeButton} type="button" onClick={()=>treeOpen?closeRowTree():void showRowTree()} disabled={!row.date||readingTree||(!treeOpen&&treeLoading)}
            aria-expanded={treeOpen} aria-controls={treeOpen?treePanelId:undefined} aria-label={row.date+'のツリー通信を'+(treeOpen?'閉じる':Object.hasOwn(newsletters,row.date)?'表示':'読む')}
            className="min-h-10 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 text-sm font-semibold text-primary hover:bg-primary/5 disabled:opacity-50">
            {readingTree?'読込中…':treeOpen?'通信を閉じる':Object.hasOwn(newsletters,row.date)?'通信を表示':'ツリー通信を読む'}
          </button>
          {treeOpen&&<section id={treePanelId} aria-label={row.date+'のツリー通信'} className="mt-2 rounded-xl border border-primary/20 bg-primary/5 print:hidden">
            <header className="flex items-center justify-between gap-2 border-b border-primary/15 pl-3 pr-1">
              <h3 className="text-sm font-semibold text-slate-800">{row.date}のツリー通信</h3>
              <button type="button" onClick={closeRowTree} aria-label="本文欄を閉じる" className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-white"><X size={17}/></button>
            </header>
            <div tabIndex={0} className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words px-3 py-2 text-sm leading-6 text-slate-700">{newsletters[row.date]||'ツリー通信はありません。'}</div>
          </section>}

        </div>
      </div>

      {/* 療育内容 */}
      <div
        data-support-field="supportContent"
        className="scroll-mt-28 p-0 md:p-1 border-r border-slate-300 align-top w-full md:w-[170px] bg-slate-50/50 md:bg-transparent rounded-xl md:rounded-none print:rounded-none flex flex-col md:table-cell print:table-cell"
        style={{ touchAction: 'pan-y' }}
      >
        <div className="md:hidden print:hidden text-[11px] font-bold text-slate-500 bg-slate-200/50 px-3 py-1.5 border-b border-slate-200">療育内容</div>
        <div className="p-3 md:p-1 flex flex-col gap-2 print:hidden">
          <div className="flex flex-wrap md:flex-col gap-1.5">
            {SUPPORT_CONTENT_OPTIONS.map((opt: string) => {
              const sel = row.content.supportContent?.includes(opt);
              return (
                <button
                  key={opt}
                  onClick={() => toggleSupportContent(idx, opt)}
                  className={`text-[10px] text-left px-3 py-2 md:py-1 rounded-lg transition-colors flex-1 md:flex-none whitespace-nowrap md:whitespace-normal border ${
                    sel
                      ? 'bg-primary text-white font-bold border-primary shadow-sm'
                      : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50 md:bg-slate-100 md:border-0'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        </div>
        <div className="hidden print:flex flex-col gap-0.5 p-1">
          {orderedSupportContent(row.content.supportContent || []).map((opt: string) => (
            <div key={opt} className="print:text-[15px] print:text-black print:leading-snug font-medium border-l-2 border-primary print:border-l-0 pl-1 print:pl-0">
              {opt}
            </div>
          ))}
        </div>
      </div>

      {/* 療育を行った結果 */}
      <div
        data-support-field="resultInfo"
        className={`p-0 md:p-3 border-r border-slate-300 relative group/result w-full transition-colors duration-300 rounded-xl md:rounded-none print:rounded-none flex flex-col md:table-cell print:table-cell
          ${row.content.isVerified ? 'bg-emerald-50/50' : 'bg-slate-50/30 md:bg-transparent border border-slate-200 md:border-0 shadow-sm md:shadow-none'}`}
        style={{ touchAction: 'pan-y' }}
      >
        
        <div className="md:hidden print:hidden text-[11px] font-bold text-slate-500 bg-slate-200/50 px-3 py-1.5 border-b border-slate-200">療育を行った結果</div>
        
        <div className="p-4 md:p-1">
          <ReviewTextArea reviewField={'days:'+(row.id||row.localKey||row.date)+':resultInfo'}
            autoSize
            className="w-full text-sm md:text-sm min-h-[80px] md:min-h-[100px] outline-none bg-transparent resize-none print:hidden pb-10 overflow-y-hidden leading-relaxed"
            style={{ touchAction: 'pan-y' }}
            value={row.content.resultInfo}
            placeholder="結果を入力してください..."
            onWheel={handleTextAreaWheel}
            onChange={e => {
              updateRowContent(idx, 'resultInfo', e.target.value);
              if (row.content.isVerified) updateRowContent(idx, 'isVerified', false);
            }}
          />
          <div className="absolute bottom-3 left-4 md:bottom-1 md:left-2 flex items-center gap-2 print:hidden">
            {row.content.externalInfo?.trim() && (
              <>
                <button
                  onClick={handleOpenGemini}
                  disabled={!newsletters[row.date]?.trim()}
                  className="flex items-center gap-1 px-4 py-1.5 md:px-2 md:py-0.5 rounded-full text-xs md:text-[10px] font-bold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 transition-all shadow-md md:shadow-sm disabled:opacity-50"
                  title={newsletters[row.date]?.trim()?'文章をコピーしてGeminiを開く':'先にツリー通信を読み込んでください'}
                >
                  <ExternalLink size={12} className="text-blue-600" />
                  <span>①Geminiを開く</span>
                </button>
                <button
                  onClick={handlePasteFromClipboard}
                  className="flex items-center gap-1 px-4 py-1.5 md:px-2 md:py-0.5 rounded-full text-xs md:text-[10px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 transition-all shadow-md md:shadow-sm"
                  title="クリップボードのテキストを貼り付ける"
                >
                  <ClipboardPaste size={12} className="text-amber-600" />
                  <span>②貼り付ける</span>
                </button>
              </>
            )}
            <button
              onClick={() => updateRowContent(idx, 'isVerified', !row.content.isVerified)}
              className={`flex items-center gap-1.5 px-4 py-1.5 md:px-2 md:py-0.5 rounded-full text-xs md:text-[10px] font-bold transition-all duration-200 shadow-md md:shadow-sm ${
                row.content.isVerified
                  ? 'bg-emerald-500 text-white'
                  : 'bg-white text-slate-400 hover:bg-slate-200 border border-slate-200 md:border-0'
              }`}
            >
              {row.content.isVerified ? <Check size={14} /> : null}
              <span>{row.content.isVerified ? '③済み' : '③確認'}</span>
            </button>
          </div>
          <div className={`absolute bottom-3 right-4 md:bottom-1 md:right-2 text-[10px] md:text-[8px] font-bold transition-all duration-200 print:hidden pointer-events-none
            ${(row.content.resultInfo?.length || 0) > 140
              ? 'text-red-500 opacity-100'
              : 'text-slate-400 opacity-0 group-focus-within/result:opacity-100'}`}>
            {(row.content.resultInfo?.length || 0)}/140
          </div>
          <div className="hidden print:block print:text-[18px] print:leading-snug whitespace-pre-wrap break-words">{row.content.resultInfo}</div>
        </div>
      </div>

      {/* 今後の予定 */}
      <div
        data-support-field="futurePlan"
        className="scroll-mt-28 p-0 md:p-3 border-r border-slate-300 relative group/plan w-full rounded-xl md:rounded-none print:rounded-none bg-slate-50/30 md:bg-transparent border border-slate-200 md:border-0 shadow-sm md:shadow-none flex flex-col md:table-cell print:table-cell"
        style={{ touchAction: 'pan-y' }}
      >
        <div className="md:hidden print:hidden text-[11px] font-bold text-slate-500 bg-slate-200/50 px-3 py-1.5 border-b border-slate-200">今後の予定</div>
        <div className="p-4 md:p-1">
          <ReviewTextArea reviewField={'days:'+(row.id||row.localKey||row.date)+':futurePlan'}
            autoSize
            className="w-full text-sm md:text-sm min-h-[60px] md:min-h-[80px] outline-none bg-transparent resize-none print:hidden pb-20 overflow-y-hidden leading-relaxed"
            style={{ touchAction: 'pan-y' }}
            value={diaryPreview??planCell?.text??row.content.futurePlan}
            placeholder="今後の予定を入力し、右下の保存を押してください"
            onWheel={handleTextAreaWheel}
            readOnly={diaryPreview!==null||(planCell?.disabled??true)}
            onFocus={diaryPreview===null?planCell?.onFocus:undefined}
            onChange={e => planCell?.onChange(e.target.value)}
          />
          {planCell&&<div className="absolute bottom-2 right-2 flex flex-wrap items-center justify-end gap-2 print:hidden">
            {planCell.status&&<span role="status" className="text-xs text-slate-600">{planCell.status}</span>}
            <span className={`text-xs ${(diaryPreview??planCell.text).length>80?'text-rose-600':'text-slate-500'}`}>{(diaryPreview??planCell.text).length}/80</span>
            <div className="inline-flex shrink-0 items-center gap-2">
              {planCell.diaryPlans?.(setDiaryPreview)}
              <button type="button" aria-label={`${row.date}の今後の予定を保存`} className="min-h-9 rounded-lg bg-primary px-3 text-xs font-semibold text-white disabled:opacity-40" disabled={diaryPreview!==null||planCell.disabled||!planCell.canSave} onClick={planCell.onSave}>保存</button>
            </div>
          </div>}
          <div className="hidden print:block print:text-[18px] print:leading-snug whitespace-pre-wrap break-words">{row.content.futurePlan}</div>
        </div>
      </div>

      {/* PC用アクション列（削除 & アーカイブ / モバイル・印刷時は非表示） */}
      <div className={`hidden md:table-cell p-1 md:p-2 text-center z-10 border-l border-slate-300 print:hidden ${row.archived ? 'bg-slate-50' : 'bg-white'} w-[70px] md:w-[80px]`}>
        <div className="flex items-center justify-center gap-1">
          <button type="button" onClick={()=>onDeleteRow(idx)} aria-label={`${row.date}の行を削除`} title="行を削除" className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"><Trash2 size={16}/></button>
            <button
            onClick={() => archiveRow(idx)}
            className="text-slate-400 hover:text-primary hover:bg-slate-100 p-1.5 rounded-lg transition-colors active:scale-90"
            title={row.archived ? '元に戻す' : 'アーカイブ'}
          >
            {row.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
          </button>
        </div>
      </div>
    </div>
  );
});
