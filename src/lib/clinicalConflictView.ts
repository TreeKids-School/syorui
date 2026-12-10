export type ClinicalCandidate={path:string;fields:{body?:string;futurePlan?:string}};
export const clinicalFieldLabel=(field:string)=>({body:'ツリー通信',futurePlan:'今後の予定',resultInfo:'療育を行った結果',supportContent:'療育内容',isVerified:'内容の確認',archived:'採用状態',staffId:'担当者',staffName:'担当者名',date:'日付',planMonth:'対象月',goals:'支援目標',author:'作成者'}[field]||'その他の項目');
const text=(value:unknown)=>typeof value==='string'?value:'';
export function clinicalSourceLabel(path:string){
  if(path.startsWith('reports/'))return '業務管理日誌の文章';
  if(path.startsWith('daily_reports/'))return '書類アプリの文章';
  return '以前の文章';
}
/** 同じ文章は保存場所ごとに繰り返さず、元の選択番号だけ保持する。 */
export function clinicalCandidateGroups(candidates:ClinicalCandidate[],field?:string){
  const groups:{index:number;fields:ClinicalCandidate['fields'];sources:string[]}[]=[],seen=new Map<string,number>();
  for(const [index,candidate]of candidates.entries()){
    const fields=field==='body'?{body:text(candidate.fields.body)}:field==='futurePlan'?{futurePlan:text(candidate.fields.futurePlan)}:{body:text(candidate.fields.body),futurePlan:text(candidate.fields.futurePlan)};
    const key=JSON.stringify(fields),source=clinicalSourceLabel(candidate.path),prior=seen.get(key);
    if(prior!==undefined){if(!groups[prior].sources.includes(source))groups[prior].sources.push(source);}
    else{seen.set(key,groups.length);groups.push({index,fields,sources:[source]});}
  }
  return groups;
}

const hidden=new Set(['childId','officeId','type','createdAt','updatedAt','updatedBy','schemaVersion','requestId','sourceApp']);
function businessFields(value:unknown,prefix=''):Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value))return {};
  const result:Record<string,unknown>={};
  for(const [raw,item]of Object.entries(value)){
    const path=prefix?prefix+'.'+raw:raw;
    if(path.split('.').some(part=>part.startsWith('_')||hidden.has(part)))continue;
    if(item&&typeof item==='object'&&!Array.isArray(item)){
      if('_methodName' in item){result[path]=null;continue;}
      Object.assign(result,businessFields(item,path));
    }else result[path.replace(/^content\./,'').replace(/^fields\./,'').replace(/^externalInfo$/,'body')]=item;
  }
  return result;
}
function display(field:string,value:unknown,all:Record<string,unknown>){
  if(field==='staffId')return typeof all.staffName==='string'&&all.staffName.trim()?all.staffName:'担当者未設定';
  if(field==='isVerified')return value?'確認済み':'未確認';
  if(field==='archived')return value?'対象外（アーカイブ）':'採用日';
  if(Array.isArray(value))return value.length?value.map(item=>typeof item==='string'?item:'設定あり').join('、'):'未選択';
  if(value===null||value===undefined||value==='')return '未入力';
  if(typeof value==='boolean')return value?'あり':'なし';
  return typeof value==='string'||typeof value==='number'?String(value):'設定あり';
}
/** 新旧の形（content.foo / content:{foo}）を揃え、業務上異なる項目だけを表示する。 */
export function clinicalBusinessChanges(draft:unknown,latest:unknown){
  const left=businessFields(draft),right=businessFields(latest);
  return Object.keys(left).filter(field=>JSON.stringify(left[field]??'')!==JSON.stringify(right[field]??'')).filter(field=>field!=='staffId'||left.staffName===right.staffName).map(field=>({field,label:clinicalFieldLabel(field),draft:display(field,left[field],left),latest:display(field,right[field],right)}));
}
export function clinicalBusinessItems(value:unknown){const all=businessFields(value);return Object.entries(all).filter(([field])=>field!=='staffId').map(([field,item])=>({field,label:clinicalFieldLabel(field),text:display(field,item,all)}));}

/** 入力を続けた同じ欄の通知は最新1件にまとめる。比較中の選択肢は差し替えない。 */
export function enqueueClinicalConflict<T extends {id:string;code:string;details:any}>(previous:T[],next:T,reviewedId:string|null){
  const key=(item:T)=>JSON.stringify([item.code,item.details.scope?.officeId,item.details.scope?.childId,item.details.scope?.date,item.details.path,item.details.field,Object.keys(item.details.draft||{}).sort()]);
  const index=previous.findIndex(item=>item.id===next.id||item.id!==reviewedId&&key(item)===key(next));
  return index<0?[...previous,next]:previous.map((item,i)=>i===index?next:item);
}
