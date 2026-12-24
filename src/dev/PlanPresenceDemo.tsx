import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {applyPlanPresenceChanges,buildPlanPresenceIndex,planPresenceChildren} from '../lib/planPresenceIndex';
import {createSummaryPlanPresenceReader} from '../lib/summaryPlanPresenceReader';
import {sendDiaryPlanWithPresence} from '../lib/diaryPlanPresenceSend';
import '../index.css';

if(!import.meta.env.DEV)throw Error('この確認画面はローカル専用です。');
const officeId='fictional-office',month='2026-12',date=month+'-18';
const indexPath=`offices/${officeId}/summary_plan_presence/${month}`;
// Fictional records only. No Firebase app, credentials or production adapter.
const records=Array.from({length:130},(_,n)=>({childId:'child-'+(n%40),date:month+'-'+String(18+Math.floor(n/40)).padStart(2,'0'),source:'document' as const,present:false,revision:1}));
const database=new Map<string,any>([[indexPath,buildPlanPresenceIndex(records)]]);
let queue=Promise.resolve(),indexReads=0,detailReads=0;
const transaction=<T,>(work:(tx:{get:(path:string)=>Promise<any>;set:(path:string,value:any)=>void})=>Promise<T>):Promise<T>=>{
  const pending=queue.then(async()=>{
    const next=new Map(database),result=await work({get:async path=>structuredClone(next.get(path)),set:(path,value)=>{next.set(path,structuredClone(value));}});
    database.clear();for(const [key,value] of next)database.set(key,value);return result;
  });queue=pending.then(()=>{},()=>{});return pending;
};
const readPresence=createSummaryPlanPresenceReader({
  readIndex:async()=>{indexReads++;const value=structuredClone(database.get(indexPath));return {data:()=>value};},
  readFallback:async()=>{detailReads+=records.length;throw Error('130件の個別取得が呼ばれました。');},
});
function Demo(){
  const [marks,setMarks]=useState(()=>planPresenceChildren(database.get(indexPath))),[message,setMessage]=useState('架空の130記録から月別一覧を準備済みです。'),[busy,setBusy]=useState(false),[reads,setReads]=useState(0),[total,setTotal]=useState(0),[history,setHistory]=useState<number[]>([]);
  const refresh=async()=>{
    const before=indexReads+detailReads,result=await readPresence(officeId,month),count=indexReads+detailReads-before;
    setMarks(result.children);setReads(count);setTotal(indexReads);setHistory(previous=>[count,...previous].slice(0,8));
  };
  const perform=async(work:()=>Promise<void>)=>{setBusy(true);try{await work();}catch(error){setMessage(error instanceof Error?error.message:String(error));}finally{setBusy(false);}};
  const saveDocument=async(present:boolean)=>{
    await transaction(async tx=>{
      const current=await tx.get(indexPath),revision=(current.sources['child-0'][date].documentRevision||1)+1;
      tx.set('document-plan',present?'書類に保存した架空の予定':'');
      tx.set(indexPath,applyPlanPresenceChanges(current,[{childId:'child-0',date,source:'document',present,revision}]));
    });
    setMarks(planPresenceChildren(database.get(indexPath)));setReads(0);
    setMessage(present?'書類の予定と一覧を同時保存しました。':'書類の予定を消しました。日誌候補が残る日は◎を保ちます。');
  };
  const saveDiary=async()=>{
    await sendDiaryPlanWithPresence({transaction},'11111111-1111-4111-8111-111111111111',{schemaVersion:1,sourceApp:'diary',officeId,childId:'child-0',date,futurePlan:'日誌から届いた架空の予定',senderUid:'fictional-staff',createdAt:'2026-12-24T01:00:00.000Z'});
    setMarks(planPresenceChildren(database.get(indexPath)));setReads(0);
    setMessage('日誌候補を受信して◎になりました。書類の予定は自動上書きしていません。');
  };
  const button='min-h-10 rounded-xl border border-slate-200 bg-white px-4 text-sm disabled:opacity-40';
  return <main className="mx-auto max-w-4xl space-y-5 p-6 text-slate-700"><h1 className="text-xl font-bold">〇・◎の月別一覧確認</h1>
    <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">架空の40児童・130記録を使う確認画面です。本番のFirestoreには接続しません。〇・◎の取得には、通常の表と同じ読取処理を使っています。</p>
    <div className="flex flex-wrap gap-3"><button disabled={busy} className={button} onClick={()=>void perform(async()=>{await refresh();setMessage('月別一覧1件で全児童の〇・◎を更新しました。');})}>表を更新</button>
      <button disabled={busy} className={button} onClick={()=>void perform(async()=>{await transaction(async tx=>{tx.set(indexPath,applyPlanPresenceChanges(await tx.get(indexPath),[{childId:'child-2',date,source:'document',present:true,revision:2}]));});setMessage('別端末で児童3を保存した想定です。「表を更新」で◎が変わります。');})}>別端末で児童3の予定を保存</button></div>
    <p role="status" className="text-sm">{message}</p>
    <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm"><p className="font-semibold" data-testid="presence-read-count">今回の〇・◎確認：{reads}件 ／ 一覧取得の合計：{total}件</p><p>個別130記録の再取得：{detailReads}件</p><p>更新ごとの取得件数：{history.join('、')||'未実行'}</p><p className="mt-2 text-xs text-slate-500">この数字は〇・◎確認だけです。出席・担当などを含めた表全体の取得件数ではありません。</p></div>
    <div className="flex flex-wrap gap-3"><button disabled={busy} className={button} onClick={()=>void perform(()=>saveDocument(true))}>児童1：書類の予定を保存</button><button disabled={busy} className={button} onClick={()=>void perform(saveDiary)}>児童1：日誌候補を保存</button><button disabled={busy} className={button} onClick={()=>void perform(()=>saveDocument(false))}>児童1：書類の予定を空にする</button></div>
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white"><table className="w-full text-sm"><thead className="bg-slate-100"><tr><th className="p-3">児童</th>{[18,19,20,21].map(day=><th key={day}>12月{day}日</th>)}</tr></thead><tbody>{Array.from({length:40},(_,n)=><tr key={n} className="border-t border-slate-100"><td className="p-3">テスト児童{n+1}</td>{[18,19,20,21].map(day=><td key={day} className="text-center text-lg" aria-label={`テスト児童${n+1}の${day}日`}>{marks['child-'+n]?.[month+'-'+day]?'◎':'〇'}</td>)}</tr>)}</tbody></table></div>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Demo/>);
