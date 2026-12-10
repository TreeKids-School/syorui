import {useEffect,useRef,useState} from 'react';
import {doc,getDocFromServer,runTransaction} from '../lib/clinicalFirestore';
import {auth,db} from '../lib/firebase';
import {implementationDeadlineDay} from '../lib/accountTasks';
import {notifyAccountTasksChanged} from '../lib/accountTaskEvents';
import {SettingsGroup,settingsRowClass} from './SettingsGroup';
import {DropdownSelect} from './ui/DropdownSelect';

export function ImplementationDeadlineSettings({officeId}:{officeId:string}){
  const [state,setState]=useState<{officeId:string;day:number|'month-end'}>({officeId:'',day:'month-end'}),[error,setError]=useState(''),[saving,setSaving]=useState(false),[retry,setRetry]=useState(0);
  const active=useRef(officeId);active.current=officeId;
  useEffect(()=>{let cancelled=false;setError('');setSaving(false);setState({officeId:'',day:'month-end'});const uid=auth.currentUser?.uid;
    void getDocFromServer(doc(db,'officeSummarySettings',officeId)).then(snapshot=>{if(!cancelled&&auth.currentUser?.uid===uid)setState({officeId,day:implementationDeadlineDay(snapshot.data()?.implementationDeadlineDay)});},()=>{if(!cancelled)setError('締切設定を取得できませんでした。');});return()=>{cancelled=true;};
  },[officeId,retry]);
  return <SettingsGroup title="専門的支援実施計画の締め切り"><fieldset disabled={saving||state.officeId!==officeId} className="m-0 min-w-0 border-0 p-0"><div className={settingsRowClass}><span>担当児童の書類を完了する日</span><DropdownSelect showSelectedLabel label="毎月の締切" value={String(state.day)} options={[{value:'month-end',label:'月末'},...Array.from({length:31},(_,index)=>({value:String(index+1),label:'毎月'+(index+1)+'日'}))]} onChange={async value=>{
    if(saving||state.officeId!==officeId)return;const uid=auth.currentUser?.uid,day=implementationDeadlineDay(value==='month-end'?value:Number(value)),before=state.day;
    if(!uid||before===day)return;setSaving(true);setError('');
    try{await runTransaction(db,async tx=>{if(auth.currentUser?.uid!==uid)throw new Error('ログインが切り替わりました。');const ref=doc(db,'officeSummarySettings',officeId),latest=await tx.get(ref);
      if(implementationDeadlineDay(latest.data()?.implementationDeadlineDay)!==before)throw new Error('ほかの画面で締切が変更されています。再取得してください。');
      tx.set(ref,{implementationDeadlineDay:day},{merge:true});});
      if(active.current===officeId){setState({officeId,day});notifyAccountTasksChanged(officeId);}
    }catch(error){if(active.current===officeId)setError(error instanceof Error?error.message:'締切を保存できませんでした。');}finally{if(active.current===officeId)setSaving(false);}
  }}/></div></fieldset><div className="px-4 py-3 text-xs text-slate-500">事業所ごとに保存します。選択すると保存されます。その日がない月は月末を締切にします。<br/>緑枠の日の「今後の予定」は、書類の締切とは別に、その日が期限です。</div>{error&&<div role="alert" className="px-4 py-3 text-sm text-rose-600">{error}<button type="button" className="ml-2 min-h-10 rounded-xl border px-3" disabled={saving} onClick={()=>setRetry(value=>value+1)}>再取得</button></div>}</SettingsGroup>;
}
