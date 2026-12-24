/** User-facing reasons only. Never expose Firestore paths, IDs or the entered text. */
export function manualFutureSaveFailure(error:unknown){
  const value=error as {code?:unknown;message?:unknown};
  const code=typeof value?.code==='string'?value.code.replace(/^firestore\//,''):'';
  const messages:Record<string,string>={
    'diary-receipt-mismatch':'日誌の取り込み記録が一致しないため保存を止めました。',
    'clinical-plan-presence':'月別の予定一覧を更新できなかったため保存を止めました。',
    'permission-denied':'保存する権限を確認できませんでした。',
    unauthenticated:'ログイン状態を確認できませんでした。',
    unavailable:'通信できなかったため保存できませんでした。',
    'resource-exhausted':'データベースの利用上限に達したため保存できませんでした。',
    'deadline-exceeded':'通信が時間切れになりました。',
    aborted:'ほかの更新と重なったため保存できませんでした。',
    'failed-precondition':'保存に必要な条件を確認できませんでした。',
    'invalid-argument':'保存データの形式を確認できませんでした。',
  };
  let reason=messages[code];
  if(!reason&&typeof value?.message==='string'){
    if(value.message==='日誌から届いた予定が変更されました。再取得してください。'||value.message==='受信した予定の形式・対象を確認できません。')reason=value.message;
    if(value.message.includes('編集権')||value.message.includes('別の画面が書類を開いた'))reason='書類の編集権を確認できませんでした。';
    else if(value.message==='保存結果を確認できませんでした。')reason=value.message;
    else if(value.message==='表示中の児童・月、またはログインが変わりました。')reason='表示中の児童・月、またはログインが変わったため保存を止めました。';
  }
  return (reason||'保存できませんでした。')+'入力は残っています。';
}
