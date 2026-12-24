// Offline verification only. Loaded exclusively by vite.offline.config.mjs.
export * from './clinicalMemorySdk.mjs';
import * as memory from './clinicalMemorySdk.mjs';
const meta={fromCache:false,hasPendingWrites:false};
function snapshot(value){if(value.docs){const docs=value.docs.map(snapshot);return {...value,docs,metadata:meta,forEach:callback=>docs.forEach(callback),docChanges:()=>docs.map(doc=>({type:'added',doc}))};}return {...value,metadata:meta};}
export const getDocFromServer=async ref=>snapshot(await memory.getDocFromServer(ref));
export const getDocsFromServer=async ref=>snapshot(await memory.getDocsFromServer(ref));
export const getDocsFromCache=async ref=>({...await getDocsFromServer(ref),metadata:{...meta,fromCache:true}});
export const getDoc=getDocFromServer,getDocs=getDocsFromServer;
export const onSnapshot=(reference,...args)=>{const index=args.findIndex(x=>typeof x==='function');return memory.onSnapshot(reference,value=>args[index](snapshot(value)),args[index+1]);};
export const queryEqual=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
class ServerTimestamp{constructor(){this.__localTimestamp=true;}}
export const serverTimestamp=()=>new ServerTimestamp();
