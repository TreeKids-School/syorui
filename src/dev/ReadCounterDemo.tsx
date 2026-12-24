import {useState} from 'react';import {createRoot} from 'react-dom/client';
import {ReadCounter,ReadCounterSetting} from '../components/ReadCounter';
import {SettingsGroup} from '../components/SettingsGroup';
import {createFirestoreReadMeter,createMeteredFirestore} from '../lib/firestoreReadMeter';
import '../index.css';
if(!import.meta.env.DEV)throw Error('ローカル確認専用です。');
const meter=createFirestoreReadMeter();meter.setActor('fictional-counter-user');
let nativeReads=0,nativeWrites=0,receive:(value:any)=>void=()=>{};
const fakeDocument=(cached=false)=>({metadata:{fromCache:cached},exists:()=>true});
const queryResult=(count:number,cached=false)=>({docs:Array.from({length:count},()=>fakeDocument(cached)),metadata:{fromCache:cached}});
const sdk=createMeteredFirestore({getDoc:async(_ref:any)=>{nativeReads++;return fakeDocument();},getDocs:async(_query:any)=>{nativeReads++;return queryResult(10);},getDocFromServer:async(_ref:any)=>{nativeReads++;return fakeDocument(true);},onSnapshot:(_query:any,next:any)=>{nativeReads++;receive=next;return()=>{receive=()=>{};};},setDoc:async()=>{nativeWrites++;}},meter);
const reference={type:'document',parent:{id:'children'}},query={type:'query'};
function Demo(){
  const [message,setMessage]=useState('設定をオンにして、各操作で数字の増え方を確認できます。');
  const [calls,setCalls]=useState({reads:0,writes:0});
  const action=async(kind:string)=>{if(kind==='single')await sdk.getDoc(reference);if(kind==='query')await sdk.getDocs(query);if(kind==='cache')await sdk.getDocFromServer(reference);
    if(kind==='listen'){sdk.onSnapshot(query,()=>{});receive({...queryResult(10),docChanges:()=>Array.from({length:10},()=>({type:'added',doc:fakeDocument()}))});}
    if(kind==='change')receive({...queryResult(10),docChanges:()=>[{type:'modified',doc:fakeDocument()}]});
    setCalls({reads:nativeReads,writes:nativeWrites});setMessage(kind==='change'?'監視の変更1件だけを追加しました。':kind==='cache'?'端末内の取得に1件追加し、受信件数には追加しません。':'操作結果をカウンターで確認してください。');};
  const button='min-h-10 rounded-xl border border-slate-200 bg-white px-4 text-sm';
  return <main className="mx-auto max-w-3xl space-y-5 p-6 text-slate-700"><ReadCounter meter={meter}/><h1 className="text-xl font-bold">読み取りカウンターの確認</h1><p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">架空データだけを使います。この確認画面は本番のFirestoreへ接続しません。表示設定はこのブラウザに保存され、通常のローカル画面にも適用されます。</p><SettingsGroup title="表示設定"><ReadCounterSetting/></SettingsGroup><div className="flex flex-wrap gap-3">{[['single','単体取得（+1件）'],['query','一覧取得（+10件）'],['listen','監視を開始（+10件）'],['change','監視の1件だけ変更（+1件）'],['cache','端末内から取得']].map(([kind,label])=><button key={kind} type="button" className={button} onClick={()=>void action(kind)}>{label}</button>)}</div><p role="status">{message}</p><p className="text-sm">架空SDKの取得呼出：{calls.reads}回 ／ 書込：{calls.writes}回</p><p className="text-sm text-slate-500">設定のオン・オフ、カウンターの詳細表示では取得・書込は増えません。</p></main>;
}
createRoot(document.getElementById('root')!).render(<Demo/>);
