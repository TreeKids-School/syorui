import {useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import {createPortal} from 'react-dom';
import {firestoreReadMeter,type FirestoreReadMeter} from '../lib/firestoreReadMeter';
import {readCounterPreference} from '../lib/readCounterPreference';
import {readCounterPosition} from '../lib/readCounterPosition';
import {DropdownPanel} from './ui/DropdownPanel';
import {settingsRowClass} from './SettingsGroup';

export function ReadCounterSetting(){
  const value=useSyncExternalStore(readCounterPreference.subscribe,readCounterPreference.getSnapshot);
  return <div><label className={settingsRowClass}><span><span className="block">読み取り件数を表示</span><span className="mt-1 block text-xs text-slate-500">このブラウザだけに保存します</span></span><input type="checkbox" checked={value.enabled} onChange={event=>readCounterPreference.setEnabled(event.target.checked)} className="h-4 w-4 accent-green-600"/></label>{value.error&&<p role="alert" className="px-4 pb-3 text-sm text-rose-600">{value.error}</p>}</div>;
}
export function ReadCounter({meter=firestoreReadMeter,forceVisible=false}:{meter?:FirestoreReadMeter;forceVisible?:boolean}){
  const preference=useSyncExternalStore(readCounterPreference.subscribe,readCounterPreference.getSnapshot);
  const value=useSyncExternalStore(meter.subscribe,meter.getSnapshot);
  const root=useRef<HTMLDivElement>(null),[position,setPosition]=useState({left:12,top:0,width:240,hidden:false});
  const visible=forceVisible||preference.enabled;
  useLayoutEffect(()=>{
    if(!visible)return;
    let frame=0;
    const update=()=>{
      frame=0;const viewport=window.visualViewport;
      const boxes=[...document.querySelectorAll<HTMLElement>('button,input,select,textarea,[role="button"]')].filter(element=>!element.closest('[data-read-counter],[data-read-counter-panel]')&&element.getClientRects().length&&element.getAttribute('type')!=='hidden').map(element=>element.getBoundingClientRect());
      const bounds=root.current?.getBoundingClientRect();
      const next=readCounterPosition(boxes,{width:viewport?.width||window.innerWidth,height:viewport?.height||window.innerHeight},bounds?.width||240,bounds?.height||30);
      next.left+=viewport?.offsetLeft||0;next.top+=viewport?.offsetTop||0;
      setPosition(previous=>previous.left===next.left&&previous.top===next.top&&previous.width===next.width&&previous.hidden===next.hidden?previous:next);
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
    const observer=new MutationObserver(changes=>{if(changes.some(change=>!(change.target as Element).closest?.('[data-read-counter],[data-read-counter-panel]')))schedule();});
    observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','aria-expanded']});
    window.addEventListener('resize',schedule);window.addEventListener('scroll',schedule,true);window.visualViewport?.addEventListener('resize',schedule);window.visualViewport?.addEventListener('scroll',schedule);update();
    return()=>{observer.disconnect();cancelAnimationFrame(frame);window.removeEventListener('resize',schedule);window.removeEventListener('scroll',schedule,true);window.visualViewport?.removeEventListener('resize',schedule);window.visualViewport?.removeEventListener('scroll',schedule);};
  },[visible]);
  if(!visible)return null;
  const latest=value.entries[0];
  const amount=(entry:typeof latest)=>entry.failed?'失敗':`${entry.cached?'端末内 ':''}+${entry.documents}件`;
  return createPortal(<div ref={root} data-read-counter className="fixed rounded-xl border border-sky-200 bg-sky-50/95 shadow-sm print:hidden" style={{left:position.left,width:position.width,visibility:position.hidden?'hidden':'visible',top:`max(${position.top}px, env(safe-area-inset-top))`,zIndex:2147483000}}>
    <DropdownPanel label="このタブの読み取り" variant="compact" preferredHeight={480} mobileBottom layer={2147483001} triggerContent={<span className="inline-flex items-center gap-2 text-sky-900"><span className="text-sm font-semibold">読取目安 {value.received.toLocaleString()}件</span><span className="text-xs">{latest?'直近 '+amount(latest):'直近 +0件'}</span></span>}>
      {close=><div data-read-counter-panel className="space-y-3 p-3 text-sm text-slate-700"><div className="flex items-center justify-between"><strong>このタブの受信文書数</strong><button type="button" onClick={close} className="min-h-10 rounded-xl border border-slate-200 px-3">閉じる</button></div><p>受信 {value.received}件 ／ 端末内 {value.cached}件 ／ 失敗 {value.errors}回</p><p className="text-xs leading-relaxed text-slate-500">このタブで計測を始めてからの目安です。請求件数・全端末の合計ではありません。空検索の最小課金、ルール・索引の読取、再接続などは数字が異なります。受信0件でも課金0件とは限りません。</p><p className="text-xs text-slate-500">取得・更新通知・保存前の確認・再試行を含みます。表示のオン・オフで業務の取得方法は変わりません。</p><ol className="divide-y divide-slate-100">{value.entries.map((entry,index)=><li key={entry.time+':'+index} className="flex justify-between gap-3 py-2"><span><span className="mr-2 text-xs text-slate-400">{new Date(entry.time).toLocaleTimeString('ja-JP')}</span>{entry.label}<small className="block text-slate-500">{entry.kind==='listen'?'更新の受信':entry.kind==='transaction'?'保存・編集権の確認':'データ取得'}{entry.failed&&' ／ '+entry.code}</small></span><strong className={entry.failed?'text-rose-600':'text-sky-800'}>{amount(entry)}</strong></li>)}</ol></div>}
    </DropdownPanel>
  </div>,document.body);
}
