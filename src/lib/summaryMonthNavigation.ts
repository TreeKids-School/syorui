import {japanDateKey} from './summaryChildOrder';
const valid=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(value);
const key=(uid:string,officeId:string)=>'syorui-summary-month:'+JSON.stringify([uid,officeId]);

export function resolveSummaryMonth(requested:unknown,remembered:unknown,date=new Date()){
  return valid(requested)?requested:valid(remembered)?remembered:japanDateKey(date).slice(0,7);
}
export function readSummaryMonth(uid:string,officeId:string){
  try{return sessionStorage.getItem(key(uid,officeId));}catch{return null;}
}
export function rememberSummaryMonth(uid:string,officeId:string,month:string){
  if(!valid(month))return;
  try{sessionStorage.setItem(key(uid,officeId),month);}catch{/* URLでも表示月を保持する */}
}
