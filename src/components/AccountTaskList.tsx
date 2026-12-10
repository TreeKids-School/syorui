import {documentRoute} from '../lib/documentRoutes';
import {Fragment,useContext} from 'react';
import {useNavigate} from 'react-router-dom';
import {AccountTasksContext} from './AccountTasksProvider';
import {DocumentIcon} from './DocumentIcon';
import {Settings} from 'lucide-react';
import {menuActionClass} from './ui/menuStyles';
export function AccountTaskList({notificationsOnly,close}:{notificationsOnly:boolean;close:()=>void}){
  const state=useContext(AccountTasksContext),navigate=useNavigate(),source=notificationsOnly?state.notifications:state.tasks;
  const tasks=[...source.filter(task=>task.kind==='future-plan'),...source.filter(task=>task.book==='implementation'&&task.kind!=='future-plan'),...source.filter(task=>task.book==='professional')];
  return <>
    {notificationsOnly?<button type="button" className={menuActionClass+' border-b border-slate-100'} onClick={()=>{close();state.openSettings();}}><Settings size={18}/><span>通知設定</span></button>:<h4 className="px-3 pt-3 text-xs font-semibold text-slate-500">自分のタスク　{state.tasks.length}件</h4>}
    <div role="region" aria-label={notificationsOnly?'期限の通知一覧':'タスク一覧'} tabIndex={0} className="max-h-[min(320px,50dvh)] overflow-y-auto overscroll-contain rounded-xl focus-visible:outline-2 focus-visible:outline-primary">
    {notificationsOnly&&state.futureConflicts.map(conflict=><button key={conflict.id} type="button" className={menuActionClass+' border-b border-amber-100 bg-amber-50 text-left'} onClick={()=>{close();navigate(documentRoute('implementation',conflict.childId,conflict.month));}}><DocumentIcon type="implementation"/><span><span className="block font-semibold">{conflict.childName} · {conflict.date}</span><span className="block text-xs">{conflict.field==='treeCommunication'?'ツリー通信':'今後の予定'}が業務管理日誌と異なります</span></span></button>)}
    {state.error&&<p role="alert" className="px-3 py-2 text-sm text-rose-600">{state.error}</p>}
    {state.loading?<p role="status" className="px-3 py-4 text-sm text-slate-500">タスクを確認中…</p>:tasks.length?tasks.map((task,index)=><Fragment key={task.id}>{(index===0||tasks[index-1].kind!==task.kind)&&<h5 className="bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-500">{task.kind==='future-plan'?'その日の入力':task.book==='implementation'?'書類の仕上げ':'個別支援計画書の更新'}</h5>}<button type="button" className={menuActionClass+' items-start border-b border-slate-100 text-left'} onClick={()=>{close();navigate(task.href);}}><DocumentIcon type={task.book}/><span className="min-w-0"><span className="block text-sm font-semibold">{notificationsOnly?task.message:task.childName+'の'+task.label}</span><span className={'mt-1 block text-xs '+(task.daysLeft<0?'text-rose-600':'text-slate-500')}>{task.dueDate.replaceAll('-','/')}　{task.daysLeft<0?'期限を'+Math.abs(task.daysLeft)+'日超過':task.daysLeft===0?'本日期限':'残り'+task.daysLeft+'日'}</span></span></button></Fragment>):!state.error&&!(notificationsOnly&&state.futureConflicts.length)&&<p role="status" className="px-3 py-4 text-sm leading-relaxed text-slate-500">{notificationsOnly?'期限が近い通知はありません。':'現在のタスクはありません。'}</p>}
    </div>
  </>;
}
