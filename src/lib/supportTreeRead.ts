import {collection,doc,documentId,getDocFromServer,getDocsFromServer,query,where} from './meteredFirestore';
import {auth,db} from './firebase';
import {clinicalRuntime} from './clinicalFirestore';
import {measureRead} from './readDiagnostics';
import {getMonthlyTreeCommunications} from './monthlyTreeCommunications';
import {collectOfficeTreeTexts,type TreeSourceRecord} from './deferredTreeCommunications';
import {supportDateKey} from './supportOfficeAttendance';

export async function readSupportSharedDate(officeId:string,childId:string,date:string,label='ツリー通信'){
  const owner=auth.currentUser;
  const snapshot=await measureRead(label,getDocFromServer(doc(db,'communicationRecords',[officeId,childId,date].join('~'))));
  if(!owner||auth.currentUser!==owner)throw new Error('ログイン状態が変わりました。');
  const value=snapshot.data();
  if(!value)return null;
  if(value.officeId!==officeId||value.childId!==childId||value.date!==date)throw new Error('共有記録の対象が一致しません。');
  clinicalRuntime.ingest([value]);
  return clinicalRuntime.record({officeId,childId,date});
}

/** Only explicit operations call this. An existing canonical blank wins over a legacy body. */
export async function readSupportTreeDates(childId:string,officeId:string,month:string,dates:string[]){
  if(!dates.length)return {docs:[]};
  if(!officeId||!childId||dates.some(date=>!date.startsWith(month+'-')||!supportDateKey(date,month)))throw new Error('対象の日付を確認してください。');
  const owner=auth.currentUser;
  if(!owner)throw new Error('ログイン状態を確認してください。');
  const requested:{date:string;record:{fields:{body?:string;futurePlan?:string}}|null}[]=[];
  if(dates.length===1)requested.push({date:dates[0],record:await readSupportSharedDate(officeId,childId,dates[0])});
  else for(let offset=0;offset<dates.length;offset+=30){
    const chunk=dates.slice(offset,offset+30);
    const ids=chunk.map(date=>[officeId,childId,date].join('~'));
    const snapshot=await measureRead('ツリー通信',getDocsFromServer(query(collection(db,'communicationRecords'),where(documentId(),'in',ids))));
    if(auth.currentUser!==owner)throw new Error('ログイン状態が変わりました。');
    const found=new Map(snapshot.docs.map(item=>[item.id,item.data()]));
    for(const date of chunk){
      const value=found.get([officeId,childId,date].join('~'));
      if(!value){requested.push({date,record:null});continue;}
      if(value.officeId!==officeId||value.childId!==childId||value.date!==date)throw new Error('共有記録の対象が一致しません。');
      clinicalRuntime.ingest([value]);
      requested.push({date,record:clinicalRuntime.record({officeId,childId,date})});
    }
  }
  const missing=requested.filter(({record})=>!record).map(({date})=>date);
  const legacy=missing.length?await getMonthlyTreeCommunications(childId,officeId,month,missing):null;
  if(auth.currentUser!==owner)throw new Error('ログイン状態が変わりました。');
  return {docs:[...(legacy?.docs||[]),...requested.flatMap(({date,record})=>record?[{
    id:'canonical:'+date,
    data:()=>({canonicalTree:true,date,body:record.fields.body||'',futurePlan:record.fields.futurePlan||''}),
  }]:[])]};
}

export function supportTreeTextsForDates(
  reports:TreeSourceRecord[],records:TreeSourceRecord[],child:{id?:string;offices?:string[]},
  officeId:string,month:string,dates:string[],
){
  const keys=new Set(dates.flatMap(date=>supportDateKey(date,month)||[]));
  const texts=collectOfficeTreeTexts(reports,records.filter(record=>!record.data.canonicalTree),child,officeId,month,keys);
  for(const {data} of records){
    const date=supportDateKey(data.date,month);
    if(data.canonicalTree&&date&&keys.has(date))texts[date]=data.body;
  }
  return Object.fromEntries([...keys].map(date=>[date,texts[date]||'']));
}
