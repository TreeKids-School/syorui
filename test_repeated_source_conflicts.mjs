import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
function load(file){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports,id=>id.startsWith('.')?load(path.resolve(path.dirname(file),id+'.ts')):require(id));return exports;}
const {sameConflictText,futurePlanConflicts,treeCommunicationConflicts,legacySourcePlans}=load('src/lib/futurePlanConflicts.ts');
const context={officeId:'office',childId:'fictional',childName:'架空の児童',month:'2026-12'};
const body='こんにちは、イエローです😀\n今日のツリー通信です！\n\n職員の声かけで、計算を見直した。';
const rows=[{date:'12月1日',content:{externalInfo:body}}],before=JSON.stringify(rows);
for(const variant of [body.replaceAll('\n','\r\n'),body.replaceAll('\n','\n\n'),body.replaceAll('、','、　'),body.replace('イエロー','イエ\u200bロー'),body.replaceAll('\n',''),body+' \n']){
  assert.equal(sameConflictText(body,variant),true);
  assert.equal(treeCommunicationConflicts(rows,{'12月1日':variant},context).length,0);
}
assert.equal(sameConflictText('ガラス','カ\u3099ラス'),true,'Unicode composition is formatting');
assert.equal(sameConflictText('can not','cannot'),false,'keep meaningful word boundaries');
assert.equal(sameConflictText('1 2','12'),false,'do not merge different numbers');
for(const different of [body.replace('見直した','見直さなかった'),body.replace('計算','制作'),body.replace('😀','😢')])assert.equal(treeCommunicationConflicts(rows,{'12月1日':different},context).length,1);
assert.equal(futurePlanConflicts([{date:'12月1日',content:{futurePlan:'\u200b'}}],{'12月1日':'予定あり'},context).length,0,'invisible-only text is blank');
const sources={'12月1日':'古い日誌の文章','12月2日':'別の日の文章'};
const unresolved=legacySourcePlans(sources,context.month,()=>false);assert.equal(treeCommunicationConflicts(rows,unresolved,context).length,1);
const resolved=legacySourcePlans(sources,context.month,date=>date==='2026-12-01');
assert.equal(treeCommunicationConflicts(rows,resolved,context).length,0,'never recompare old copies after canonical resolution');assert.equal(resolved['12月2日'],'別の日の文章');
assert.equal(JSON.stringify(rows),before,'comparison never modifies or saves either text');
const summary=fs.readFileSync('src/pages/MonthlySummary.tsx','utf8');assert.ok(summary.includes('legacySourcePlans(mergedData.treeCommTexts'));assert.ok(summary.includes('legacySourcePlans(mergedData.treeCommFutures'));
const notice=fs.readFileSync('src/components/FuturePlanConflictNotice.tsx','utf8');assert.ok(!notice.includes('setRequired'));assert.ok(!notice.includes('setTimeout'));assert.ok(notice.includes('onClick={()=>setOpen(true)}'));assert.ok(notice.includes('{open&&'));
console.log('PASS: Japanese spacing/linebreak/Unicode equivalence, real changes still notify, canonical resolution excludes old copies, no auto popup and no text mutation');
