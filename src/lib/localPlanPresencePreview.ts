/** Only the dedicated Hosting preview channel can use the Search pilot outside DEV. */
export function debugPlanPresenceEnabled(mode:string,hostname:string,project:string|undefined,officeId:string,month:string){
  return mode==='documents-debug' && /^test-syorui--debug-[a-z0-9]+\.web\.app$/.test(hostname)
    && project==='test-octopus-5b254' && officeId==='LNrWc8f6G703aUYRZ5e2' && month==='2026-12';
}

/** Opt in per tab, account, office and month; never enable a published build. */
export function localPlanPresencePreviewEnabled(dev:boolean,scope:readonly string[],search:string,storage:Pick<Storage,'getItem'|'setItem'|'removeItem'>|undefined=typeof sessionStorage==='undefined'?undefined:sessionStorage){
  if(!dev)return false;
  const key='syorui-local-plan-presence:'+JSON.stringify(scope),choice=new URLSearchParams(search).get('planPresence');
  if(choice==='local'){try{storage?.setItem(key,'1');}catch{/* Explicit URL still works without tab storage. */}return true;}
  if(choice==='off'){try{storage?.removeItem(key);}catch{/* No opt-in in the current view. */}return false;}
  try{return storage?.getItem(key)==='1';}catch{return false;}
}
