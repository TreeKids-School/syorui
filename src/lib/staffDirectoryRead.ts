import {collection} from './meteredFirestore';
import {getSynchronizedDocs} from './synchronizedQuery';
import {auth,db} from './firebase';

/** Share concurrent requests only. A later explicit read still checks the server. */
export function createStaffDirectoryReader<Owner extends object,Result>(currentOwner:()=>Owner|null,read:()=>Promise<Result>){
  const pending=new WeakMap<Owner,Promise<Result>>();
  return ()=>{
    const owner=currentOwner();
    if(!owner)return Promise.reject(new Error('ログイン状態を確認してください。'));
    const existing=pending.get(owner);
    if(existing)return existing;
    const request=Promise.resolve().then(read).then(result=>{
      if(currentOwner()!==owner)throw new Error('ログイン状態が変わりました。');
      return result;
    });
    pending.set(owner,request);
    const clear=()=>{if(pending.get(owner)===request)pending.delete(owner);};
    void request.then(clear,clear);
    return request;
  };
}

// 出席と同じく SDK の同期位置を再利用し、サーバーの確認後にだけ一覧を返す。
export const readStaffDirectory=createStaffDirectoryReader(()=>auth.currentUser,()=>
  getSynchronizedDocs('staff-directory',collection(db,'staff'),true));
