import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = fs.readFileSync('src/lib/forceMonthlyActivities.ts','utf8');
const exports = {};
new Function('exports',ts.transpileModule(source,{compilerOptions:{module:1,target:9}}).outputText)(exports);
const {applyForceChatRows,readForceMonthlySettings,validateForceMonthlyActivities} = exports;

const memo = (activity,observation='記録本文') => ({activity,time:'14:30',observation});
const row = (id,fields={}) => ({id,time:'',activity:'',stepContent:'',observation:'',...fields});
const activities = validateForceMonthlyActivities([
  {activity:'【Ａ活動】',stepContent:'手順を一緒に確認する'},
  {activity:'休憩',stepContent:'本人と休憩場所を選ぶ'},
  {activity:'',stepContent:''},
]);
assert.equal(activities.length,2);
assert.throws(()=>validateForceMonthlyActivities([...activities,{activity:'A活動',stepContent:'重複'}]),/重複/);
assert.throws(()=>validateForceMonthlyActivities([{activity:'活動',stepContent:''}]),/入力してください/);

let id=0;
const newRowId=()=>String(++id);
const original=[
  row('saved',{activity:'A活動',observation:'保存済み',stepContent:'以前の手順'}),
  row('other',{activity:'準備',stepContent:'別の活動の手順'}),
  row('manual',{activity:'休憩',stepContent:'担当者が入力した手順'}),
  row('empty'),
];
const result=applyForceChatRows(original,[memo('休憩'),memo('Ａ活動'),memo('未登録'),memo('')],activities,newRowId);
assert.deepEqual(result.appliedRows,[2,3,4,5]);
assert.equal(result.rows[0],original[0]);
assert.equal(result.rows[1],original[1]);
assert.equal(result.rows[2].stepContent,'担当者が入力した手順');
assert.equal(result.rows[3].stepContent,'手順を一緒に確認する');
assert.equal(result.rows[4].stepContent,'');
assert.equal(result.rows[5].stepContent,'');
assert.equal(original[3].observation,'');
assert.equal(applyForceChatRows([], [memo('休憩')], activities,newRowId).rows[0].stepContent,'本人と休憩場所を選ぶ');

const scope={officeId:'office',childId:'child',month:'2026-12'};
const saved={...scope,revision:2,activities};
assert.equal(readForceMonthlySettings(saved,scope).revision,2);
assert.equal(readForceMonthlySettings(undefined,scope).activities.length,0);
for(const other of [{month:'2027-01'},{officeId:'other'},{childId:'other'}]){
  assert.throws(()=>readForceMonthlySettings(saved,{...scope,...other}),/確認できません/);
}
console.log('PASS: monthly activity pairs, normalized matching, single and bulk mapping, preserved manual entries, and scope validation');
