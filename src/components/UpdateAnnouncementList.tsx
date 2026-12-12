import {useContext,useRef,useState} from 'react';
import {AccountTasksContext} from './AccountTasksProvider';
import {UPDATE_ANNOUNCEMENTS} from '../lib/updateAnnouncements';
import {ViewportModal} from './ViewportModal';

type Figure=typeof UPDATE_ANNOUNCEMENTS[number]['figures'][number];
function AnnouncementPicture({figure}:{figure:Figure}){
  return <svg role="img" aria-label={figure.caption} viewBox={`${figure.x} ${figure.y} ${figure.width} ${figure.height}`} className="block h-full w-full">
    <image href={figure.image} width="1071" height="893"/>
    <g transform={`translate(${figure.x} ${figure.y})`}>{figure.circles.map((circle,index)=><ellipse key={index} {...circle} fill="none" stroke="#ef2828" strokeWidth="3"/>)}</g>
  </svg>;
}

export function UpdateAnnouncementList(){
  const state=useContext(AccountTasksContext);
  const [expanded,setExpanded]=useState<{figure:Figure;owner?:string}|null>(null);
  const imageTrigger=useRef<HTMLButtonElement|null>(null);
  const closeImage=()=>{setExpanded(null);imageTrigger.current?.focus();};
  return <section aria-label="アップデートのお知らせ" className="border-b border-slate-200 pb-2">
    <h4 className="px-3 py-2 text-xs font-semibold text-blue-700">お知らせ</h4>
    {UPDATE_ANNOUNCEMENTS.map(item=>{
      const read=state.announcementReadIds.includes(item.id);
      return <details key={item.id} className="mx-1 rounded-xl border border-blue-100 bg-blue-50/50" onToggle={event=>{if(event.currentTarget.open&&!read)void state.markAnnouncementRead(item.id);}}>
        <summary className="cursor-pointer px-3 py-3 text-sm text-slate-700 focus-visible:outline-2 focus-visible:outline-primary"><span className="font-semibold">{item.title}</span><span className="mt-1 block text-xs text-slate-500">{item.date.replaceAll('-','/')}　{read?'既読':'未読'}</span></summary>
        <ul className="space-y-3 border-t border-blue-100 px-3 py-3 text-sm leading-relaxed text-slate-700">{item.items.map((text,index)=>{
          const figure=item.figures.find(figure=>figure.itemIndex===index);
          return <li key={text} className="flex items-start gap-3">
            {figure&&<button type="button" aria-label={'説明画像を拡大：'+text} onClick={event=>{imageTrigger.current=event.currentTarget;setExpanded({figure,owner:event.currentTarget.closest<HTMLElement>('[data-dropdown-panel-id]')?.dataset.dropdownPanelId});}} className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 hover:border-blue-400 focus-visible:outline-2 focus-visible:outline-primary"><AnnouncementPicture figure={figure}/></button>}
            <span className="min-w-0">{text}</span>
          </li>;
        })}</ul>
        {!read&&<button type="button" disabled={!state.announcementsReady} onClick={()=>void state.markAnnouncementRead(item.id)} className="mx-3 mb-3 min-h-10 rounded-xl border border-blue-200 bg-white px-3 text-sm text-blue-700 disabled:opacity-50">既読にする</button>}
      </details>;
    })}
    {state.announcementError&&<p role="alert" className="px-3 py-2 text-sm text-rose-600">{state.announcementError}</p>}
    {expanded&&<ViewportModal data-dropdown-owner={expanded.owner} className="fixed inset-0 z-[20000] flex items-center justify-center bg-slate-900/50 p-4" onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeImage();}}}>
      <section role="dialog" aria-modal="true" aria-label="アップデートの説明画像" className="flex max-h-[90dvh] w-full max-w-xl flex-col rounded-2xl bg-white p-5 shadow-xl">
        <p className="mb-3 shrink-0 text-sm text-slate-700">{expanded.figure.caption}</p>
        <div className="min-h-0 overflow-auto"><div className="mx-auto max-w-full" style={{width:expanded.figure.width,aspectRatio:`${expanded.figure.width}/${expanded.figure.height}`}}><AnnouncementPicture figure={expanded.figure}/></div></div>
        <div className="mt-4 flex shrink-0 justify-end"><button autoFocus type="button" onClick={closeImage} className="min-h-10 rounded-xl border border-slate-200 px-4 text-sm">閉じる</button></div>
      </section>
    </ViewportModal>}
  </section>;
}
