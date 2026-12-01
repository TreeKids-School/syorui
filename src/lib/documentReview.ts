export type ReviewNote={id:string;field:string;start:number;end:number;quote:string;prefix:string;suffix:string;suggestion:string;authorUid:string;authorName:string;createdAt:string;updatedAt?:string};
export function reviewNotes(value:unknown):ReviewNote[]{
  if(!Array.isArray(value))return [];
  return value.filter((note):note is ReviewNote=>!!note&&typeof note.id==='string'&&typeof note.field==='string'&&Number.isInteger(note.start)&&note.start>=0&&Number.isInteger(note.end)&&note.end>note.start&&typeof note.quote==='string'&&note.quote.length===note.end-note.start&&typeof note.prefix==='string'&&typeof note.suffix==='string'&&typeof note.suggestion==='string'&&!!note.suggestion.trim());
}
export function createReviewNote(field:string,text:string,start:number,end:number,suggestion:string,actor:{uid:string;name:string},id:string,now:string):ReviewNote{
  if(!field||!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>text.length||end<=start||!text.slice(start,end).trim())throw new Error('添削する文章を選択してください。');
  if(end-start>4000)throw new Error('添削する文章を4000文字以内の範囲で選択してください。');
  if(!suggestion.trim()||suggestion.length>2000)throw new Error('添削案は1〜2000文字で入力してください。');
  return {id,field,start,end,quote:text.slice(start,end),prefix:text.slice(Math.max(0,start-32),start),suffix:text.slice(end,end+32),suggestion:suggestion.trim(),authorUid:actor.uid,authorName:actor.name,createdAt:now};
}
/** 文章の追加で位置がずれても一意に照合できる場合だけ追従し、別の文章へ付け替えない。 */
export function reviewAnchor(note:ReviewNote,text:string):{start:number;end:number}|null{
  const matches=(start:number)=>text.slice(Math.max(0,start-note.prefix.length),start)===note.prefix&&text.slice(start+note.quote.length,start+note.quote.length+note.suffix.length)===note.suffix;
  if(text.slice(note.start,note.end)===note.quote&&matches(note.start))return {start:note.start,end:note.end};
  const positions:number[]=[];let offset=0;
  while(note.quote&&offset<=text.length){const index=text.indexOf(note.quote,offset);if(index<0)break;positions.push(index);offset=index+1;}
  const contextual=positions.filter(matches),found=contextual.length===1?contextual[0]:positions.length===1?positions[0]:undefined;
  return found===undefined?null:{start:found,end:found+note.quote.length};
}
export function reviewOverlaps(notes:ReviewNote[],field:string,text:string,start:number,end:number,exceptId=''){
  return notes.some(note=>{if(note.field!==field||note.id===exceptId)return false;const range=reviewAnchor(note,text);return !!range&&start<range.end&&end>range.start;});
}
