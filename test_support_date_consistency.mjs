import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
function load(path,imports={}){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:1,target:9}}).outputText,{exports,require:id=>imports[id]||require(id)});return exports;}
const offices=load('src/lib/officeUtils.ts');
const scope=load('src/lib/excelExportOfficeScope.ts',{'./officeUtils':offices});
const dates=load('src/lib/supportOfficeAttendance.ts',{'./excelExportOfficeScope':scope});
const records=load('src/lib/supportDailyRecords.ts',{'./supportOfficeAttendance':dates,'./excelExportOfficeScope':scope});
const editing=load('src/lib/supportRowEditing.ts',{'./supportOfficeAttendance':dates});
const futures=load('src/lib/supportFuturePlans.ts',{'./supportOfficeAttendance':dates,'./excelExportOfficeScope':scope});
const office=offices.OFFICE_IDS.HOME,child={id:'synthetic',offices:[office]},month='2026-11';
const make=(id,date,archived=false)=>({id,localKey:id,childId:child.id,officeId:office,planMonth:month,date,archived,staffId:'',type:'tree_report',content:{externalInfo:'元日の通信',futurePlan:'元日の予定',resultInfo:'保存済みの結果',supportContent:[],isVerified:false},createdAt:'',updatedAt:''});
// 旧形式と新形式が混在した同日重複を再現。解除は全件へ反映し、本文を残す。
const stored=[make('a','2026-11-09'),make('b','11月9日'),make('c','2026-11-10',true)];
const grouped=records.groupSupportDailyRecords(stored.map(data=>({id:data.id,data})),child,office,month);
assert.equal(grouped['11月9日'].length,2);
const oldUndo=stored.map(row=>row.id==='a'?{...row,archived:true}:row);
assert.equal(oldUndo.filter(row=>!row.archived).length,1);
const ids=new Set(grouped['11月9日'].map(row=>row.id));
const fixedUndo=stored.map(row=>ids.has(row.id)?{...row,archived:true}:row);
assert.equal(fixedUndo.filter(row=>!row.archived).length,0);
assert.equal(fixedUndo[1].content.resultInfo,'保存済みの結果');
// 一覧で再採用した日は、個別画面の過去の削除設定より優先する。
assert.equal(records.supportDateIsVisible('11月9日',['11月9日'],grouped['11月9日']),true);
assert.equal(records.supportDateIsVisible('11月10日',['11月10日'],grouped['11月10日']),false);
// 結果の編集が、別画面で解除した採用日や更新済みの予定を巻き戻さない。
const baseline=stored[0],edited={...baseline,content:{...baseline.content,resultInfo:'追記した結果'}};
const patch=records.supportDailyUpdate({...edited,updatedAt:'now'},edited,baseline);
assert.equal(patch['content.resultInfo'],'追記した結果');
assert.ok(!('content' in patch));assert.ok(!('archived' in patch));assert.ok(!('content.futurePlan' in patch));
const database={...baseline,archived:true,content:{...baseline.content,futurePlan:'別画面で更新した予定'}};
for(const [key,value] of Object.entries(patch)){if(key.startsWith('content.'))database.content[key.slice(8)]=value;else database[key]=value;}
assert.equal(database.archived,true);assert.equal(database.content.futurePlan,'別画面で更新した予定');
assert.equal(database.content.resultInfo,'追記した結果');
// 空の仮想行への日付変更でも、元の日の通信・予定を複製しない。
const destination={...make(undefined,'11月12日',true),localKey:'virtual',content:{externalInfo:'',futurePlan:'',resultInfo:'',supportContent:[]}};
const rows=[baseline,destination],attendance=new Set(['11月9日','11月12日']);
const moved=editing.moveSupportRowDate(rows,baseline,'11月12日',month,attendance,{},{});
assert.ok(!moved.error);assert.equal(moved.rows.length,1);assert.equal(moved.rows[0].date,'11月12日');
assert.equal(moved.rows[0].content.futurePlan,'');assert.equal(moved.rows[0].content.externalInfo,'');
assert.equal(moved.rows[0].content.resultInfo,'保存済みの結果');assert.equal(rows[0].date,'2026-11-09');
assert.ok(editing.moveSupportRowDate(rows,baseline,'11月',month,attendance,{},{}).error);
assert.ok(editing.moveSupportRowDate(rows,baseline,'12月12日',month,attendance,{},{}).error);
assert.ok(editing.moveSupportRowDate([baseline,make('existing','11月12日')],baseline,'11月12日',month,attendance,{},{}).error);
// 最新ソースの明示的な削除を、別形式の古い予定から復活させない。
const source=(date,data)=>({id:office+'_'+date,data:{officeId:office,...data}});
const cleared=futures.collectOfficeFuturePlans([source('2026-11-09',{updatedAt:'2026-11-20T01:00:00Z',results:{[child.id]:{futurePlan:'古い予定'}}})],[source('2026-11-09',{updatedAt:'2026-11-21T01:00:00Z',future_plan:''})],child,office,month,attendance);
assert.equal(cleared['11月9日'],'');
console.log('PASS: duplicate adoption, mixed date formats, re-adopted excluded date, stale save isolation, atomic date move, duplicate destination protection and explicit plan clearing');
