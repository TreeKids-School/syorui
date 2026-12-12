export const UPDATE_ANNOUNCEMENTS=[{
  id:'2026-12-12-plan-and-task-updates',date:'2026-12-12',title:'使い方が変わったところ',
  items:[
    '採用数は、緑の枠と◎が両方ある日だけを数えます。',
    '緑の枠で◎がない日は、担当者のやることに残ります。',
    '個別療育の日をやることから外せます。「アカウント → タスク設定」で変更できます。最初はオンです。',
    '「今後の予定」は、右下の「保存」を押してください。',
    '保存前に移動すると確認が出ます。続けて書くときは「入力に戻る」を押してください。',
    '別の画面と文章が違うときは、残す文章を選べます。前の下書きは「設定 → 変更履歴」で見られます。',
    'ベルの青い数字はお知らせ、赤い数字は通知です。',
    '前の月の計画も、まだ終わっていなければ、その月の担当者のやることに残ります。',
  ],
  figures:[
    {itemIndex:0,image:'/announcements/2026-12-12/adoption.jpg',x:20,y:350,width:165,height:455,caption:'この◎の日を数えます。○の日は、担当者のやることに残ります。',circles:[{cx:101,cy:25,rx:25,ry:19},{cx:101,cy:429,rx:26,ry:22}]},
    {itemIndex:3,image:'/announcements/2026-12-12/save.jpg',x:716,y:396,width:202,height:280,caption:'書いたら、右下の「保存」を押します。',circles:[{cx:168,cy:251,rx:31,ry:25}]},
    {itemIndex:4,image:'/announcements/2026-12-12/return.jpg',x:312,y:351,width:448,height:190,caption:'続けて書くときは、緑の「入力に戻る」を押します。',circles:[{cx:240,cy:146,rx:59,ry:29}]},
  ],
}] as const;

export function announcementReadIds(value:unknown):string[]{return Array.isArray(value)?[...new Set(value.filter((id):id is string=>typeof id==='string'&&UPDATE_ANNOUNCEMENTS.some(item=>item.id===id)))]:[];}
export function unreadAnnouncements(readIds:readonly string[]){return UPDATE_ANNOUNCEMENTS.filter(item=>!readIds.includes(item.id));}
