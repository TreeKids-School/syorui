export const SUPPORT_CONTENT_OPTIONS=['①認知・行動','②運動・感覚','③言語・コミュニケーション','④健康・生活','⑤人間関係・社会性'];
const label=(value:string)=>value.normalize('NFKC').replace(/^[1-5]\s*[.．、)）]?\s*/,'');
/** 押した順ではなく画面の順にする。未定義の旧項目は末尾に残し、元の配列は変更しない。 */
export function orderedSupportContent(values:readonly string[]){
  const rank=(value:string)=>{const index=SUPPORT_CONTENT_OPTIONS.findIndex(option=>label(option)===label(value));return index<0?SUPPORT_CONTENT_OPTIONS.length:index;};
  return [...new Set(values)].sort((a,b)=>rank(a)-rank(b));
}
