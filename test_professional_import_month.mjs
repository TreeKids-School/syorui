import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript'),XLSX=require('xlsx');
function load(file,imports={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports,id=>imports[id]||require(id));return exports;}
const parser=load('src/lib/professionalPlanImport.ts',{'./professionalPlanSheetStatus':load('src/lib/professionalPlanSheetStatus.ts'),'./professionalPlanDraft':load('src/lib/professionalPlanDraft.ts'),'./professionalHoursStartDate':load('src/lib/professionalHoursStartDate.ts')});
for(const name of ['202503','202503案','202503copy','2025-03','2025-3案','2025_3(1)','2025.3','2025年3月','２０２５年３月（案）','20250331','2025-3-31','2025年3月31日','令和7年3月','R7年3月31日'])assert.equal(parser.parseMonthFromSheetName(name),'2025-03',name);
for(const name of ['202530','2025-30','2025-00','202500','202513','2025301','202503001','202503311','2025-03-001','2025-03-320','2025年3月301日','2025-2-30','20250229','2025年2月29日','原本202503','202503原本','30','3月','旧計画'])assert.equal(parser.parseMonthFromSheetName(name),null,name);
assert.equal(parser.parseMonthFromSheetName('3月案','2025-03'),'2025-03');
assert.equal(parser.parseMonthFromSheetName('3月案','2025-04'),'2025-03','月の不一致は呼出側で検出する');
assert.equal(parser.parseMonthFromSheetName('20240229'),'2024-02');
for(const value of ['2025年2月30日','2025-02-29','2025-13-01','2025/3/321','2025-30','3/4/2025','2025年3月301日'])assert.equal(parser.parseKanjiDate(value),null,value);
assert.equal(parser.parseKanjiDate('2024年2月29日').formattedDate,'2024-02-29');
assert.equal(parser.parseKanjiDate('R7.3.15').formattedDate,'2025-03-15');
const plan=date=>XLSX.utils.aoa_to_sheet([['個別支援計画書'],['開始年月日',date],['長期目標','検証用の支援目標']]);
function book(sheets){const wb=XLSX.utils.book_new();for(const [name,sheet]of sheets)XLSX.utils.book_append_sheet(wb,sheet,name);return XLSX.read(XLSX.write(wb,{type:'buffer',bookType:'xlsx'}),{type:'buffer'});}
let parsed=parser.parseProfessionalWorkbook(book([['202530',plan('2025年3月15日')]]),'child');
assert.deepEqual(Object.keys(parsed.periods),['2025-03']);assert.equal(parsed.periods['2025-03'].finalPlan.createdAt,'2025-03-15');assert.ok(parsed.logs.some(log=>log.includes('開始年月日 2025-03-15')));
assert.throws(()=>parser.parseProfessionalWorkbook(book([['202530',plan('')]]),'child'),/シート「202530」.*対象月/);
assert.throws(()=>parser.parseProfessionalWorkbook(book([['202503',plan('2025年4月1日')]]),'child'),/対象月.*開始年月日.*異なります/);
assert.throws(()=>parser.parseProfessionalWorkbook(book([['3月',plan('2025年4月1日')]]),'child'),/異なります/);
assert.throws(()=>parser.parseProfessionalWorkbook(book([['202503',plan('2025年2月30日')]]),'child'),/開始年月日.*読み取れません/);
parsed=parser.parseProfessionalWorkbook(book([['202503',plan('')],['原本202530',plan('')],['資料202530',XLSX.utils.aoa_to_sheet([['一般資料']])]]),'child');assert.deepEqual(Object.keys(parsed.periods),['2025-03']);
console.log('PASS: strict month/date boundaries, fullwidth/era/suffix formats, invalid month 30 rejection, no current-year guessing, calendar/leap-day validation, labelled start-date fallback, midmonth preservation and conflicting dates rejected with sheet names');
