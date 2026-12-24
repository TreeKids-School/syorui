import type {DiarySubmission} from './diaryFuturePlanSubmissions';
export type ManualFutureDraft={text:string;base:string;revision:number;pending:boolean;status?:string;requestId?:string;submission?:DiarySubmission};
// Only in this app session. Never a backend write or an automatically sent draft.
const drafts=new Map<string,ManualFutureDraft>();
const same=(a:ManualFutureDraft|undefined,b:ManualFutureDraft)=>!!a&&a.text===b.text&&a.base===b.base&&a.revision===b.revision&&a.submission?.id===b.submission?.id;
export function hasManualFutureDrafts(values:Record<string,ManualFutureDraft>,uid:string,officeId:string,childId:string,month:string){return Object.keys(values).some(key=>{try{const [user,office,child,date]=JSON.parse(key);return user===uid&&office===officeId&&child===childId&&date.startsWith(month+'-');}catch{return false;}});}
export function readManualFutureDrafts(uid:string){return Object.fromEntries([...drafts].filter(([key])=>{try{return JSON.parse(key)[0]===uid;}catch{return false;}}).map(([key,draft])=>[key,{...draft,pending:false,status:draft.requestId?'保存待ち':'未保存'}]));}
export function retainManualFutureDraft(key:string,value?:ManualFutureDraft,expected?:ManualFutureDraft){
  if(expected&&!same(drafts.get(key),expected))return false;
  if(value)drafts.set(key,{...value});else drafts.delete(key);
  return true;
}
export function settleManualFutureDraft(requestId:string){for(const [key,draft]of drafts)if(draft.requestId===requestId)drafts.delete(key);}
export function migrateManualFutureDraft(previousId:string,requestId:string){for(const [key,draft]of drafts)if(draft.requestId===previousId)drafts.set(key,{...draft,requestId});}
