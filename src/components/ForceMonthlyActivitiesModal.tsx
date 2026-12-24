import {useRef,useState} from 'react';
import {Plus,Trash2,X} from 'lucide-react';
import {SettingsGroup} from './SettingsGroup';
import {ViewportModal} from './ViewportModal';
import {menuTriggerClass} from './ui/menuStyles';
import {validateForceMonthlyActivities} from '../lib/forceMonthlyActivities';
import type {ForceMonthlyActivity,ForceMonthlyActivityDraft} from '../lib/forceMonthlyActivities';

type Props = {
  month:string;
  saved:ForceMonthlyActivity[];
  onClose:()=>void;
  onSave:(activities:ForceMonthlyActivity[])=>Promise<void>;
};
const fieldClass = 'min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm';
const activityTags: readonly string[] = [
  'ツリー式学習',
  '宿題',
  'ツリープリント',
  'プログラム',
  'おやつ',
  '自由時間',
  '昼食',
];

export function ForceMonthlyActivitiesModal({month,saved,onClose,onSave}:Props) {
  const newEntry = () => ({id:crypto.randomUUID(),activity:'',stepContent:''});
  const [entries,setEntries] = useState<ForceMonthlyActivityDraft[]>(()=>saved.length?saved.map(entry=>({...entry,id:crypto.randomUUID()})):[newEntry()]);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const pending = useRef(false);
  const update = (id:string,fields:Partial<ForceMonthlyActivity>) => {
    setEntries(previous=>previous.map(entry=>entry.id===id?{...entry,...fields}:entry));
    setError('');
  };
  const save = async () => {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      await onSave(validateForceMonthlyActivities(entries));
      onClose();
    } catch (error) {
      setError(error instanceof Error?error.message:'月ごとの登録を保存できませんでした。');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };
  const monthLabel = month.replace(/-(\d{2})$/,(_,value)=>'年'+Number(value)+'月');
  return <ViewportModal className="fixed inset-0 z-[10020] flex items-center justify-center bg-slate-900/60 p-3 print:hidden"
    onKeyDown={event=>{if(event.key==='Escape'&&!pending.current)onClose();}}>
    <section role="dialog" aria-modal="true" aria-labelledby="force-monthly-activities-title" className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
      <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div><h2 id="force-monthly-activities-title" className="font-bold text-slate-800">月ごとの支援内容</h2>
          <p className="text-xs text-slate-600">{monthLabel}</p></div>
        <button type="button" aria-label="閉じる" title="閉じる" disabled={saving} className={menuTriggerClass} onClick={onClose}><X size={18}/></button>
      </header>
      <div className="min-h-0 space-y-3 overflow-y-auto p-4">
        <SettingsGroup title="タグと支援内容">
          {entries.map((entry,index)=><div key={entry.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]">
            <label className="space-y-1 text-xs text-slate-600">
              <span>予定・内容・活動（タグ名）</span>
              <select aria-label={`タグ名 ${index+1}`} value={entry.activity} disabled={saving}
                onChange={event=>update(entry.id,{activity:event.target.value})} className={fieldClass}>
                <option value="" disabled>タグを選択</option>
                {entry.activity&&!activityTags.includes(entry.activity)&&<option value={entry.activity} disabled>{entry.activity}</option>}
                {activityTags.map(tag=><option key={tag} value={tag}>{tag}</option>)}
              </select>
            </label>
            <label className="col-start-1 row-start-2 space-y-1 text-xs text-slate-600 sm:col-start-2 sm:row-start-1">
              <span>行動・支援の内容、ポイント</span>
              <textarea aria-label={`行動・支援の内容、ポイント ${index+1}`} rows={3} value={entry.stepContent} disabled={saving}
                onChange={event=>update(entry.id,{stepContent:event.target.value})} className={fieldClass}/>
            </label>
            <button type="button" aria-label={`${index+1}件目を削除`} title="削除" disabled={saving} className={menuTriggerClass+' col-start-2 row-start-1 mt-5 sm:col-start-3'}
              onClick={()=>{setEntries(previous=>previous.filter(item=>item.id!==entry.id));setError('');}}><Trash2 size={17}/></button>
          </div>)}
          <div className="p-3"><button type="button" disabled={saving} onClick={()=>setEntries(previous=>[...previous,newEntry()])}
            className={menuTriggerClass}><Plus size={17}/>セットを追加</button></div>
        </SettingsGroup>
        {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
      </div>
      <footer className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3">
        <button type="button" className={menuTriggerClass} disabled={saving} onClick={onClose}>キャンセル</button>
        <button type="button" disabled={saving} onClick={()=>void save()} className="min-h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50">
          {saving?'保存中…':'この月に登録'}
        </button>
      </footer>
    </section>
  </ViewportModal>;
}
