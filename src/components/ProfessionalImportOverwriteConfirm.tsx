import {ViewportModal} from './ViewportModal';
export function ProfessionalImportOverwriteConfirm({count,busy,onCancel,onConfirm}:{count:number;busy:boolean;onCancel:()=>void;onConfirm:()=>void}){
  return <ViewportModal className="fixed inset-0 z-[20000] flex items-center justify-center bg-slate-900/50 p-4"><section role="dialog" aria-modal="true" aria-labelledby="professional-overwrite-title" className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl">
    <h2 id="professional-overwrite-title" className="text-lg font-bold">選択した書類を上書き登録しますか？</h2>
    <p className="text-sm leading-relaxed text-slate-600">選択した{count}件の書類を登録します。同じ児童・登録月・種類の書類がある場合は、入力内容をインポートした内容に置き換えます。アーカイブにある書類も上書きし、通常表示へ戻します。</p>
    <div className="flex justify-end gap-3"><button type="button" disabled={busy} onClick={onCancel} className="min-h-10 rounded-xl border border-slate-200 px-4 text-sm">戻る</button><button type="button" disabled={busy} onClick={onConfirm} className="min-h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50">{busy?'登録中…':'上書きして登録する'}</button></div>
  </section></ViewportModal>;
}
