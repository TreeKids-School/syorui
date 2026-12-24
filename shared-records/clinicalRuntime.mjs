// This module is copied byte-for-byte into both apps. Firebase SDK is injected,
// keeping the diary's v10 and the document app's v12 dependencies separate.
const text=value=>typeof value==='string'?value:'';
const normalize=value=>value?.toMillis?{millis:value.toMillis()}:Array.isArray(value)?value.map(normalize):value&&Object.getPrototypeOf(value)===Object.prototype?Object.fromEntries(Object.keys(value).sort().map(key=>[key,normalize(value[key])])):value;
const stable=value=>JSON.stringify(normalize(value));
const copyPlain=value=>Array.isArray(value)?value.map(copyPlain):value&&Object.getPrototypeOf(value)===Object.prototype?Object.fromEntries(Object.entries(value).map(([key,item])=>[key,copyPlain(item)])):value;
const equal=(a,b)=>stable(a)===stable(b);
const comparable=value=>value?Object.fromEntries(Object.entries(value).filter(([key])=>!['updatedAt','createdAt'].includes(key))):null;
const err=(code,message,details={})=>Object.assign(new Error(message),{code,details});
const clone=value=>JSON.parse(JSON.stringify(value));
const sharedKeys=new Set(['body','futurePlan']);
export function recordKey(scope){
  if(!scope||!['officeId','childId'].every(key=>typeof scope[key]==='string'&&/^[\w-]{1,120}$/.test(scope[key]))||!/^20\d{2}-\d{2}-\d{2}$/.test(scope.date)||!Number.isFinite(Date.parse(scope.date+'T00:00:00Z'))||new Date(scope.date+'T00:00:00Z').toISOString().slice(0,10)!==scope.date)
    throw err('clinical-scope','事業所・児童・年月日を確認してください。');
  return scope.officeId+'~'+scope.childId+'~'+scope.date;
}
// Kept in this vendored module so consumers still import a single file.
export const PLAN_PRESENCE_MAX_BYTES=700_000;
export function applyPlanPresenceChanges(previous,changes){
  const fail=()=>{throw err('clinical-plan-presence','予定の有無一覧の形式・対象を確認してください。');};
  const plain=value=>value&&Object.getPrototypeOf(value)===Object.prototype;
  if(!Array.isArray(changes)||!changes.length)fail();
  const month=changes[0]?.date?.slice(0,7);
  const checkDate=(childId,date)=>{try{recordKey({officeId:'validation',childId,date});}catch{fail();}if(date.slice(0,7)!==month)fail();};
  if(previous!==undefined&&(!plain(previous)||previous.schemaVersion!==2||typeof previous.initialized!=='boolean'||!Number.isSafeInteger(previous.generation)||previous.generation<0||!plain(previous.sources)))fail();
  if(previous?.generation===Number.MAX_SAFE_INTEGER)fail();
  for(const [childId,dates]of Object.entries(previous?.sources||{})){
    if(!plain(dates))fail();
    for(const [date,value]of Object.entries(dates)){
      checkDate(childId,date);
      if(!plain(value)||['document','diary'].some(key=>Object.hasOwn(value,key)&&typeof value[key]!=='boolean')||Object.hasOwn(value,'documentRevision')&&(!Number.isSafeInteger(value.documentRevision)||value.documentRevision<0))fail();
    }
  }
  let sources={...(previous?.sources||{})};
  for(const change of changes){
    checkDate(change.childId,change.date);
    if(!['document','diary'].includes(change.source)||typeof change.present!=='boolean'||change.source==='document'&&(!Number.isSafeInteger(change.revision)||change.revision<1))fail();
    const dates={...sources[change.childId]};
    const value={...dates[change.date],[change.source]:change.present,...(change.source==='document'?{documentRevision:change.revision}:{})};
    sources={...sources,[change.childId]:{...dates,[change.date]:value}};
  }
  const value={...previous,schemaVersion:2,initialized:previous?.initialized===true,generation:(previous?.generation||0)+1,sources};
  if(new TextEncoder().encode(JSON.stringify(value)).byteLength>PLAN_PRESENCE_MAX_BYTES)throw err('clinical-plan-presence-capacity','予定の有無一覧が容量上限に近づいたため保存を停止しました。');
  return value;
}
const dateValue=value=>typeof value==='string'?value.slice(0,10):value?.toDate?new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(value.toDate()):'';
const rowScope=data=>data?.officeId&&data?.childId&&dateValue(data.date)?{officeId:data.officeId,childId:data.childId,date:dateValue(data.date)}:null;
const reportScope=(id,data,childId)=>{const date=id.match(/(20\d{2}-\d{2}-\d{2})$/)?.[1];const officeId=data.officeId||id.slice(0,-11);return date&&officeId?{officeId,childId,date}:null;};
function leafEntries(data,prefix=''){
  return Object.entries(data).flatMap(([key,value])=>{
    const path=prefix?prefix+'.'+key:key;
    return value&&Object.getPrototypeOf(value)===Object.prototype&&Object.keys(value).length?leafEntries(value,path):[[path,value]];
  });
}
const getPath=(data,path)=>path.split('.').reduce((value,key)=>value?.[key],data);
export function createClinicalRuntime(sdk,{db,auth,app,storage,verifyDocument,maintainPlanPresence=false,initialEvidenceScope=()=>true,onConflict=()=>{},onSaved=()=>{}}){
  const bases=new Map(),recordBases=new Map(),records=new Map(),months=new Map(),inflight=new Map();
  const conflicts=new Map(), observedBases=new Map();
  const initialBases=new Map(),initialViews=new Map(),initialReads=new Map();
  const requestBindings=new Map();
  const initialMonthReads=new Map();
  const cleanSnapshots=new WeakMap(),documentBases=new WeakMap(),committedDocuments=new WeakMap(),initialReadMaps=new WeakMap();
  let account='',nextId=0,selectedOffice='';
  const uid=()=>{const current=auth.currentUser?.uid||'';if(current!==account){bases.clear();recordBases.clear();records.clear();months.clear();inflight.clear();conflicts.clear();observedBases.clear();initialBases.clear();initialViews.clear();initialReads.clear();requestBindings.clear();initialMonthReads.clear();account=current;}if(!current)throw err('clinical-auth','ログインを確認してください。');return current;};
  const refFor=scope=>sdk.doc(db,'communicationRecords',recordKey(scope));
  const capture=(ref,data,initialByScope)=>{uid();if(!bases.has(ref.path))bases.set(ref.path,{data:copyPlain(data)||null,revision:data?._clinicalRevision||0,initialByScope});};
  function rememberBase(record){
    const key=recordKey(record.scope)+'@'+record.revision;
    if(observedBases.has(key))return;
    observedBases.set(key,copyPlain(record.fields));
    if(observedBases.size>4096)observedBases.delete(observedBases.keys().next().value);
  }
  function acceptRecord(value){if(!value)return;const key=recordKey(value.scope);if(!Number.isSafeInteger(value.revision)||value.revision<1||value.officeId!==value.scope.officeId||value.childId!==value.scope.childId||value.date!==value.scope.date||value.month!==value.scope.date.slice(0,7))throw err('clinical-response','正本の対象・版番号が不正です。');rememberBase(value);if((records.get(key)?.revision||0)>value.revision)return;records.set(key,value);if(!recordBases.has(key))recordBases.set(key,value);}
  async function loadMonth(officeId,month,force=false){
    const actor=uid(),key=actor+':'+officeId+':'+month;
    if(!force&&months.has(key)&&Date.now()-months.get(key)<30_000)return;
    if(!inflight.has(key))inflight.set(key,(async()=>{
      const snapshot=await sdk.getDocsFromServer(sdk.query(sdk.collection(db,'communicationRecords'),sdk.where('officeId','==',officeId),sdk.where('month','==',month)));
      if(auth.currentUser?.uid!==actor)throw err('clinical-auth','アカウントが変わりました。');
      snapshot.docs.forEach(item=>acceptRecord(item.data()));months.set(key,Date.now());
    })().finally(()=>inflight.delete(key)));
    return inflight.get(key);
  }
  function sourceScopes(ref,data,officeHint=selectedOffice){
    if(!data)return [];
    if(ref.parent.id==='daily_reports'){const scope=rowScope(data);return scope?[scope]:[];}
    if(ref.parent.id==='reports')return [...new Set([...Object.keys(data.results||{}),...(data.children||[]).map(child=>child.id).filter(Boolean)])].map(childId=>reportScope(ref.id,{...data,officeId:data.officeId||ref.id.slice(0,-11)||officeHint},childId)).filter(Boolean);
    if(ref.parent.id==='tree_communications'){const scope=reportScope(ref.id,{...data,officeId:data.officeId||ref.id.slice(0,-11)||officeHint},ref.path.split('/')[1]);return scope?[scope]:[];}
    return [];
  }
  function initialFields(scope,readBases=initialViews){return readBases?.get(recordKey(scope))?.fields||{};}
  function projectData(ref,data,officeHint=selectedOffice,readBases=initialViews){
    if(!data)return data;
    if(ref.parent.id==='daily_reports'){
      const scope=rowScope(data);if(!scope)return data;
      if(!recordBases.has(recordKey(scope)))recordBases.set(recordKey(scope),records.get(recordKey(scope))||null);
      const record=records.get(recordKey(scope));
      const detached=data._sharedScope&&recordKey(data._sharedScope)!==recordKey(scope);
      if(record||detached)return {...data,externalInfo:text(record?.fields.body),content:{...data.content,externalInfo:text(record?.fields.body),futurePlan:text(record?.fields.futurePlan)}};
      const fields={body:text(data.content?.externalInfo??data.externalInfo),futurePlan:text(data.content?.futurePlan),...initialFields(scope,readBases)};
      return {...data,externalInfo:fields.body,content:{...data.content,externalInfo:fields.body,futurePlan:fields.futurePlan}};
    }
    if(ref.parent.id==='reports'){
      const result={...data,results:{...data.results}};
      const date=ref.id.match(/(20\d{2}-\d{2}-\d{2})$/)?.[1],officeId=data.officeId||ref.id.slice(0,-11)||officeHint;
      if(date&&officeId)for(const childId of new Set([...Object.keys(data.results||{}),...(data.children||[]).map(child=>child.id).filter(Boolean)])){const key=recordKey({officeId,childId,date});if(!recordBases.has(key))recordBases.set(key,records.get(key)||null);}
      if(date&&officeId)for(const scope of sourceScopes(ref,data,officeHint)){const fields=initialFields(scope,readBases),id=scope.childId;result.results[id]={...result.results[id],...(Object.hasOwn(fields,'body')?{D:fields.body}:{}),...(Object.hasOwn(fields,'futurePlan')?{futurePlan:fields.futurePlan,future_plan:fields.futurePlan}:{})};}
      if(date&&officeId)for(const record of records.values())if(record.scope.date===date&&record.scope.officeId===officeId){const id=record.scope.childId;result.results[id]={...result.results[id],D:text(record.fields.body),futurePlan:text(record.fields.futurePlan),future_plan:text(record.fields.futurePlan),__revision:record.revision};}
      return result;
    }
    if(ref.parent.id==='tree_communications'){
      const childId=ref.path.split('/')[1],scope=reportScope(ref.id,{...data,officeId:data.officeId||ref.id.slice(0,-11)||officeHint},childId),record=scope&&records.get(recordKey(scope));
      if(record)return {...data,tree_comm_text:text(record.fields.body),future_plan:text(record.fields.futurePlan),futurePlan:text(record.fields.futurePlan),...(data.results?{results:{...data.results,[childId]:{...data.results[childId],D:text(record.fields.body)}}}:{})};
      const fields=scope&&initialFields(scope,readBases);
      return fields?{...data,...(Object.hasOwn(fields,'body')?{tree_comm_text:fields.body}:{}),...(Object.hasOwn(fields,'futurePlan')?{future_plan:fields.futurePlan,futurePlan:fields.futurePlan}:{})}:data;
    }
    return data;
  }
  function projected(snapshot,officeHint,includeShared=true){
    const data=snapshot.exists()?snapshot.data():null;
    const initialByScope=new Map(sourceScopes(snapshot.ref,data,officeHint).map(scope=>[recordKey(scope),initialViews.get(recordKey(scope))]));
    capture(snapshot.ref,data,initialByScope);
    const wrapped=new Proxy(snapshot,{get(target,key){if(key==='data')return ()=>includeShared?projectData(snapshot.ref,copyPlain(data),officeHint,initialByScope):copyPlain(data);const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}});
    initialReadMaps.set(wrapped,initialByScope);
    if(snapshot.ref.parent.id==='daily_reports')cleanSnapshots.set(wrapped,{actor:uid(),owner:auth.currentUser,ref:snapshot.ref,data:copyPlain(data),initialByScope,metadata:{...snapshot.metadata}});
    return wrapped;
  }
  function checkDocumentOwner(entry){
    if(entry.actor!==uid()||entry.owner!==auth.currentUser)throw err('clinical-auth','読込後にログイン状態が変わりました。書類を読み直してください。');
    if(selectedOffice&&selectedOffice!==entry.scope.officeId)throw err('clinical-scope','読込後に事業所が変わりました。');
  }
  function acceptCleanDocument(snapshot,expectedScope){
    const read=cleanSnapshots.get(snapshot);
    if(!read)throw err('clinical-base','この保存窓口で読み込んだ書類のスナップショットが必要です。');
    if(read.actor!==uid()||read.owner!==auth.currentUser)throw err('clinical-auth','読込後にログイン状態が変わりました。');
    if(!read.data||read.metadata.fromCache||read.metadata.hasPendingWrites)throw err('clinical-base','サーバーで確認済みの書類を読み込んでください。');
    if(read.ref.firestore&&read.ref.firestore!==db)throw err('clinical-scope','読込元のデータベースが一致しません。');
    const scope=rowScope(read.data);
    if(recordKey(scope)!==recordKey(expectedScope))throw err('clinical-scope','読み込んだ書類の児童・日付・事業所が一致しません。');
    const revision=read.data._clinicalRevision??0;
    if(!Number.isSafeInteger(revision)||revision<0)throw err('clinical-base','書類の版番号が不正です。');
    const entry={...read,scope:clone(scope),revision};
    checkDocumentOwner(entry);
    // An editor owns its handle. Do not mutate the runtime-wide baseline:
    // another still-open editor must keep its older comparison document.
    return makeDocumentBase(entry);
  }
  function makeDocumentBase(entry){
    const handle=Object.freeze({path:entry.ref.path,scope:Object.freeze(clone(entry.scope)),revision:entry.revision});
    documentBases.set(handle,entry);
    return handle;
  }
  function advanceDocumentBase(handle,result,expectedScope){
    const entry=documentBases.get(handle);
    if(!entry)throw err('clinical-base','元の編集画面の書類基準が必要です。');
    checkDocumentOwner(entry);
    const proof=committedDocuments.get(result)?.get(entry.ref.path);
    if(!proof||!proof.origins.has(handle)||!equal(comparable(proof.before),comparable(entry.data)))throw err('clinical-base','この編集基準で確定した保存結果が必要です。');
    if(proof.actor!==entry.actor||proof.owner!==entry.owner)throw err('clinical-auth','保存後にログイン状態が変わりました。');
    const scope=rowScope(proof.after),target=expectedScope??entry.scope;
    if(recordKey(scope)!==recordKey(target)||scope.officeId!==entry.scope.officeId||scope.childId!==entry.scope.childId)throw err('clinical-scope','確定した書類の児童・日付・事業所を明示してください。');
    return makeDocumentBase({...entry,scope:clone(scope),data:copyPlain(proof.after),revision:proof.revision});
  }
  function acceptCreatedDocument(result,ref,expectedScope){
    const proof=committedDocuments.get(result)?.get(ref?.path);
    if(!proof||proof.before)throw err('clinical-base','この保存窓口で新規作成が確定した書類の結果が必要です。');
    const scope=rowScope(proof.after);
    if(ref.parent.id!=='daily_reports'||recordKey(scope)!==recordKey(expectedScope)||(ref.firestore&&ref.firestore!==db))throw err('clinical-scope','新規作成した書類の保存先・対象が一致しません。');
    const entry={actor:proof.actor,owner:proof.owner,ref,scope:clone(scope),data:copyPlain(proof.after),revision:proof.revision};
    checkDocumentOwner(entry);
    return makeDocumentBase(entry);
  }
  async function decorate(snapshot,officeHint=selectedOffice,refreshInitial=false,{canonicalLoaded=false}={}){
    const docs=snapshot.docs||[snapshot],scopes=new Set();
    for(const item of docs){const data=item.exists()?item.data():null;if(!data)continue;
      let officeId=data.officeId,month=data.planMonth||dateValue(data.date).slice(0,7);
      if(item.ref.parent.id==='reports'||item.ref.parent.id==='tree_communications'){const date=item.id.match(/(20\d{2}-\d{2}-\d{2})$/)?.[1];officeId ||= item.id.slice(0,-11)||officeHint;month=date?.slice(0,7);}
      if(['daily_reports','reports','tree_communications'].includes(item.ref.parent.id)&&officeId&&month)scopes.add(officeId+'|'+month);
    }
    // A live report listener already subscribes to the canonical records for
    // this day. Reuse that snapshot instead of polling the whole month whenever
    // a lease or an unrelated report field changes.
    if(!canonicalLoaded)await Promise.all([...scopes].map(key=>loadMonth(...key.split('|'))));
    const initialScopes=new Map();
    for(const item of docs)for(const scope of sourceScopes(item.ref,item.exists()?item.data():null,officeHint))if(!records.has(recordKey(scope))&&initialEvidenceScope(scope,item.ref)===true)initialScopes.set(recordKey(scope),scope);
    await Promise.all([...initialScopes.values()].map(scope=>readInitialEvidence(scope,docs,refreshInitial)));
    if(officeHint&&selectedOffice!==officeHint)throw err('clinical-scope','読込中に事業所が変わりました。');
    if(!snapshot.docs)return projected(snapshot,officeHint);
    const wrapped=snapshot.docs.map(item=>projected(item,officeHint));
    return new Proxy(snapshot,{get(target,key){if(key==='docs')return wrapped;if(key==='forEach')return callback=>wrapped.forEach(callback);const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}});
  }
  async function legacyRefs(scope,reuseMonth=false){
    const monthKey=uid()+':'+scope.officeId+':'+scope.childId+':'+scope.date.slice(0,7);
    const cached=initialMonthReads.get(monthKey);
    let promise=reuseMonth&&cached&&Date.now()-cached.at<30_000?cached.promise:null;
    if(!promise){promise=sdk.getDocsFromServer(sdk.query(sdk.collection(db,'daily_reports'),sdk.where('officeId','==',scope.officeId),sdk.where('childId','==',scope.childId),sdk.where('planMonth','==',scope.date.slice(0,7))));if(reuseMonth){const entry={at:Date.now(),promise};initialMonthReads.set(monthKey,entry);promise.catch(()=>{if(initialMonthReads.get(monthKey)===entry)initialMonthReads.delete(monthKey);});}}
    const snapshot=await promise;
    return [...[scope.date,scope.officeId+'_'+scope.date].flatMap(id=>[sdk.doc(db,'reports',id),sdk.doc(db,'children',scope.childId,'app_categories','書類管理','tree_communications',id)]),
      ...snapshot.docs.filter(item=>dateValue(item.data().date)===scope.date).map(item=>item.ref)];
  }
  function legacyFields(path,value,scope){
    const collection=path.split('/').at(-2);
    return collection==='daily_reports'?{body:text(value.content?.externalInfo??value.externalInfo),futurePlan:text(value.content?.futurePlan)}:
      collection==='reports'?{body:text(value.results?.[scope.childId]?.D),futurePlan:text(value.results?.[scope.childId]?.futurePlan??value.results?.[scope.childId]?.future_plan)}:
      {body:text(value.tree_comm_text),futurePlan:text(value.future_plan??value.futurePlan)};
  }
  function eligibleLegacy(value,scope,key){
    return !!value&&(!value.officeId||value.officeId===scope.officeId)&&(!value._sharedScope||recordKey(value._sharedScope)===key);
  }
  function initialSource(ref,value,scope){
    const key=recordKey(scope),actual=ref.parent.id==='daily_reports'&&rowScope(value);
    const eligible=eligibleLegacy(value,scope,key)&&(ref.parent.id!=='daily_reports'||actual&&recordKey(actual)===key);
    return {path:ref.path,fields:eligible?legacyFields(ref.path,value,scope):{body:'',futurePlan:''}};
  }
  function initialEvidence(scope,sources){
    const sorted=[...sources].sort((a,b)=>a.path.localeCompare(b.path)),fields={};
    for(const field of sharedKeys){const values=[...new Set(sorted.map(source=>source.fields[field]).filter(Boolean))];if(values.length<=1)fields[field]=values[0]||'';}
    return {scope:clone(scope),sources:copyPlain(sorted),fields};
  }
  async function readInitialEvidence(scope,known=[],force=false){
    const key=recordKey(scope),actor=uid(),owner=auth.currentUser,office=selectedOffice;
    const relevant=known.filter(item=>sourceScopes(item.ref,item.exists()?item.data():null,office).some(value=>recordKey(value)===key));
    const cached=initialViews.get(key);
    if(!force&&cached&&relevant.every(item=>equal(initialSource(item.ref,item.exists()?item.data():null,scope),cached.sources.find(source=>source.path===item.ref.path))))return cached;
    if(initialReads.has(key)){const pending=initialReads.get(key);if(!known.length)return pending;await pending;return readInitialEvidence(scope,known,force);}
    const promise=(async()=>{
      const refs=await legacyRefs(scope,true),knownByPath=new Map(known.map(item=>[item.ref.path,item]));
      for(const item of relevant)if(!refs.some(ref=>ref.path===item.ref.path))refs.push(item.ref);
      const sources=await Promise.all(refs.map(async ref=>{const snapshot=knownByPath.get(ref.path)||await sdk.getDocFromServer(ref);return initialSource(ref,snapshot.exists()?snapshot.data():null,scope);}));
      if(auth.currentUser?.uid!==actor||auth.currentUser!==owner)throw err('clinical-auth','読込中にアカウントが変わりました。');
      if(office&&selectedOffice!==office)throw err('clinical-scope','読込中に事業所が変わりました。');
      const evidence=initialEvidence(scope,sources);initialViews.set(key,evidence);
      if(!initialBases.has(key))initialBases.set(key,evidence);
      return evidence;
    })().finally(()=>{if(initialReads.get(key)===promise)initialReads.delete(key);});
    initialReads.set(key,promise);return promise;
  }
  function initialSourceChanged(before,after,field){
    const old=new Map((before||[]).map(source=>[source.path,text(source.fields[field])]));
    const current=new Map((after||[]).map(source=>[source.path,text(source.fields[field])]));
    const oldValues=new Set([...old.values()].filter(Boolean));
    for(const [path,value]of old)if(value!==(current.get(path)||''))return true;
    for(const [path,value]of current)if(!old.has(path)&&value&&!oldValues.has(value))return true;
    return false;
  }
  const remembered=new Map();
  const draftKey=request=>{const scope=request.edits.find(edit=>edit.scope)?.scope;return 'clinical-pending-v1:'+request.actor+':'+app+':'+(scope?recordKey(scope):'metadata')+':'+request.id;};
  const intent=request=>stable({actor:request.actor,app:request.app,bootstrap:request.bootstrap,edits:request.edits.map(edit=>({...edit,ref:edit.ref?.path}))});
  function rememberDraft(request){
    if(storage&&request.edits.some(edit=>edit.scope)){storage.setItem(draftKey(request),JSON.stringify({...request,edits:request.edits.map(edit=>({...edit,ref:edit.ref?.path}))}));}
    remembered.set(request.id,request);
  }
  function notify(error,request,verify){
    error.details.requestId=request.id;
    // A metadata conflict can belong to the same atomic body edit.
    if(!error.details.scope)error.details.scope=request.edits.find(edit=>edit.scope)?.scope;
    conflicts.set(request.id,{error,request,verify});onConflict({id:request.id,code:error.code,message:error.message,details:error.details});
  }
  function makeRequest(operations,expects,transactionBases,fieldBases){
    const actor=uid(),id=globalThis.crypto?.randomUUID?.()||'clinical_'+Date.now()+'_'+(++nextId);
    const edits=[];
    for(const operation of operations){
      const {ref,method,data,options,documentBase}=operation;
      let base=transactionBases?.get(ref.path)||bases.get(ref.path);
      if(documentBase!==undefined){
        const entry=documentBases.get(documentBase);
        if(!entry)throw err('clinical-base','同じ保存窓口で受け入れた書類の編集基準が必要です。');
        checkDocumentOwner(entry);
        if(ref.parent.id!=='daily_reports'||entry.ref.path!==ref.path)throw err('clinical-scope','編集基準と保存先の書類が一致しません。');
        if(operation.args)throw err('clinical-patch','書類の編集基準には通常の変更項目を指定してください。');
        base={data:entry.data,revision:entry.revision,initialByScope:entry.initialByScope};
      }
      if(maintainPlanPresence&&['communicationRecords','futurePlanSubmissions','summary_plan_presence'].includes(ref.parent.id))throw err('clinical-plan-presence','正本と予定一覧への直接保存はできません。共通保存窓口を使用してください。');
      if(operation.args){
        // Variadic FieldPath is used only for the existing lock fields. A body
        // written by FieldPath must not bypass the canonical contract.
        if(ref.parent.id==='reports'&&!String(data?._internalPath?.segments?.[0]||'').startsWith('activeLocks'))throw err('clinical-patch','本文を含むFieldPath更新には対応していません。');
        edits.push({...operation,method:'rawUpdate'});continue;
      }
      const clinical=['daily_reports','reports','tree_communications'].includes(ref.parent.id);
      if(!clinical){
        if(ref.parent.id==='monthly_staff_assignments'&&data?.assignments){
          const before=base?.data?.assignments||{},changes={},expectedAssignments={};
          for(const childId of new Set([...Object.keys(before),...Object.keys(data.assignments)]))if(before[childId]!==data.assignments[childId]){changes[childId]=data.assignments[childId]||'';expectedAssignments[childId]=before[childId]||'';}
          edits.push({...operation,assignmentChanges:changes,expectedAssignments});
        }else edits.push(operation);
        continue;
      }
      if(ref.parent.id==='daily_reports'){
        const source=base?.data;
        if(!base&&method!=='set')throw err('clinical-base','保存前に対象の書類を読み込んでください。');
        const next={...source,...data},scope=rowScope(next||source);recordKey(scope);
        const first=base?.initialByScope?.get(recordKey(scope))||initialBases.get(recordKey(scope));
        const oldScope=source&&rowScope(source);
        if(oldScope&&oldScope.childId!==scope.childId||oldScope&&oldScope.officeId!==scope.officeId)throw err('clinical-scope','保存先の児童・事業所は変更できません。');
        // A date change is metadata, never a request to copy the prior body/plan.
        const moving=oldScope&&oldScope.date!==scope.date;
        const patch={},own={};
        if(moving)own._sharedScope=source._sharedScope||oldScope;
        for(const [path,value] of leafEntries(data||{})){
          if(['updatedAt','_clinicalRevision'].includes(path))continue;
          if(path.startsWith('content.futurePlan.')||path.startsWith('content.externalInfo.')||path.startsWith('externalInfo.'))throw err('clinical-patch','本文と今後の予定は文字列で指定してください。');
          const shared=path==='externalInfo'||path==='content.externalInfo'?'body':path==='content.futurePlan'?'futurePlan':null;
          if(shared){
            if(typeof value!=='string'||value.length>100_000)throw err('clinical-patch','本文と今後の予定の形式・長さを確認してください。');
            if(moving)continue;
            const canonical=recordBases.get(recordKey(scope));
            const previous=canonical?text(canonical.fields[shared]):Object.hasOwn(first?.fields||{},shared)?first.fields[shared]:text(shared==='body'?source?.content?.externalInfo??source?.externalInfo:source?.content?.futurePlan);
            // An import supplies only its explicitly selected shared fields.
            // Restoring an old value still needs the preview's revision check.
            if(text(value)!==previous||expects?.has(recordKey(scope)))patch[shared]=text(value);
          }else if(!equal(getPath(source,path),value))own[path]=value;
        }
        if(method==='delete'||Object.keys(own).length||Object.keys(patch).length)edits.push({ref,method:method==='delete'?'delete':'clinicalRow',data:own,scope,oldScope,patch,
          expected:base?.data?{revision:base.revision,data:base.data}:null,...(first?{initialEvidence:first}:{}),...(fieldBases?.has(recordKey(scope))?{baseFields:fieldBases.get(recordKey(scope))}:{}),expectedRevision:expects?.get(recordKey(scope))??recordBases.get(recordKey(scope))?.revision??0});
        continue;
      }
      // Old mirrors must not be a second save window. Only explicitly changed
      // shared fields from a loaded report can be translated to the canonical key.
      const own={};
      for(const [path,value] of leafEntries(data||{})){
        const match=path.match(/^results\.([\w-]+)\.(D|futurePlan|future_plan)$/);
        if(match){const scope=reportScope(ref.id,{...base?.data,...data},match[1]);recordKey(scope);
          if(!base)throw err('clinical-base','編集開始時の本文を確認できません。');
          const field=match[2]==='D'?'body':'futurePlan',canonical=recordBases.get(recordKey(scope));
          const first=base?.initialByScope?.get(recordKey(scope))||initialBases.get(recordKey(scope));
          const previous=canonical?text(canonical.fields[field]):Object.hasOwn(first?.fields||{},field)?first.fields[field]:text(getPath(base.data,path));
          if(text(value)!==previous||expects?.has(recordKey(scope)))edits.push({method:'shared',scope,patch:{[field]:text(value)},...(first?{initialEvidence:first}:{}),...(fieldBases?.has(recordKey(scope))?{baseFields:fieldBases.get(recordKey(scope))}:{}),expectedRevision:expects?.get(recordKey(scope))??canonical?.revision??0});
        }else if(ref.parent.id==='tree_communications'&&['tree_comm_text','future_plan','futurePlan'].includes(path)){
          throw err('clinical-legacy-write','旧共有先への本文保存を止めました。共通の保存窓口を使用してください。');
        }else if(!equal(getPath(base?.data,path),value))own[path]=value;
      }
      if(Object.keys(own).length)edits.push({...operation,data:own,expected:base?.data||null,method:method==='delete'?'delete':'updateLeaves'});
    }
    return {id,actor,app,edits:copyPlain(edits)};
  }
  async function execute(request,verify=async()=>{}){
    const executionOwner=auth.currentUser;
    let rowNoops=new Map();
    if(request.edits.length)rememberDraft(request);
    const submitted=request;
    const submittedDraft=storage?.getItem(draftKey(submitted));
    try{
      const result=await sdk.runTransaction(db,async tx=>{
        rowNoops=new Map();
        if(uid()!==request.actor)throw err('clinical-auth','アカウントが変わりました。');
        await verify(tx);
        if(!request.edits.length)return [];
        if(request.edits.some(edit=>edit.scope)){
          const prior=[...remembered.values()].find(value=>value.id!==request.id&&intent(value)===intent(request));
          if(prior)request=prior;
        }
        rememberDraft(request);
        const scopeMap=new Map();
        for(const edit of request.edits)if(edit.scope){
          const key=recordKey(edit.scope);
          if(!scopeMap.has(key))scopeMap.set(key,{scope:edit.scope,patch:{},expectedRevision:edit.expectedRevision});
          const entry=scopeMap.get(key);
          if(Object.keys(edit.patch||{}).length){
            if(Object.keys(entry.patch).length&&entry.expectedRevision!==edit.expectedRevision)throw err('clinical-base','保存する欄の編集開始時点が一致しません。再読込してください。');
            entry.expectedRevision=edit.expectedRevision;
            for(const field of Object.keys(edit.patch)){
              if(Object.hasOwn(entry.patch,field)&&(!equal(entry.patch[field],edit.patch[field])||entry.baseFields?.[field]!==edit.baseFields?.[field]||!equal(entry.initialByField?.[field],edit.initialEvidence)))throw err('clinical-base','同じ欄に異なる保存内容・編集基準が指定されています。');
              if(typeof edit.baseFields?.[field]==='string')(entry.baseFields??={})[field]=edit.baseFields[field];
              if(edit.initialEvidence)(entry.initialByField??={})[field]=edit.initialEvidence;
            }
            Object.assign(entry.patch,edit.patch);
          }
        }
        const legacy=new Map();
        if(verifyDocument)for(const entry of new Map([...scopeMap.values()].map(value=>[value.scope.officeId+'~'+value.scope.childId,value])).values())await verifyDocument(tx,entry.scope);
        if(!scopeMap.size&&!request.edits.some(edit=>edit.method==='updateLeaves'||edit.ref?.parent.id==='monthly_staff_assignments')){for(const edit of request.edits){if(edit.method==='delete')tx.delete(edit.ref);else if(edit.method==='rawUpdate')tx.update(edit.ref,edit.data,...edit.args);else tx[edit.method](edit.ref,edit.data,...(edit.options?[edit.options]:[]));}return [];}
        // Discovery never writes. Every discovered source is re-read by tx.
        for(const [key,entry]of scopeMap)if(Object.keys(entry.patch).length&&entry.expectedRevision===0){
          const refs=await legacyRefs(entry.scope);
          for(const edit of request.edits)if(edit.ref?.parent.id==='daily_reports'&&edit.scope&&recordKey(edit.scope)===key&&!refs.some(ref=>ref.path===edit.ref.path))refs.push(edit.ref);
          legacy.set(key,refs);
        }
        const receiptRef=sdk.doc(db,'communicationOperations',request.id),receipt=await tx.get(receiptRef);
        const encoded=new TextEncoder().encode(stable({actor:request.actor,app:request.app,bootstrap:request.bootstrap,edits:request.edits.map(edit=>({...edit,ref:edit.ref?.path}))}));
        const signature=[...new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',encoded))].map(value=>value.toString(16).padStart(2,'0')).join('');
        if(receipt.exists()){
          if(receipt.data().signature!==signature)throw err('clinical-request','同じ受付番号を別の内容には使えません。');
          const result=[];
          rowNoops=new Map(Object.entries(receipt.data().rowNoops||{}));
          for(const value of receipt.data().records||[]){
            const key=recordKey(value.scope),snapshot=await tx.get(refFor(value.scope)),canonical=snapshot.data();
            const oldFields=observedBases.get(key+'@'+value.revision);
            // Do not fill a missing field from an unrelated revision on replay.
            if(canonical?.revision===value.revision)result.push(canonical);
            else if(oldFields)result.push({...value,fields:{...oldFields,...value.fields}});
          }
          return result;
        }
        const reads=new Map();
        const read=async ref=>{if(!reads.has(ref.path))reads.set(ref.path,await tx.get(ref));return reads.get(ref.path);};
        const updated=[], observed=[];
        for(const [key,entry]of scopeMap){
          const snapshot=await read(refFor(entry.scope)),current=snapshot.exists()?snapshot.data():null;
          if(current&&recordKey(current.scope)!==key)throw err('clinical-scope','正本の保存先が一致しません。');
          if(Object.keys(entry.patch).length){
            const revision=current?.revision||0;
            const conflict=conflictingFields=>err('clinical-conflict','最新版と下書きを確認してください。',{scope:entry.scope,latest:current,draft:entry.patch,expectedRevision:entry.expectedRevision,...(conflictingFields?{conflictingFields}:{})});
            if(!current&&revision!==entry.expectedRevision)throw conflict();
            if(current){
              // The editor's field baseline can be older than its last receipt.
              // For another revision, do not guess if no exact base was observed.
              const before=observedBases.get(key+'@'+entry.expectedRevision);
              const conflictingFields=Object.entries(entry.patch).filter(([field,value])=>{
                if(equal(current.fields?.[field],value))return false;
                const initial=entry.expectedRevision===0&&entry.initialByField?.[field]?.fields;
                if(revision!==entry.expectedRevision&&!before&&!Object.hasOwn(initial||{},field))return true;
                const editorBase=entry.baseFields?.[field];
                return editorBase!==undefined?!equal(current.fields?.[field],editorBase):
                  revision!==entry.expectedRevision&&!equal(current.fields?.[field],before?before[field]:initial[field]);
              }).map(([field])=>field);
              if(conflictingFields.length)throw conflict(conflictingFields);
            }
            let carry={};
            if(!current&&legacy.has(key)){
              const sources=[];
              for(const ref of legacy.get(key)){
                const value=(await read(ref)).data();
                sources.push(initialSource(ref,value,entry.scope));
              }
              const evidence=initialEvidence(entry.scope,sources),candidates=evidence.sources.filter(source=>source.fields.body||source.fields.futurePlan);
              const bootstrap=request.bootstrap?.[key];
              const shown=bootstrap?.sources||bootstrap?.candidates,choices=bootstrap?.choices||{},validChoices={},validApprovedEdits=[];
              let undecided=null,reason='different-sources';
              for(const field of sharedKeys){
                const values=[...new Set(candidates.map(item=>item.fields[field]).filter(Boolean))];
                const edited=Object.hasOwn(entry.patch,field),approved=shown&&!initialSourceChanged(shown,evidence.sources,field);
                const choiceAvailable=evidence.sources.some(source=>source.fields[field]===choices[field]);
                const editedApproved=edited&&approved&&bootstrap?.approvedEdits?.includes(field);
                if(approved&&Object.hasOwn(choices,field)&&choiceAvailable)validChoices[field]=choices[field];
                if(editedApproved)validApprovedEdits.push(field);
                if(values.length>1&&!editedApproved&&(!approved||!choiceAvailable))undecided??=field;
                if(edited){
                  const sameFinal=values.length<=1&&entry.patch[field]===(values[0]||'');
                  if(!approved&&!sameFinal){
                    const before=entry.initialByField?.[field],displayed=entry.baseFields?.[field];
                    if(before&&recordKey(before.scope)!==key)throw err('clinical-scope','初回の編集基準と保存先が一致しません。');
                    const changed=before&&initialSourceChanged(before.sources,evidence.sources,field);
                    const staleDisplay=displayed!==undefined&&Object.hasOwn(before?.fields||{},field)&&displayed!==before.fields[field];
                    const missingBase=!before&&(values.length>0||displayed!==undefined&&displayed!==(values[0]||''));
                    if(changed||staleDisplay||missingBase){undecided??=field;reason=missingBase?'missing-base':'source-changed';}
                  }
                }else if(Object.hasOwn(choices,field)&&!approved&&!(values.length<=1&&choices[field]===(values[0]||''))){undecided??=field;reason='source-changed';}
                else if(values.length===1)carry[field]=values[0];
                else if(values.length>1&&approved&&choiceAvailable)carry[field]=choices[field];
              }
              if(undecided){
                const proof=entry.initialByField?.[undecided];
                const cleared=evidence.sources.filter(source=>!source.fields[undecided]&&proof?.sources.some(before=>before.path===source.path&&before.fields[undecided]));
                const pool=candidates.length?[...candidates,...cleared]:evidence.sources;
                const options=pool.filter((item,index)=>pool.findIndex(row=>row.fields[undecided]===item.fields[undecided])===index);
                const label=undecided==='body'?'通信本文':'今後の予定',editedField=Object.hasOwn(entry.patch,undecided);
                throw err('clinical-initial-choice',reason==='source-changed'?'編集中に「'+label+'」の元の内容が変わりました。下書きを残して確認してください。':reason==='missing-base'?'「'+label+'」の編集開始時点を確認できません。元の内容と下書きを確認してください。':'保存先に異なる「'+label+'」があります。内容を確認してください。',{
                  scope:entry.scope,candidates:options,allCandidates:candidates,initialSources:evidence.sources,choices:validChoices,approvedEdits:validApprovedEdits,field:undecided,editedField,reason,draft:entry.patch
                });
              }
            }
            const fields={body:'',futurePlan:'',...current?.fields,...carry,...entry.patch};
            const changed=Object.fromEntries(Object.entries(fields).filter(([field,value])=>!equal(current?.fields?.[field],value)));
            if(Object.keys(changed).length)updated.push({scope:entry.scope,officeId:entry.scope.officeId,childId:entry.scope.childId,date:entry.scope.date,month:entry.scope.date.slice(0,7),revision:(current?.revision||0)+1,fields,previous:current,changed});
            else if(current)observed.push(current);
          }
        }
        for(const edit of request.edits)if(edit.method==='clinicalRow'||edit.ref?.parent.id==='daily_reports'&&edit.method==='delete'){
          const snapshot=await read(edit.ref),current=snapshot.exists()?snapshot.data():null;
          if((current?._clinicalRevision||0)!==(edit.expected?.revision||0)||!equal(comparable(current),comparable(edit.expected?.data||null))){
            // Accept an exact business-value replay, never a partial match.
            const desired=copyPlain(edit.expected?.data||{});
            for(const [path,value]of Object.entries(edit.data||{})){const parts=path.split('.');let node=desired;for(const part of parts.slice(0,-1))node=node[part]||={};node[parts.at(-1)]=value;}
            const business=value=>{const result=comparable(value);if(result)delete result._clinicalRevision;return result;};
            if(edit.method==='clinicalRow'&&current&&equal(business(current),business(desired)))rowNoops.set(edit.ref.path,copyPlain(current));
            else throw err('clinical-row-conflict','書類の行が更新されています。入力と最新版を残して保存を停止しました。',{scope:edit.scope,path:edit.ref.path,latest:current,draft:edit.data});
          }
        }
        for(const edit of request.edits)if(edit.method==='updateLeaves'){
          const snapshot=await read(edit.ref),current=snapshot.data()||{};
          for(const path of Object.keys(edit.data))if(!['updatedAt','createdAt'].includes(path)&&!equal(getPath(current,path),getPath(edit.expected,path)))throw err('clinical-metadata-conflict','変更した項目が他の画面で更新されています。保存を停止しました。',{path:edit.ref.path,latest:current,draft:edit.data});
        }
        // Adoption, date changes and future saves share a single committed task
        // index. Re-read attendance and assignment; never infer completion from UI.
        const taskWrites=[],groups=new Map(),assignmentWrites=new Map();
        for(const edit of request.edits)if(edit.scope&&(Object.hasOwn(edit.patch||{},'futurePlan')||edit.ref?.parent.id==='daily_reports'&&(edit.method==='delete'||!edit.expected||Object.hasOwn(edit.data,'archived')||edit.oldScope?.date!==edit.scope.date))){const groupKey=edit.scope.officeId+'~'+edit.scope.childId+'~'+edit.scope.date.slice(0,7);if(!groups.has(groupKey))groups.set(groupKey,{scope:edit.scope,edits:[]});groups.get(groupKey).edits.push(edit);}
        for(const edit of request.edits)if(edit.assignmentChanges){
          const current=(await read(edit.ref)).data()||{},next={...current.assignments};
          for(const [childId,value]of Object.entries(edit.assignmentChanges)){
            if((current.assignments?.[childId]||'')!==edit.expectedAssignments[childId])throw err('clinical-metadata-conflict','担当スタッフが更新されています。再確認してください。',{path:edit.ref.path,latest:current,draft:edit.assignmentChanges});
            if(value)next[childId]=value;else delete next[childId];
          }
          assignmentWrites.set(edit.ref.path,next);
          const officeId=edit.ref.path.split('/')[1],month=edit.ref.id;
          for(const [childId,value]of Object.entries(edit.assignmentChanges))groups.set(officeId+'~'+childId+'~'+month,{scope:{officeId,childId,date:month+'-01'},edits:[],assignedOverride:value});
        }
        for(const group of groups.values()){
          const {scope,edits}=group;
          const month=scope.date.slice(0,7),indexRef=sdk.doc(db,'offices',scope.officeId,'document_task_index',scope.childId+'_'+month),index=await read(indexRef),previous=index.data()||{};
          const assignment=await read(sdk.doc(db,'offices',scope.officeId,'monthly_staff_assignments',month));
          const staffId=group.assignedOverride??assignment.data()?.assignments?.[scope.childId]??'',oldStaff=previous.staffId||'';
          const recordDates={...previous.recordDates};
          // A first index may be initialized only from records already loaded
          // for this scope. It contains identifiers, never communication text.
          for(const [path,base]of bases){const identity=rowScope(base.data);if(path.startsWith('daily_reports/')&&identity?.officeId===scope.officeId&&identity.childId===scope.childId&&identity.date.startsWith(month)){
            const snapshot=await read(sdk.doc(db,path)),row=snapshot.data(),actual=rowScope(row),id=path.split('/').at(-1);
            delete recordDates[id];
            if(actual?.officeId===scope.officeId&&actual.childId===scope.childId&&actual.date.startsWith(month)&&row.archived!==true)recordDates[id]=actual.date;
          }}
          for(const edit of edits)if(edit.ref?.parent.id==='daily_reports'){
            delete recordDates[edit.ref.id];
            if(edit.method!=='delete'&&(edit.data.archived??edit.expected?.data?.archived)!==true)recordDates[edit.ref.id]=edit.scope.date;
          }
          const adoptedDates=[];
          const knownBindings=previous.recordDates||Object.keys(recordDates).length||edits.some(edit=>edit.ref?.parent.id==='daily_reports');
          for(const date of new Set([...Object.values(recordDates),...(!knownBindings?previous.adoptedDates||[]:[])])){
            let report=await read(sdk.doc(db,'reports',scope.officeId+'_'+date));
            if(!report.exists())report=await read(sdk.doc(db,'reports',date));
            const daily=report.data(),entry=daily?.children?.find(child=>child.id===scope.childId),table=daily?.dailyTable?.[scope.childId];
            if(daily&&(daily.officeId===scope.officeId||report.ref?.id===scope.officeId+'_'+date)&&entry&&!entry.isAbsent&&!entry.isWaitlist&&!table?.isAbsent&&!table?.isWaitlist)adoptedDates.push(date);
          }
          const child=previous.childName?null:await read(sdk.doc(db,'children',scope.childId));
          const childData=child?.data(),childName=previous.childName||childData?.fullName||childData?.name||[childData?.lastName,childData?.firstName].filter(Boolean).join(' '),pendingDates=[];
          const dates=new Set([...(previous.adoptedDates||[]),...(previous.pendingDates||[]),...adoptedDates]);
          for(const date of dates){
            const identity={...scope,date},fresh=updated.find(value=>recordKey(value.scope)===recordKey(identity));
            const canonical=fresh||(await read(refFor(identity))).data();
            const knownPrevious=(previous.adoptedDates||[]).includes(date);
            const status=adoptedDates.includes(date)&&staffId?(canonical?(text(canonical.fields?.futurePlan).trim()?'completed':'pending'):knownPrevious?((previous.pendingDates||[]).includes(date)?'pending':'completed'):'unresolved'):'cancelled';
            if(status==='pending')pendingDates.push(date);
            const taskId='document_future_plan_'+encodeURIComponent(scope.officeId)+'_'+encodeURIComponent(scope.childId)+'_'+date;
            const meta={schemaVersion:1,sourceApp:'document_management',type:'future_plan_required',officeId:scope.officeId,childId:scope.childId,date,planMonth:month,childName,updatedAt:sdk.serverTimestamp(),canonicalRevision:canonical?.revision||0};
          if(oldStaff&&oldStaff!==staffId)taskWrites.push(()=>tx.set(sdk.doc(db,'staff',oldStaff,'tasks',taskId),{...meta,staffId:oldStaff,status:'cancelled'},{merge:true}));
          const priorStatus=(previous.adoptedDates||[]).includes(date)?(previous.pendingDates||[]).includes(date)?'pending':'completed':'cancelled';
          if(staffId&&status!=='unresolved'&&(staffId!==oldStaff||priorStatus!==status))taskWrites.push(()=>tx.set(sdk.doc(db,'staff',staffId,'tasks',taskId),{...meta,staffId,status,title:childName+'の今後の予定を入力',href:'https://test-syorui.web.app/children/'+scope.childId+'/support-plan/'+month},{merge:true}));
          }
          taskWrites.push(()=>tx.set(indexRef,{staffId,childName,...(knownBindings?{recordDates}:{}),adoptedDates:adoptedDates.sort(),pendingDates:pendingDates.sort()}));
        }
        const presenceGroups=new Map(),presenceWrites=[];
        if(maintainPlanPresence)for(const record of updated){
          const key=record.scope.officeId+'~'+record.month;
          const group=presenceGroups.get(key)||{scope:record.scope,changes:[]};
          group.changes.push({childId:record.scope.childId,date:record.scope.date,source:'document',present:!!text(record.fields.futurePlan).trim(),revision:record.revision});
          presenceGroups.set(key,group);
        }
        for(const {scope,changes}of presenceGroups.values()){
          const ref=sdk.doc(db,'offices',scope.officeId,'summary_plan_presence',scope.date.slice(0,7));
          const snapshot=await read(ref);
          presenceWrites.push({ref,value:applyPlanPresenceChanges(snapshot.exists()?snapshot.data():undefined,changes)});
        }
        if(auth.currentUser?.uid!==request.actor)throw err('clinical-auth','保存確認中にアカウントが変わりました。');
        for(const edit of request.edits){
          if(edit.method==='shared')continue;
          if(edit.method==='clinicalRow'){
            if(rowNoops.has(edit.ref.path))continue;
            const patch={...edit.data,_clinicalRevision:(edit.expected?.revision||0)+1,updatedAt:sdk.serverTimestamp()};
            // Never store another copy of the shared body/future plan.
            if(edit.expected)tx.update(edit.ref,patch);else{const data={};for(const [path,value]of Object.entries(patch)){const parts=path.split('.');let node=data;for(const part of parts.slice(0,-1))node=node[part]||=( {} );node[parts.at(-1)]=value;}tx.set(edit.ref,data);}
            tx.set(sdk.doc(edit.ref,'versions',request.id),{scope:edit.scope,revision:(edit.expected?.revision||0)+1,requestId:request.id,actor:request.actor,app:request.app,at:sdk.serverTimestamp(),changed:Object.keys(edit.data),before:Object.fromEntries(Object.keys(edit.data).map(path=>[path,getPath(edit.expected?.data,path)??null])),after:edit.data});
          }else if(edit.method==='updateLeaves')tx.set(edit.ref,unflatten(edit.data),{merge:true});
          else if(edit.method==='rawUpdate')tx.update(edit.ref,edit.data,...edit.args);
          else if(edit.assignmentChanges)tx.set(edit.ref,{...edit.data,assignments:assignmentWrites.get(edit.ref.path)},edit.options||{merge:true});
          else if(edit.method==='delete'){
            tx.delete(edit.ref);
            if(edit.ref.parent.id==='daily_reports')tx.set(sdk.doc(edit.ref,'versions',request.id),{scope:edit.scope,revision:(edit.expected?.revision||0)+1,requestId:request.id,actor:request.actor,app:request.app,at:sdk.serverTimestamp(),changed:['deleted'],before:edit.expected?.data||null,after:null});
          }
          else tx[edit.method](edit.ref,edit.data,...(edit.options?[edit.options]:[]));
        }
        const saved=[],receipts=[];
        for(const record of updated){const {previous,changed,...value}=record;Object.assign(value,{updatedAt:sdk.serverTimestamp(),updatedBy:request.actor,sourceApp:request.app,requestId:request.id});
          const ref=refFor(record.scope);
          if(previous){const {fields,...metadata}=value;tx.update(ref,{...metadata,...Object.fromEntries(Object.entries(changed).map(([field,value])=>['fields.'+field,value]))});}else tx.set(ref,value);
          tx.set(sdk.doc(ref,'versions',request.id),{scope:record.scope,revision:record.revision,changed:Object.keys(changed),before:previous?Object.fromEntries(Object.keys(changed).map(field=>[field,previous.fields?.[field]??null])):null,after:changed,actor:request.actor,app:request.app,requestId:request.id,at:sdk.serverTimestamp()});saved.push(value);
          // Firestore transforms are forbidden anywhere below an array. Receipt
          // time lives at receipt.at, never inside records[].updatedAt.
          const {updatedAt,...receiptValue}=value;
          receipts.push({...receiptValue,fields:changed});}
        for(const value of observed){const {updatedAt,fields,...metadata}=value;receipts.push({...metadata,fields:{}});}
        taskWrites.forEach(write=>write());
        for(const {ref,value}of presenceWrites)tx.set(ref,value);
        tx.set(receiptRef,{signature,actor:request.actor,app:request.app,records:receipts,...(rowNoops.size?{rowNoops:Object.fromEntries(rowNoops)}:{}),at:sdk.serverTimestamp()});
        return [...saved,...observed];
      });
      result?.forEach(value=>{
        // A newer subscription may arrive before this save acknowledgement.
        // Display stays monotonic, but the editing base is only what we saved.
        acceptRecord(value);
        const key=recordKey(value.scope);
        if((recordBases.get(key)?.revision||0)<=value.revision)recordBases.set(key,value);
      });
      const documents=new Map();
      for(const edit of request.edits)if(edit.ref?.parent.id==='daily_reports'){
        if(rowNoops.has(edit.ref.path)){
          const next=rowNoops.get(edit.ref.path);bases.set(edit.ref.path,{data:copyPlain(next),revision:next._clinicalRevision||0});
          documents.set(edit.ref.path,{actor:request.actor,owner:executionOwner,before:copyPlain(edit.expected?.data),after:copyPlain(next),revision:next._clinicalRevision||0,origins:new Set()});continue;
        }
        // The next local operation starts at the committed revision, without
        // reading or accepting an unrelated newer record as its editing base.
        if(edit.method==='delete')bases.delete(edit.ref.path);
        else if(edit.method==='clinicalRow'){const previous=edit.expected?.data||{},next={...previous};for(const [path,value]of Object.entries(edit.data)){const parts=path.split('.');let node=next;for(const key of parts.slice(0,-1))node=node[key]={...node[key]};node[parts.at(-1)]=value;}next._clinicalRevision=(edit.expected?.revision||0)+1;bases.set(edit.ref.path,{data:next,revision:next._clinicalRevision});documents.set(edit.ref.path,{actor:request.actor,owner:executionOwner,before:copyPlain(edit.expected?.data),after:copyPlain(next),revision:next._clinicalRevision,origins:new Set()});}
      }
      if(result&&typeof result==='object')committedDocuments.set(result,documents);
      for(const edit of request.edits)if(edit.method==='updateLeaves'){
        const next={...edit.expected};for(const [path,value]of Object.entries(edit.data)){let node=next;const parts=path.split('.');for(const part of parts.slice(0,-1))node=node[part]={...node[part]};node[parts.at(-1)]=value;}bases.set(edit.ref.path,{data:next,revision:next._clinicalRevision||0});
      }
      for(const edit of request.edits)if(edit.assignmentChanges){const previous=bases.get(edit.ref.path)?.data||{},assignments={...previous.assignments};for(const [childId,value]of Object.entries(edit.assignmentChanges)){if(value)assignments[childId]=value;else delete assignments[childId];}bases.set(edit.ref.path,{data:{...previous,...edit.data,assignments},revision:previous._clinicalRevision||0});}
      storage?.removeItem(draftKey(request));remembered.delete(request.id);conflicts.delete(request.id);
      // Clear only the alias created by this identical, positively acknowledged retry.
      if(submitted.id!==request.id&&intent(submitted)===intent(request)&&remembered.get(submitted.id)===submitted&&!conflicts.has(submitted.id)){
        if(submittedDraft!=null&&storage?.getItem(draftKey(submitted))===submittedDraft)storage.removeItem(draftKey(submitted));
        remembered.delete(submitted.id);
      }
      onSaved(request);return result;
    }catch(error){if(String(error.code||'').startsWith('clinical-'))notify(error,request,verify);throw error;}
  }
  function unflatten(patch){const data={};for(const [path,value]of Object.entries(patch)){let node=data;const parts=path.split('.');for(const key of parts.slice(0,-1))node=node[key]||={};node[parts.at(-1)]=value;}return data;}
  function bindSubmittedDocumentBases(result,operations,request,owner){
    const proofs=committedDocuments.get(result);
    for(const operation of operations)if(operation.documentBase!==undefined){
      const handle=operation.documentBase,entry=documentBases.get(handle);
      let proof=proofs?.get(operation.ref.path);
      // A true no-op retains its old version, even if a remote update exists.
      if(!proof&&!request.edits.some(edit=>edit.ref?.path===operation.ref.path)){
        proof={actor:request.actor,owner,before:copyPlain(entry.data),after:copyPlain(entry.data),revision:entry.revision,origins:new Set()};proofs?.set(operation.ref.path,proof);
      }
      if(proof&&equal(comparable(proof.before),comparable(entry.data)))proof.origins.add(handle);
    }
    requestBindings.delete(request.id);
    return result;
  }
  const runtime={
    async prepareInitialScope(scope){
      recordKey(scope);const actor=uid(),owner=auth.currentUser,office=selectedOffice;
      if(office&&office!==scope.officeId)throw err('clinical-scope','編集対象の事業所が一致しません。');
      // Opening one editor must not re-fetch every child's month. A known
      // canonical record keeps its editing baseline; execute verifies it again.
      if(!records.has(recordKey(scope))){
        const snapshot=await sdk.getDocFromServer(refFor(scope));
        if(auth.currentUser!==owner||auth.currentUser?.uid!==actor)throw err('clinical-auth','編集対象の準備中にログイン状態が変わりました。');
        if(snapshot.exists())acceptRecord(snapshot.data());
      }
      if(!records.has(recordKey(scope)))await readInitialEvidence(scope,[],true);
      if(auth.currentUser!==owner||auth.currentUser?.uid!==actor||office&&selectedOffice!==office)throw err('clinical-auth','編集対象の準備中にログイン状態か事業所が変わりました。');
    },
    decorate,loadMonth,projectData,setOffice:officeId=>{selectedOffice=officeId||'';},record:scope=>records.get(recordKey(scope)),baseRevision:scope=>recordBases.get(recordKey(scope))?.revision||0,
    ingest:values=>{uid();values.forEach(acceptRecord);},
    recordsFor:(officeId,childId,month)=>[...records.values()].filter(value=>value.officeId===officeId&&value.childId===childId&&value.month===month),
    fieldMap:(officeId,childId,month,field)=>Object.fromEntries([...records.values()].filter(value=>value.officeId===officeId&&value.childId===childId&&value.month===month).map(value=>[Number(value.date.slice(5,7))+'月'+Number(value.date.slice(8))+'日',text(value.fields[field])])),
    acceptCleanDocument,advanceDocumentBase,acceptCreatedDocument,
    acceptCleanRead:scope=>{const value=records.get(recordKey(scope));if(value)recordBases.set(recordKey(scope),value);},
    async getReportMetadata(ref){
      if(ref?.parent.id!=='reports')throw err('clinical-scope','日誌の確認専用です。');
      const actor=uid(),owner=auth.currentUser,snapshot=await sdk.getDocFromServer(ref);
      if(auth.currentUser!==owner||auth.currentUser?.uid!==actor)throw err('clinical-auth','確認中にログイン状態が変わりました。');
      capture(ref,snapshot.exists()?snapshot.data():null);
      return snapshot;
    },
    async getDoc(ref){const office=selectedOffice,actor=uid(),owner=auth.currentUser,snapshot=await sdk.getDocFromServer(ref);if(auth.currentUser?.uid!==actor||auth.currentUser!==owner)throw err('clinical-auth','読込中にアカウントが変わりました。');const result=await decorate(snapshot,office,true);if(auth.currentUser?.uid!==actor||auth.currentUser!==owner)throw err('clinical-auth','読込中にアカウントが変わりました。');return result;},
    async getDocs(query){const office=selectedOffice,actor=uid(),owner=auth.currentUser,snapshot=await sdk.getDocsFromServer(query);if(auth.currentUser?.uid!==actor||auth.currentUser!==owner)throw err('clinical-auth','読込中にアカウントが変わりました。');const result=await decorate(snapshot,office,true);if(auth.currentUser?.uid!==actor||auth.currentUser!==owner)throw err('clinical-auth','読込中にアカウントが変わりました。');return result;},
    async getDocumentRows(query){
      const office=selectedOffice,actor=uid(),owner=auth.currentUser;
      const snapshot=await sdk.getDocsFromServer(query);
      if(auth.currentUser?.uid!==actor||auth.currentUser!==owner)throw err('clinical-auth','読込中にアカウントが変わりました。');
      if(selectedOffice!==office)throw err('clinical-scope','読込中に事業所が変わりました。');
      let rowOffice=office;
      for(const item of snapshot.docs){
        if(item.ref.parent.id!=='daily_reports'||item.ref.firestore&&item.ref.firestore!==db)throw err('clinical-scope','書類の日別行の取得専用です。');
        const scope=rowScope(item.data());recordKey(scope);
        rowOffice ||= scope.officeId;
        if(scope.officeId!==rowOffice)throw err('clinical-scope','書類の取得対象の事業所が一致しません。');
      }
      // Raw server rows are clean document baselines, not shared text views.
      // In particular, do not call decorate/loadMonth/readInitialEvidence here.
      const wrapped=snapshot.docs.map(item=>projected(item,office,false));
      return new Proxy(snapshot,{get(target,key){if(key==='docs')return wrapped;if(key==='forEach')return callback=>wrapped.forEach(callback);const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}});
    },
    async commit(operations,verify,expectedRevisions,fieldBases){
      const request=makeRequest(operations,expectedRevisions,undefined,fieldBases),owner=auth.currentUser;
      requestBindings.set(request.id,{operations,owner});
      return bindSubmittedDocumentBases(await execute(request,verify),operations,request,owner);
    },
    async transact(callback,{metadataOnly=false}={}){
      const request={id:globalThis.crypto.randomUUID(),actor:uid(),app,edits:[]};let prepared=false,result;
      const verify=async tx=>{
        const operations=[],transactionBases=new Map();
        const proxy={get:async ref=>{if(metadataOnly&&ref?.parent.id!=='reports')throw err('clinical-scope','日誌の項目保存専用です。');const snapshot=await tx.get(ref),data=snapshot.exists()?snapshot.data():null,wrapped=metadataOnly?snapshot:await decorate(snapshot,selectedOffice);transactionBases.set(ref.path,{data,revision:data?._clinicalRevision||0,initialByScope:initialReadMaps.get(wrapped)});return wrapped;},set:(ref,data,options)=>{operations.push({method:'set',ref,data,options});return proxy;},update:(ref,data,...args)=>{operations.push({method:'update',ref,data,...(args.length?{args}:{})});return proxy;},delete:ref=>{operations.push({method:'delete',ref});return proxy;}};
        result=await callback(proxy);
        if(metadataOnly&&operations.some(operation=>operation.ref?.parent.id!=='reports'||operation.method==='delete'||operation.args||leafEntries(operation.data||{}).some(([path])=>path!=='updatedAt'&&!path.startsWith('globalLog.'))))throw err('clinical-patch','この保存窓口では日誌全体の連絡事項だけを更新できます。');
        // Lease/chat callbacks already check their fresh transactional read.
        // Re-run metadata operations on SDK retries, preserving shared text's
        // original editing revision rather than accepting a newer body base.
        if(!prepared||!request.edits.some(edit=>edit.scope)){
          request.edits=makeRequest(operations,undefined,transactionBases).edits;prepared=true;
        }
      };
      await execute(request,verify);return result;
    },
    async saveShared(scope,patch,expectedRevision,verify,relatedOperations=[],baseFields){
      recordKey(scope);
      if(Object.keys(patch).some(key=>!sharedKeys.has(key)||typeof patch[key]!=='string'))throw err('clinical-patch','共有項目を確認してください。');
      const related=makeRequest(relatedOperations);
      const key=recordKey(scope),first=relatedOperations.map(operation=>documentBases.get(operation.documentBase)?.initialByScope?.get(key)).find(Boolean)||initialBases.get(key);
      const request={...related,edits:[{method:'shared',scope:clone(scope),patch:clone(patch),expectedRevision,...(first?{initialEvidence:copyPlain(first)}:{}),...(baseFields?{baseFields:copyPlain(baseFields)}:{})},...related.edits]},owner=auth.currentUser;
      requestBindings.set(request.id,{operations:relatedOperations,owner});
      return bindSubmittedDocumentBases(await execute(request,verify),relatedOperations,request,owner);
    },
    async resolve(id,choice,candidate){
      const conflict=conflicts.get(id);if(!conflict)throw err('clinical-resolution','比較する下書きがありません。');
      const {error,request,verify}=conflict,scope=error.details.scope,key=scope&&recordKey(scope);
      if(choice==='latest'){
        // Keep the original request in scoped local storage as an alternative.
        const latest=error.details.latest;if(latest?.scope){records.set(key,latest);recordBases.set(key,latest);}
        if(error.code==='clinical-initial-choice'&&error.details.initialSources)initialViews.set(key,initialEvidence(scope,error.details.initialSources));
        if(error.details.path){const ref=sdk.doc(db,error.details.path);bases.set(ref.path,{data:latest,revision:latest?._clinicalRevision||0});}
        conflicts.delete(id);onSaved({...request,discardedDraft:true});return;
      }
      const retry={...request,id:globalThis.crypto.randomUUID()};
      if(error.code==='clinical-initial-choice'){
        const field=error.details.field;
        if(!['draft','candidate'].includes(choice))throw err('clinical-resolution','保存する文章を選択してください。');
        const selected=error.details.candidates[candidate];
        if((choice==='candidate'||!error.details.editedField)&&!selected)throw err('clinical-resolution','既存の候補を選択してください。');
        if(choice==='candidate'&&error.details.editedField){
          retry.edits=retry.edits.map(edit=>edit.scope&&recordKey(edit.scope)===key&&Object.hasOwn(edit.patch||{},field)?{...edit,patch:{...edit.patch,[field]:selected.fields[field]}}:edit);
        }
        retry.bootstrap={...retry.bootstrap,[key]:{
          candidates:error.details.allCandidates,sources:error.details.initialSources,
          choices:{...error.details.choices,...(field&&!error.details.editedField?{[field]:selected.fields[field]}:{})},
          approvedEdits:[...new Set([...(error.details.approvedEdits||[]),...(error.details.editedField?[field]:[])])]
        }};
      }else if(error.code==='clinical-conflict'){
        if(choice!=='draft')throw err('clinical-resolution','入力した内容を使うか最新版を表示してください。');
        retry.edits=retry.edits.map(edit=>edit.scope&&recordKey(edit.scope)===key?{...edit,expectedRevision:error.details.latest?.revision||0,...(edit.baseFields?{baseFields:copyPlain(error.details.latest?.fields||{})}:{})}:edit);
      }else if(error.code==='clinical-row-conflict'||error.code==='clinical-metadata-conflict'){
        if(choice!=='draft')throw err('clinical-resolution','入力した内容を使うか最新版を表示してください。');
        retry.edits=retry.edits.map(edit=>edit.ref?.path===error.details.path?{...edit,expected:edit.method==='updateLeaves'?error.details.latest:{data:error.details.latest,revision:error.details.latest?._clinicalRevision||0},...(edit.assignmentChanges?{expectedAssignments:Object.fromEntries(Object.keys(edit.assignmentChanges).map(childId=>[childId,error.details.latest?.assignments?.[childId]||'']))}:{})}:edit);
      }else throw error;
      // Original candidate stays available, including after an explicit choice.
      const binding=requestBindings.get(request.id);
      if(binding)requestBindings.set(retry.id,binding);
      const result=await execute(retry,verify);
      if(error.code==='clinical-row-conflict'){
        // The confirmed retry checked the displayed latest row atomically, but
        // its successful acknowledgement still belongs to the original editor.
        const original=request.edits.find(edit=>edit.ref?.path===error.details.path);
        const proof=committedDocuments.get(result)?.get(error.details.path);
        if(original&&proof)proof.before=copyPlain(original.expected?.data);
      }
      return binding?bindSubmittedDocumentBases(result,binding.operations,retry,binding.owner):result;
    },
    pending(){return [...remembered.values()];},
    savedDrafts(){
      const actor=auth.currentUser?.uid;if(!actor||!storage)return [];
      const prefix='clinical-pending-v1:'+actor+':'+app+':',result=[];
      for(let index=0;index<storage.length;index++){const key=storage.key(index);if(key?.startsWith(prefix)){try{const value=JSON.parse(storage.getItem(key));if(value.actor===actor&&value.app===app)result.push(value);}catch{/* retain invalid draft instead of overwriting it */}}}
      return result;
    },
  };
  return runtime;
}
