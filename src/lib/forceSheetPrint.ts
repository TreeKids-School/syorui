import {PRINT_PREVIEW_SCRIPT,printPreviewHtml} from './printPreview';
import {cellFontSize,SUPPORT_PRINT_PAGE} from './supportImplementationPrint';
import type {SupportPrintSettings} from './supportImplementationPrint';
import type {ForceSheetDoc,ForceSheetRow} from '../types/forceSheet';

export type ForcePrintDocument=Pick<ForceSheetDoc,'officeName'|'createdDate'|'serviceDate'|'authorName'|'serviceStaffName'|'notes'|'rows'>&{childName:string};
const rowFields={time:'時刻等',activity:'予定・内容・活動',stepContent:'行動・支援の内容、ポイント',observation:'様子'} as const;
const fields=Object.keys(rowFields) as (keyof typeof rowFields)[];
const headerFields={childName:'利用者氏名',serviceDate:'サービス提供日',authorName:'作成者名',createdDate:'作成日',serviceStaffName:'サービス提供者名'} as const;
const headerKeys=Object.keys(headerFields) as (keyof typeof headerFields)[];
export const FORCE_HEADER_PRINT_FONTS=Object.fromEntries(headerKeys.map(key=>[key,12]));
const rowsPerPage=6;
const escape=(value:string)=>value.replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));

export function forcePrintPageCount(rows:ForceSheetRow[]) {
  return Math.max(1,Math.ceil(rows.length/rowsPerPage));
}

export function forcePrintCells(document:ForcePrintDocument) {
  return [
    ...headerKeys.map(key=>({key,label:headerFields[key]})),
    ...document.rows.flatMap((row,index)=>fields.map(field=>({key:row.id+':'+field,label:`${index+1}行目・${rowFields[field]}`}))),
    {key:'notes',label:'特記事項、その他'},
  ];
}

export function forcePrintHtml(document:ForcePrintDocument,settings:Pick<SupportPrintSettings,'fonts'>,interactive=false) {
  const fonts={...FORCE_HEADER_PRINT_FONTS,...settings.fonts};
  function cell(key:string,label:string,value:string,colspan=1) {
    const attributes=interactive?` data-cell="${escape(key)}" aria-label="${escape(label)}" role="button" aria-pressed="false" tabindex="0"`:'';
    return `<td colspan="${colspan}"${attributes}><div class="cell"><div class="cell-text" style="font-size:${cellFontSize(fonts,key)}pt">${escape(value)}</div></div></td>`;
  }
  const formatDate=(value:string)=>{
    const date=value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return date&&value>='2019-05-01'?`令和${Number(date[1])-2018}年${Number(date[2])}月${Number(date[3])}日`:value;
  };
  const headerCell=(key:keyof typeof headerFields,colspan=1)=>
    `<th scope="row">${headerFields[key]}</th>${cell(key,headerFields[key],key.endsWith('Date')?formatDate(document[key]):document[key],colspan)}`;
  const pages=forcePrintPageCount(document.rows);
  const content=Array.from({length:pages},(_,page)=>{
    const rows=document.rows.slice(page*rowsPerPage,(page+1)*rowsPerPage);
    return `<main class="paper"${page===0?' id="paper"':''}>
      <h1>${escape(document.officeName)}　支援手順書 兼 記録用紙</h1>
      <table class="identity" aria-label="書類情報"><tbody>
        <tr>${headerCell('childName')}${headerCell('createdDate')}</tr>
        <tr>${headerCell('authorName')}${headerCell('serviceDate')}</tr>
        <tr>${headerCell('serviceStaffName',3)}</tr>
      </tbody></table>
      <table class="records" aria-label="明細"><colgroup><col style="width:12%"><col style="width:22%"><col style="width:34%"><col></colgroup>
        <thead><tr>${fields.map(field=>`<th scope="col"${interactive?` data-print-column="${field}" role="button" aria-pressed="false" tabindex="0"`:''}>${rowFields[field]}</th>`).join('')}</tr></thead>
        <tbody>${rows.map((row,index)=>`<tr>${fields.map(field=>cell(row.id+':'+field,`${page*rowsPerPage+index+1}行目・${rowFields[field]}`,row[field])).join('')}</tr>`).join('')}</tbody>
      </table>
      ${page===pages-1?`<table class="notes"><tbody><tr><th scope="row">特記事項、その他</th></tr><tr>${cell('notes','特記事項、その他',document.notes)}</tr></tbody></table>`:''}
    </main>`;
  }).join('');
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>強行シートの印刷</title><style>
  @page{size:A4 portrait;margin:8mm}
  *{box-sizing:border-box;print-color-adjust:exact}html,body{margin:0;background:white;color:#1e293b;font-family:"Yu Gothic",Meiryo,sans-serif}
  .paper{width:210mm;height:297mm;padding:8mm;overflow:hidden;break-inside:avoid;break-after:page}.paper:last-of-type{break-after:auto}
  h1{font-size:15pt;min-height:8mm;margin:0 0 4mm;text-align:center}
  table{width:100%;border-collapse:collapse;table-layout:fixed;margin:0 0 3mm}
  th,td{border:1px solid #475569;vertical-align:top;padding:0}
  th{background:#f1f5f9;font-size:9pt;padding:1.2mm;text-align:center}
  .cell{position:relative}.cell-text{position:absolute;inset:1.2mm;line-height:1.35;white-space:pre-wrap;overflow-wrap:anywhere;overflow:hidden}
  .identity th{width:21%;vertical-align:middle}.identity .cell{height:9mm}
  .identity .cell-text{display:grid;align-content:safe center;text-align:center;line-height:1.25}
  .records .cell{height:32mm}.records td:first-child{text-align:center}
  .notes th{text-align:left}.notes .cell{height:25mm}
  @media screen{[role=button]{cursor:pointer}.selected{background:#eff6ff;box-shadow:inset 0 0 0 2px #2563eb}.overflowing{outline:2px dashed #ea580c;outline-offset:-2px}}
  @media print{html,body,.paper{width:194mm}.paper{height:281mm;padding:0}}
  </style></head><body>${content}${interactive?PRINT_PREVIEW_SCRIPT:''}</body></html>`;
}

export function printForceDocument(document:ForcePrintDocument,settings:Pick<SupportPrintSettings,'fonts'>) {
  return printPreviewHtml(forcePrintHtml(document,settings),'強行シートの印刷',SUPPORT_PRINT_PAGE);
}
