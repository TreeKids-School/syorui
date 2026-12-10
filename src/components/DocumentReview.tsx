import {createContext,forwardRef,useContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {observeTextAreaSize,resizeTextAreaToContent} from '../lib/textareaAutoSize';
import type {ReactNode,TextareaHTMLAttributes} from 'react';
import {PencilLine,X} from 'lucide-react';
import {auth} from '../lib/firebase';
import {createReviewNote,reviewAnchor,reviewNotes,reviewOverlaps} from '../lib/documentReview';
import type {ReviewNote} from '../lib/documentReview';
import {StaffAccountContext} from './StaffAccountBadge';
import {ViewportModal} from './ViewportModal';

type Selection={field:string;text:string;start:number;end:number;editId?:string};
type ReviewContextValue={mode:boolean;canReview:boolean;notes:ReviewNote[];select:(selection:Selection)=>void;edit:(note:ReviewNote,text:string)=>void;toggle:()=>Promise<void>;busy:boolean;error:string};
const inactiveReview:ReviewContextValue={mode:false,canReview:false,notes:[],select:()=>{},edit:()=>{},toggle:async()=>{},busy:false,error:''};
const ReviewContext=createContext<ReviewContextValue>(inactiveReview);
const reviewEnabled=false;
export function DocumentReviewProvider({notes:value,onChange,canReview,beforeReview,children}:{notes:unknown;onChange:(notes:ReviewNote[])=>void;canReview:boolean;beforeReview?:()=>Promise<void>;children:ReactNode}){
  const account=useContext(StaffAccountContext),notes=reviewNotes(value),[mode,setMode]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [selection,setSelection]=useState<Selection|null>(null),[suggestion,setSuggestion]=useState('');
  const select=(next:Selection)=>{if(!canReview||!next.text.slice(next.start,next.end).trim())return;setError('');setSuggestion('');setSelection(next);window.getSelection()?.removeAllRanges();};
  const edit=(note:ReviewNote,text:string)=>{if(!canReview)return;setError('');setSuggestion(note.suggestion);setSelection({field:note.field,text,start:note.start,end:note.end,editId:note.id});};
  const toggle=async()=>{if(busy)return;if(mode){setMode(false);return;}setBusy(true);setError('');try{await beforeReview?.();setMode(true);}catch(error){setError(error instanceof Error?error.message:'編集内容を保存できませんでした。');}finally{setBusy(false);}};
  const selectedNote=notes.find(note=>note.id===selection?.editId);
  return <ReviewContext.Provider value={reviewEnabled?{mode,canReview,notes,select,edit,toggle,busy,error}:inactiveReview}>{children}
    {reviewEnabled&&selection&&<ViewportModal className="fixed inset-0 z-[10020] flex items-center justify-center bg-slate-900/50 p-4 print:hidden"><form role="dialog" aria-modal="true" aria-labelledby="review-note-title" className="w-full max-w-xl space-y-4 rounded-2xl bg-white p-6 shadow-xl" onSubmit={event=>{event.preventDefault();if(!canReview)return;setError('');try{
      if(!selectedNote&&notes.length>=100)throw new Error('この書類には100件の添削が付いています。既存の添削を整理してください。');
      if(!selectedNote&&reviewOverlaps(notes,selection.field,selection.text,selection.start,selection.end))throw new Error('選択範囲に添削が付いています。赤字の添削案を押して編集してください。');
      const now=new Date().toISOString(),note=selectedNote?{...selectedNote,suggestion:suggestion.trim(),updatedAt:now}:createReviewNote(selection.field,selection.text,selection.start,selection.end,suggestion,{uid:auth.currentUser?.uid||'',name:account.name||'名称未設定'},crypto.randomUUID(),now);
      if(!note.suggestion||note.suggestion.length>2000)throw new Error('添削案は1〜2000文字で入力してください。');
      onChange([...notes.filter(value=>value.id!==note.id),note]);setSelection(null);
    }catch(error){setError(error instanceof Error?error.message:'添削案を登録できませんでした。');}}}>
      <header className="flex items-center justify-between"><h2 id="review-note-title" className="flex items-center gap-2 font-bold"><PencilLine size={18} className="text-red-600"/>赤字で添削</h2><button type="button" aria-label="添削入力を閉じる" onClick={()=>setSelection(null)} className="min-h-10 min-w-10 rounded-xl hover:bg-slate-100"><X size={18} className="mx-auto"/></button></header>
      <div className="rounded-xl bg-slate-50 p-3"><p className="mb-2 text-xs font-semibold text-slate-500">選択した文章</p><p className="whitespace-pre-wrap text-sm text-slate-700">{selectedNote?.quote||selection.text.slice(selection.start,selection.end)}</p></div>
      <label className="block text-sm font-semibold text-slate-700">添削案<textarea autoFocus aria-label="赤字の添削案" maxLength={2000} rows={4} value={suggestion} onChange={event=>setSuggestion(event.target.value)} className="mt-2 w-full rounded-xl border border-red-200 p-3 font-normal text-red-600 outline-none focus:ring-2 focus:ring-red-200"/></label>
      <p className="text-xs text-slate-500">原文を残し、添削案を赤字で併記します。</p>{error&&<p role="alert" className="text-sm text-red-600">{error}</p>}
      <footer className="flex flex-wrap justify-end gap-3">{selectedNote&&<button type="button" onClick={()=>{if(!canReview)return;onChange(notes.filter(note=>note.id!==selectedNote.id));setSelection(null);}} className="mr-auto min-h-10 rounded-xl px-3 text-sm text-red-600 hover:bg-red-50">添削を削除</button>}<button type="button" onClick={()=>setSelection(null)} className="min-h-10 rounded-xl border border-slate-200 px-4 text-sm">キャンセル</button><button type="submit" disabled={!canReview||!suggestion.trim()} className="min-h-10 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white disabled:opacity-50">添削を付ける</button></footer>
    </form></ViewportModal>}
  </ReviewContext.Provider>;
}
export function DocumentReviewToolbar(){
  const review=useContext(ReviewContext);if(!review.canReview&&!review.notes.length)return null;
  return <div className="flex flex-wrap items-center gap-3 print:hidden"><button type="button" disabled={review.busy} aria-pressed={review.mode} onClick={()=>void review.toggle()} className={'inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 text-sm font-semibold disabled:opacity-50 '+(review.mode?'border-red-300 bg-red-50 text-red-700':'border-slate-200 bg-white text-slate-700 hover:bg-slate-50')}><PencilLine size={18}/>{review.busy?'保存を確認中…':review.mode?'添削表示を終了':review.canReview?'添削モード':'添削を確認'}{review.notes.length>0&&<span className="text-xs">{review.notes.length}件</span>}</button>{review.mode&&<span className="text-xs text-red-600">{review.canReview?'文章をドラッグして選択すると、赤字の添削案を追加できます。':'赤字が管理者の添削案です。'}</span>}{review.error&&<p role="alert" className="text-sm text-red-600">{review.error}</p>}</div>;
}
/** 原文の編集値と添削を分離し、添削モードでは選択可能な本文と赤字を並べて表示する。 */
export const ReviewTextArea=forwardRef<HTMLTextAreaElement,TextareaHTMLAttributes<HTMLTextAreaElement>&{reviewField:string;autoSize?:boolean}>(function ReviewTextArea({reviewField,autoSize=false,...props},forwardedRef){
  const review=useContext(ReviewContext),root=useRef<HTMLDivElement>(null),input=useRef<HTMLTextAreaElement|null>(null),text=String(props.value??'');
  const notes=review.notes.filter(note=>note.field===reviewField),anchored=notes.map(note=>({note,range:reviewAnchor(note,text)})).filter(item=>item.range).sort((a,b)=>a.range!.start-b.range!.start),stale=notes.filter(note=>!reviewAnchor(note,text));
  useEffect(()=>{if(!autoSize&&!review.mode&&forwardedRef&&input.current){input.current.style.height='auto';input.current.style.height=input.current.scrollHeight+'px';}},[autoSize,review.mode,text,forwardedRef]);
  useLayoutEffect(()=>{if(autoSize&&!review.mode&&input.current)return observeTextAreaSize(input.current);},[autoSize,review.mode]);
  useLayoutEffect(()=>{if(autoSize&&!review.mode&&input.current)resizeTextAreaToContent(input.current);},[autoSize,review.mode,text]);
  const assign=(value:HTMLTextAreaElement|null)=>{input.current=value;if(typeof forwardedRef==='function')forwardedRef(value);else if(forwardedRef)forwardedRef.current=value;};
  const capture=()=>{if(!review.canReview||!root.current)return;const selection=window.getSelection();if(!selection||selection.isCollapsed||!selection.rangeCount)return;const range=selection.getRangeAt(0);if(!root.current.contains(range.startContainer)||!root.current.contains(range.endContainer))return;
    const plain=(fragment:DocumentFragment)=>{fragment.querySelectorAll('[data-review-correction]').forEach(node=>node.remove());return fragment.textContent||'';};
    const before=range.cloneRange();before.selectNodeContents(root.current);before.setEnd(range.startContainer,range.startOffset);const start=plain(before.cloneContents()).length,quote=plain(range.cloneContents());if(text.slice(start,start+quote.length)!==quote||!quote.trim())return;review.select({field:reviewField,text,start,end:start+quote.length});};
  const content:ReactNode[]=[];let offset=0;
  for(const {note,range} of anchored){if(range!.start<offset)continue;content.push(text.slice(offset,range!.start));content.push(<span key={note.id} className="inline-flex max-w-full flex-col align-bottom"><span data-review-correction className={'mb-0.5 whitespace-pre-wrap text-sm font-semibold leading-snug text-red-600 '+(review.canReview?'cursor-pointer':'')} style={{userSelect:'none'}} title={note.authorName?note.authorName+'の添削案':'添削案'} role={review.canReview?'button':undefined} tabIndex={review.canReview?0:undefined} onKeyDown={event=>{if(review.canReview&&(event.key==='Enter'||event.key===' ')){event.preventDefault();event.stopPropagation();review.edit(note,text);}}} onClick={event=>{event.stopPropagation();review.edit(note,text);}}>{note.suggestion}</span><span className="whitespace-pre-wrap border-b-2 border-red-300 bg-red-50/60">{text.slice(range!.start,range!.end)}</span></span>);offset=range!.end;}content.push(text.slice(offset));
  const previews=(items:ReviewNote[])=>items.length>0&&<div className="mb-2 space-y-2 print:hidden">{items.map(note=><div key={note.id} className="rounded-xl border border-red-100 bg-red-50/50 p-2 text-left"><div className="whitespace-pre-wrap text-sm font-semibold text-red-600">{note.suggestion}</div><div className="mt-1 whitespace-pre-wrap text-xs text-slate-500">対象：{note.quote}</div>{!reviewAnchor(note,text)&&<p className="mt-1 text-xs text-amber-700">対象の文章が変更されています。</p>}{review.canReview&&<button type="button" onClick={()=>review.edit(note,text)} className="mt-1 min-h-8 rounded-lg px-2 text-xs text-red-600 hover:bg-red-100">添削を編集</button>}</div>)}</div>;
  return <div className="min-w-0 w-full">{previews(review.mode?stale:notes)}
    {review.mode&&<div ref={root} role="textbox" aria-readonly="true" aria-label={props['aria-label']||'添削する文章'} tabIndex={0} className={(props.className||'')+' review-original-text whitespace-pre-wrap break-words print:hidden'} style={{minHeight:Math.max(60,(props.rows||2)*24),height:'auto'}} onMouseUp={event=>{if(!(event.target as Element).closest('[data-review-correction]'))capture();}} onKeyUp={event=>{if(event.key==='Enter')capture();}}>{text?content:<span className="text-slate-400">{props.placeholder||'未入力'}</span>}</div>}
    <textarea {...props} ref={assign} className={(props.className||'')+(review.mode?' hidden print:block':'')} readOnly={review.mode||props.readOnly}/>
  </div>;
});
