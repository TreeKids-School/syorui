import * as XLSX from 'xlsx';
import {supportDailyIdentity} from './supportDailyIdentity';
import {parseSheetRecords} from './implementationExcelSheet';
import {previewTransfer} from './documentTransfer';
import type {TransferScope} from './documentTransfer';
import type {TransferRecord} from './documentTransferFormat';
import type {Child} from '../data/mockData';
import {collection,query,where,getDocs} from './clinicalFirestore';
import {db} from './firebase';
import {excelExportOfficePriority} from './excelExportOfficeScope';
import {measureRead} from './readDiagnostics';

export const validImportMonth = (month: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(month);

export function detectImplementationSheetMonth(name: string, rows: unknown[][]) {
  const monthIn = (value: string) => {
    const text = value.normalize('NFKC').replace(/\s/g, '');
    const western = text.match(/(?:^|\D)((?:19|20)\d{2})(?:年|[-_.\/])?(0?[1-9]|1[0-2])(?:月|\D|$)/);
    const era = text.match(/(令和|平成)(元|\d{1,2})年(0?[1-9]|1[0-2])月/);
    if (western) return western[1] + '-' + western[2].padStart(2, '0');
    if (era) return String((era[1] === '令和' ? 2018 : 1988) + (era[2] === '元' ? 1 : Number(era[2]))) + '-' + era[3].padStart(2, '0');
    return '';
  };
  const named = monthIn(name);
  if (named) return named;
  const headerEnd = rows.findIndex(row => row.some(value => String(value).trim() === '日付'));
  const candidates = rows.slice(0, headerEnd < 0 ? 12 : Math.min(headerEnd, 30))
    .flatMap(row => row.map((value,index) => {
      const cell = String(value ?? '');
      const next = String(row[index+1] ?? '');
      return monthIn(cell) || (/年\s*$/.test(cell) && /^\s*\d{1,2}\s*月\s*$/.test(next.normalize('NFKC')) ? monthIn(cell+next) : '');
    })).filter(Boolean);
  const months = [...new Set(candidates)];
  if (months.length || headerEnd < 0) return months.length === 1 ? months[0] : '';
  const dateColumn = rows[headerEnd].findIndex(value=>String(value).trim()==='日付');
  const datedMonths = [...new Set(rows.slice(headerEnd+1).map(row=>monthIn(String(row[dateColumn] ?? ''))).filter(Boolean))];
  return datedMonths.length === 1 ? datedMonths[0] : '';
}

export function readImplementationSheets(workbook: XLSX.WorkBook) {
  return workbook.SheetNames.map((name, index) => {
    const sheet = workbook.Sheets[name];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {header:1, raw:false, defval:''});
    const detected = detectImplementationSheetMonth(name, rows);
    const sample = parseSheetRecords(rows, detected || '2000-01');
    return {name, sheet, rows, detected, hidden:!!workbook.Workbook?.Sheets?.[index]?.Hidden,
      hasRecords:sample.records.length > 0, hasGoals:!!sample.goals};
  });
}

export type ImplementationSheet = ReturnType<typeof readImplementationSheets>[number];
export type ImplementationImportScope = {officeId:string; child:Child & {id:string}; staffId:string; staffName:string};

export function implementationTransferScope(context:Pick<ImplementationImportScope,'officeId'|'child'>, month:string):TransferScope {
  return {book:'implementation', officeId:context.officeId, month, children:[context.child], childId:context.child.id};
}

export async function loadImplementationImportMonth(scope:TransferScope) {
  const child = scope.children[0];
  const kinds = ['supportPlans','daily_reports'] as const;
  const records = await Promise.all(kinds.map(async kind=>{
    const monthField = kind==='supportPlans'?'month':'planMonth';
    const snapshot = await measureRead('個人Excel取込の登録済み確認',getDocs(query(collection(db,kind),
      where('childId','==',scope.childId),where(monthField,'==',scope.month))));
    return snapshot.docs.flatMap((record):TransferRecord[]=>{
      const data = record.data();
      if (!excelExportOfficePriority(data,record.id,child,scope.officeId,scope.month)) return [];
      return [{kind,id:record.id,childId:child.id!,childName:child.fullName,officeId:scope.officeId,month:scope.month,data}];
    });
  }));
  return records.flat();
}

export function implementationSheetRecords(sheet:ImplementationSheet, month:string, context:ImplementationImportScope, existing:TransferRecord[], includeGoals:boolean) {
  if (!validImportMonth(month)) throw new Error('登録月を指定してください。');
  const {records, goals} = parseSheetRecords(sheet.rows, month);
  if (!records.length) throw new Error(`${sheet.name}に取り込める記録がありません。`);
  const {child, officeId, staffId, staffName} = context;
  const base = {childId:child.id,childName:child.fullName,officeId,month};
  const days = new Set<string>();
  const output:TransferRecord[] = records.map(record => {
    const day = record.formattedDate.slice(-2);
    const date = month + '-' + day;
    const [year,monthNum] = month.split('-').map(Number);
    if (Number(day) < 1 || Number(day) > new Date(year,monthNum,0).getDate()) {
      throw new Error(`${sheet.name}の${Number(day)}日は登録月にありません。`);
    }
    if (days.has(day)) throw new Error(`${sheet.name}に${Number(day)}日の記録が複数あります。`);
    days.add(day);
    const saved = existing.filter(row => row.kind === 'daily_reports' && row.data.date?.slice(0,10) === date);
    if (saved.length > 1) throw new Error(`${date}の登録済み記録が複数あります。`);
    const id = saved[0]?.id || supportDailyIdentity(officeId,child.id!,date);
    return {...base, kind:'daily_reports', id, data:{date, staffId, staffName, content:{
      supportContent:record.supportContent, resultInfo:record.resultInfo, isVerified:false,
      ...(record.futurePlan ? {futurePlan:record.futurePlan} : {}),
    }}};
  });
  if (includeGoals && goals) output.push({...base, kind:'supportPlans',
    id:`${officeId}_${child.id}_${month}`, data:{goals,author:staffName}});
  return output;
}

export function implementationMonthRecordIds(records:TransferRecord[]) {
  return JSON.stringify(records.map(record=>record.kind+'/'+record.id).sort());
}

export async function reviewImplementationSheet(sheet:ImplementationSheet, month:string, context:ImplementationImportScope, includeGoals:boolean) {
  const scope = implementationTransferScope(context, month);
  const existing = await loadImplementationImportMonth(scope);
  const rows = await previewTransfer(implementationSheetRecords(sheet,month,context,existing,includeGoals),scope);
  const error = rows.find(row => row.error)?.error;
  if (error) throw new Error(error);
  return {scope, rows, existing:existing.length>0 || rows.some(row => row.exists || row.sharedOverwrite),
    recordIds:implementationMonthRecordIds(existing)};
}
