import {useEffect,useRef,useState} from 'react';
import {SettingsGroup,settingsRowClass} from './SettingsGroup';
import {menuTriggerClass} from './ui/menuStyles';
import {loadForceAuthor,saveForceAuthor} from '../lib/forceAuthorSettings';
import {describeReadError} from '../lib/readError';
import type {Transaction} from '../lib/clinicalFirestore';

type Props = {
  officeId:string;
  officeName:string;
  month:string;
  onSaved?:(name:string|undefined)=>void;
  onClose?:()=>void;
  verify?:(transaction:Transaction)=>Promise<void>;
  track?:(save:Promise<string|undefined>)=>Promise<string|undefined>;
};

export function ForceAuthorSettings({officeId,officeName,month,onSaved,onClose,verify,track}:Props) {
  const [name,setName]=useState('');
  const [baseline,setBaseline]=useState<string|undefined>();
  const [loaded,setLoaded]=useState(false);
  const [saving,setSaving]=useState(false);
  const [retry,setRetry]=useState(0);
  const [error,setError]=useState('');
  const [completed,setCompleted]=useState(false);
  const pending=useRef(false);
  const mounted=useRef(true);
  useEffect(()=>{
    mounted.current=true;
    return ()=>{mounted.current=false;};
  },[]);
  useEffect(()=>{
    let active=true;
    void loadForceAuthor(officeId,month).then(value=>{
      if(!active)return;
      setBaseline(value);
      setName(value||'');
      setLoaded(true);
    }).catch(error=>{if(active)setError(describeReadError(error));});
    return ()=>{active=false;};
  },[officeId,month,retry]);
  const save=async()=>{
    if(!loaded||pending.current)return;
    pending.current=true;
    setSaving(true);
    setError('');
    try{
      const operation=saveForceAuthor(officeId,month,name,baseline,verify);
      const value=await (track?track(operation):operation);
      if(!mounted.current)return;
      setBaseline(value);
      setName(value||'');
      setCompleted(true);
      onSaved?.(value);
    }catch(error){if(mounted.current)setError(error instanceof Error?error.message:'作成者を登録できませんでした。');}
    finally{
      pending.current=false;
      if(mounted.current)setSaving(false);
    }
  };
  return <form className="space-y-4 p-4" onSubmit={event=>{event.preventDefault();void save();}}>
    <SettingsGroup title="適用先">
      <div className={settingsRowClass}><span>事業所</span><span>{officeName}</span></div>
      <div className={settingsRowClass}><span>対象月</span><span>{month.replace(/-(\d{2})$/,(_,value)=>'年'+Number(value)+'月')}</span></div>
    </SettingsGroup>
    <SettingsGroup title="強行シートの作成者">
      <label className={settingsRowClass}><span>作成者名</span><input value={name} disabled={!loaded||saving}
        onChange={event=>{setName(event.target.value);setCompleted(false);}}
        placeholder="未設定" className="min-h-10 w-48 min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm"/></label>
    </SettingsGroup>
    {!loaded&&!error&&<p role="status" className="text-sm text-slate-600">読み込み中…</p>}
    {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
    {completed&&<p role="status" className="text-sm text-green-800">この月の作成者を登録しました。</p>}
    <div className="flex flex-wrap justify-end gap-2">
      {error&&!loaded&&<button type="button" className={menuTriggerClass} onClick={()=>{setError('');setRetry(value=>value+1);}}>再読み込み</button>}
      {onClose&&<button type="button" className={menuTriggerClass} disabled={saving} onClick={onClose}>閉じる</button>}
      <button type="submit" disabled={!loaded||saving} className="min-h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50">
        {saving?'登録中…':'この月に登録'}
      </button>
    </div>
  </form>;
}
