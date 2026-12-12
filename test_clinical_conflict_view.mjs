import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript'),React=require('react');
function load(file,imports={}){const exports={};new Function('exports','require',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:9,jsx:4}}).outputText)(exports,id=>imports[id]||require(id));return exports;}
const view=load('src/lib/clinicalConflictView.ts');
const candidates=[
 {path:'children/demo/app_categories/書類管理/tree_communications/2026-12-01',fields:{body:'同じ通信',futurePlan:''}},
 {path:'reports/demo_2026-12-01',fields:{body:'同じ通信',futurePlan:''}},
 {path:'daily_reports/demo-row',fields:{body:'同じ通信',futurePlan:''}},
];
assert.equal(view.clinicalCandidateGroups(candidates).length,1);
assert.equal(view.clinicalCandidateGroups(candidates)[0].sources.length,3);
const changed=[...candidates,{path:'daily_reports/other',fields:{body:'別の通信',futurePlan:''}}];
assert.deepEqual(view.clinicalCandidateGroups(changed).map(group=>group.index),[0,3]);
assert.equal(view.clinicalCandidateGroups(changed,'futurePlan').length,1);
const conflict={id:'fictional-request',code:'clinical-initial-choice',details:{scope:{officeId:'demo',childId:'child',date:'2026-12-01'},draft:{futurePlan:'今回入力した予定'},candidates}};
let stateIndex=0;const states=[[conflict],false,'',true,false,[]],selected=[];
const ui=load('src/components/ClinicalSaveConflicts.tsx',{
 react:{...React,useEffect:()=>{},useRef:()=>({current:null}),useState:value=>[states[stateIndex++]??value,()=>{}],useContext:()=>({children:[{id:'child',fullName:'架空児童'}]})},
 '../lib/clinicalFirestore':{clinicalRuntime:{resolve:async(...args)=>selected.push(args)}},
 '../lib/clinicalConflictView':view,'../lib/manualFutureDraftStore':load('src/lib/manualFutureDraftStore.ts'),'./ViewportModal':{ViewportModal:'modal'},'./OfficeNavigationContext':{OfficeNavigationContext:{}},
});
globalThis.window={dispatchEvent:()=>{}};globalThis.CustomEvent=class{};
const elements=[];function walk(node){if(!node||typeof node!=='object')return;elements.push(node);React.Children.forEach(node.props?.children,walk);}
function text(node){return typeof node==='string'?node:node&&typeof node==='object'?React.Children.toArray(node.props?.children).map(text).join(''):'';}
walk(ui.ClinicalSaveConflicts());
const content=text(elements[0]);assert.ok(content.includes('架空児童'));assert.ok(content.includes('今回入力した予定'));assert.ok(content.includes('今後の予定'));assert.ok(!content.includes('futurePlan'));assert.ok(!content.includes('children/demo'));assert.ok(!content.includes('{}'));
const choose=elements.filter(node=>node.type==='button'&&text(node)==='業務管理日誌の文章を使う');assert.equal(choose.length,1,'three identical storage copies must produce one choice, not three');choose[0].props.onClick();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(selected,[['fictional-request','candidate',0]]);
states[0]={id:'concurrent-request',code:'clinical-conflict',message:'最新版と入力中の文章を確認してください。',details:{scope:conflict.details.scope,draft:{futurePlan:'入力中の予定'},latest:{fields:{body:'保存済みの通信',futurePlan:'別画面で更新した予定'}}}};
if(!Array.isArray(states[0]))states[0]=[states[0]];stateIndex=0;elements.length=0;walk(ui.ClinicalSaveConflicts());
assert.ok(text(elements[0]).includes('どちらを使いますか？'));assert.ok(text(elements[0]).includes('入力中の予定'));assert.ok(text(elements[0]).includes('別画面で更新した予定'));
assert.equal(elements.filter(node=>node.type==='button'&&text(node)==='今回の入力を保存する').length,1);
assert.equal(elements.filter(node=>node.type==='button'&&text(node)==='保存済みの内容を残す').length,1);
const savedCard=elements.find(node=>node.props?.['aria-label']==='いま保存されている内容');
const draftCard=elements.find(node=>node.props?.['aria-label']==='今回入力した内容');
assert.ok(text(savedCard).includes('別画面で更新した予定')&&text(savedCard).includes('保存済みの内容を残す'));
assert.ok(text(draftCard).includes('入力中の予定')&&text(draftCard).includes('今回の入力を保存する'));
assert.ok(!text(savedCard).includes('入力中の予定')&&!text(draftCard).includes('別画面で更新した予定'));
for(const [label,choice] of [['保存済みの内容を残す','latest'],['今回の入力を保存する','draft']]){
 const button=elements.find(node=>node.type==='button'&&text(node)===label);
 button.props.onClick();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(selected.at(-1),['concurrent-request',choice,undefined]);
}
states[0]={...conflict,details:{...conflict.details,field:'futurePlan',editedField:true,reason:'source-changed',candidates:[{path:'reports/demo',fields:{body:'通信',futurePlan:'別画面の最新予定'}}]}};
if(!Array.isArray(states[0]))states[0]=[states[0]];stateIndex=0;elements.length=0;walk(ui.ClinicalSaveConflicts());
assert.equal(elements.filter(node=>node.type==='button'&&text(node)==='この今後の予定を使う').length,0,'an edited-field comparison must not label a draft overwrite as selecting a source');
const saveDraft=elements.find(node=>node.type==='button'&&text(node)==='今回入力した文章を使う');assert.ok(saveDraft);saveDraft.props.onClick();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(selected.at(-1),['fictional-request','draft',undefined]);
const metadata={childId:'hidden-child',officeId:'hidden-office',date:'2026-12-02',planMonth:'2026-12',staffId:'',staffName:'架空職員',type:'tree_report','content.supportContent':[],'content.resultInfo':'','content.isVerified':false,archived:true,createdAt:{_methodName:'serverTimestamp'}};
const stored={childId:'hidden-child',officeId:'hidden-office',date:'2026-12-02',planMonth:'2026-12',staffId:'',staffName:'架空職員',type:'tree_report',content:{supportContent:[],resultInfo:'',isVerified:false},archived:true,_clinicalRevision:1,createdAt:{seconds:123},updatedAt:{seconds:124}};
assert.deepEqual(view.clinicalBusinessChanges(metadata,stored),[]);
states[0]={id:'metadata-only',code:'clinical-row-conflict',details:{scope:conflict.details.scope,draft:metadata,latest:stored}};if(!Array.isArray(states[0]))states[0]=[states[0]];stateIndex=0;elements.length=0;walk(ui.ClinicalSaveConflicts());
const metadataText=text(elements[0]);for(const hidden of ['hidden-child','hidden-office','childId','serverTimestamp','seconds','_clinicalRevision','{'])assert.ok(!metadataText.includes(hidden));
assert.ok(metadataText.includes('文章や入力項目の違いはありません'));assert.equal(elements.filter(node=>node.type==='button'&&text(node)==='今回の入力を保存する').length,0);
console.log('PASS: identical candidate grouping, original selection indices, child/date labels, human field names and no raw paths or empty JSON');

states[0]=[conflict];states[3]=false;stateIndex=0;elements.length=0;walk(ui.ClinicalSaveConflicts());assert.ok(!elements.some(node=>node.props?.role==='dialog'));assert.ok(elements.some(node=>node.props?.role==='status'));assert.equal(elements.filter(node=>node.type==='button'&&text(node)==='内容を確認').length,1);assert.ok(!text(elements[0]).includes('今回入力した予定'));console.log('PASS: conflicts do not automatically open a modal while typing; explicit review is required');

const later={...conflict,id:'newer-input',details:{...conflict.details,draft:{futurePlan:'入力をさらに続けた予定'}}};assert.deepEqual(view.enqueueClinicalConflict([conflict],later,null).map(item=>item.id),['newer-input']);assert.deepEqual(view.enqueueClinicalConflict([conflict],later,conflict.id).map(item=>item.id),[conflict.id,'newer-input']);const latestInput={...later,id:'latest-input'};assert.deepEqual(view.enqueueClinicalConflict([conflict,later],latestInput,conflict.id).map(item=>item.id),[conflict.id,'latest-input']);

states[0]=[{...conflict,details:{...conflict.details,field:'futurePlan',editedField:true,candidates:[{path:'reports/demo',fields:{futurePlan:'実際に選ぶ日誌の文章'}}]}}];states[3]=true;stateIndex=0;elements.length=0;walk(ui.ClinicalSaveConflicts());const candidateButton=elements.find(node=>node.type==='button'&&text(node)==='業務管理日誌の文章を使う');assert.ok(!candidateButton.props.disabled);candidateButton.props.onClick();await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(selected.at(-1),['fictional-request','candidate',0]);
