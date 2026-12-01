import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
function load(file,imports={},storage){const exports={};new Function('exports','require','sessionStorage',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports,id=>imports[id]||require(id),storage);return exports;}
const dates=load('src/lib/summaryChildOrder.ts'),values=new Map(),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)};
const nav=load('src/lib/summaryMonthNavigation.ts',{'./summaryChildOrder':dates},storage);
const now=new Date('2026-11-30T15:01:00Z');
assert.equal(nav.resolveSummaryMonth(null,null,now),'2026-12');
nav.rememberSummaryMonth('account','home','2026-10');
assert.equal(nav.resolveSummaryMonth(null,nav.readSummaryMonth('account','home'),now),'2026-10','児童の書類から戻った月を復元');
assert.equal(nav.resolveSummaryMonth('2026-09',nav.readSummaryMonth('account','home'),now),'2026-09','履歴・明示したURLの月を優先');
assert.equal(nav.readSummaryMonth('other','home'),null);assert.equal(nav.readSummaryMonth('account','search'),null);
nav.rememberSummaryMonth('account','home','2026-13');assert.equal(nav.readSummaryMonth('account','home'),'2026-10');
assert.equal(nav.resolveSummaryMonth('invalid','2026-00',now),'2026-12');
const reloaded=load('src/lib/summaryMonthNavigation.ts',{'./summaryChildOrder':dates},storage);assert.equal(reloaded.readSummaryMonth('account','home'),'2026-10');
const unavailable=load('src/lib/summaryMonthNavigation.ts',{'./summaryChildOrder':dates},{getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}});assert.equal(unavailable.readSummaryMonth('account','home'),null);unavailable.rememberSummaryMonth('account','home','2026-11');
const source=fs.readFileSync('src/pages/MonthlySummary.tsx','utf8');assert.ok(source.includes("resolveSummaryMonth(searchParams.get('month'),readSummaryMonth(accountId,selectedOfficeId))"));assert.ok(source.includes('next.set(\'month\',month)'));assert.ok(source.includes('{replace:true}'));
console.log('PASS: 表から児童を開いて戻る月の保持、URL・ブラウザ履歴の優先、再読込、アカウント・事業所分離、不正月・保存不可・日本時間の月境界');
