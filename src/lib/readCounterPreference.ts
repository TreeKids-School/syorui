export const READ_COUNTER_KEY='syorui-show-read-counter-v1';
export function createReadCounterPreference(storage?:Pick<Storage,'getItem'|'setItem'>){
  let enabled=false,error='';const listeners=new Set<()=>void>();
  try{enabled=storage?.getItem(READ_COUNTER_KEY)==='1';}catch{error='このブラウザの設定を読み込めませんでした。';}
  let state={enabled,error};
  const publish=()=>{state={enabled,error};for(const listener of listeners)listener();};
  return {getSnapshot:()=>state,subscribe:(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);};},reload:()=>{try{enabled=storage?.getItem(READ_COUNTER_KEY)==='1';error='';}catch{error='このブラウザの設定を読み込めませんでした。';}publish();},setEnabled:(next:boolean)=>{
    try{if(!storage)throw Error();storage.setItem(READ_COUNTER_KEY,next?'1':'0');if(storage.getItem(READ_COUNTER_KEY)!==(next?'1':'0'))throw Error();enabled=next;error='';publish();return true;}
    catch{error='このブラウザに設定を保存できませんでした。';publish();return false;}
  }};
}
let local:Storage|undefined;try{local=typeof localStorage==='undefined'?undefined:localStorage;}catch{/* unavailable */}
export const readCounterPreference=createReadCounterPreference(local);
if(typeof window!=='undefined')window.addEventListener('storage',event=>{if(event.key===READ_COUNTER_KEY||event.key===null)readCounterPreference.reload();});
