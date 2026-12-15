import * as XLSX from 'xlsx';
import {parseMonthFromSheetName,type ProfessionalImportOptions} from './professionalPlanImport';
import {professionalHoursStartDate} from './professionalHoursStartDate';
import {professionalPlanSheetStatus} from './professionalPlanSheetStatus';
export type ImportSheetReview={name:string;kind:'案'|'本案'|'利用時間';month:string;startDate?:string;rawDate:string;enabled:boolean;canImport:boolean;warning:string;hidden:boolean};
export function professionalImportReviewSheets(workbook:XLSX.WorkBook,options:ProfessionalImportOptions={},allowUndatedHours=false):ImportSheetReview[]{
  return workbook.SheetNames.flatMap(name=>{
    if(name.normalize('NFKC').includes('原本'))return [];
    const sheet=workbook.Sheets[name];if(!sheet)return [];
    const title=professionalPlanSheetStatus(sheet),hours=/(利用時間|別表|提供時間|スケジュール)/.test(name)||/別表/.test(title.title);
    const date=professionalHoursStartDate(sheet,!!workbook.Workbook?.WBProps?.date1904);
    const named=parseMonthFromSheetName(name,date.date?.slice(0,7));
    if(!hours&&!title.title&&!named)return [];
    const kind=hours?'利用時間':/(?:案|\(案\)|【案】|\[案\])$/.test(name.normalize('NFKC').replace(/\s/g,''))||title.status==='draft'?'案':'本案';
    const month=hours?date.date?.slice(0,7)||(allowUndatedHours?options.undatedHoursMonths?.[name]||'':''):options.sheetMonths?.[name]||date.date?.slice(0,7)||named||'';
    const canImport=!hours||!!date.date||allowUndatedHours;
    const warning=!canImport?'開始日が読み取れない利用時間は取り込みません。':!month?'登録する年月を選んでください。':named&&date.date&&named!==date.date.slice(0,7)?'シート名と開始日の年月が異なります。中身を確認して登録月を選んでください。':'';
    const hidden=!!workbook.Workbook?.Sheets?.find(sheet=>sheet.name===name)?.Hidden;
    return [{name,kind,month,startDate:date.date,rawDate:date.raw,enabled:canImport&&options.excludedSheets!==undefined&&!options.excludedSheets.includes(name),canImport,warning,hidden}];
  });
}
export function professionalImportReviewOptions(workbook:XLSX.WorkBook,sheets:ImportSheetReview[]):ProfessionalImportOptions{
  const selected=sheets.filter(sheet=>sheet.enabled);
  if(!selected.length)throw new Error('取り込むシートを選択してください。');
  for(const sheet of selected)if(!sheet.canImport||!/^\d{4}-(0[1-9]|1[0-2])$/.test(sheet.month))throw new Error('シート「'+sheet.name+'」の登録月を選んでください。');
  const undatedHours=selected.filter(sheet=>sheet.kind==='利用時間'&&!sheet.startDate);
  return {
    sheetMonths:Object.fromEntries(selected.filter(sheet=>sheet.kind!=='利用時間').map(sheet=>[sheet.name,sheet.month])),
    ...(undatedHours.length?{undatedHoursMonths:Object.fromEntries(undatedHours.map(sheet=>[sheet.name,sheet.month]))}:{}),
    excludedSheets:workbook.SheetNames.filter(name=>!selected.some(sheet=>sheet.name===name)),
  };
}
