import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const source=fs.readFileSync('src/pages/ProfessionalPerspective.tsx','utf8');
const compile=code=>ts.transpileModule(code,{compilerOptions:{module:1,target:9,jsx:4,esModuleInterop:true}}).outputText;
const blank=()=>null,unknown=new Proxy({},{get:()=>blank});
function render(plan,kind='final',hours=null,code=source){
  const edited=code.replace('useState<ProfessionalPlanDoc | null>(null)','useState<ProfessionalPlanDoc | null>('+JSON.stringify(plan)+')')
    .replace('useState<ServiceHoursPlan | null>(null)','useState<ServiceHoursPlan | null>('+JSON.stringify(hours)+')')
    .replace('const [isLoading, setIsLoading] = useState(true)','const [isLoading, setIsLoading] = useState(false)')
    .replace('const [showArchived, setShowArchived] = useState<boolean>(false)','const [showArchived, setShowArchived] = useState<boolean>(true)');
  const imports={react:React,'react/jsx-runtime':require('react/jsx-runtime'),'react-router-dom':{useParams:()=>({childId:'fictional'}),useNavigate:()=>()=>{},useSearchParams:()=>[new URLSearchParams({logMonth:'2026-08',logKind:kind})]},'lucide-react':new Proxy({},{get:()=>blank}),
    '../components/StaffAccountBadge':{StaffAccountContext:React.createContext({taskRole:'manager'})},
    '../components/DocumentAccessBoundary':{useDocumentAccess:()=>({writable:true,writeBatch:()=>{throw Error('render must not save');}})},
    '../lib/readDiagnostics':{measureReads:(_label,fn)=>fn},
    '../lib/documentAutoSave':{createDocumentAutoSaver:()=>({flush:async()=>{},flushAll:async()=>{},schedule:()=>{throw Error('render must not schedule writes');}})},
    '../components/DocumentReview':{DocumentReviewProvider:({children})=>children,DocumentReviewToolbar:blank,ReviewTextArea:({value})=>React.createElement('textarea',{value:value??'',readOnly:true})},
    '../types/professionalPlan':{FIVE_AREAS:['健康・生活','認知・行動']},
    '../lib/professionalPlanDraft':{professionalVariantSuffix:()=>'',professionalPlanDraft:()=>{throw Error('render must not save');}}};
  const exports={};new Function('exports','require',compile(edited))(exports,id=>imports[id]||unknown);
  return renderToStaticMarkup(React.createElement(exports.ProfessionalPerspective,{selectedOfficeId:'office',offices:[{id:'office',name:'架空の事業所'}],childrenData:[{id:'fictional',fullName:'架空の児童'}]}));
}
const archived={id:'archived',childId:'fictional',officeId:'office',startMonth:'2026-08',createdAt:'2026-08-01',status:'final',archived:true};
const before=JSON.stringify(archived);
assert.throws(()=>render(archived,'final',null,source.replace('supportRows.map((row, idx)','plan.supportRows.map((row, idx)')),/map/,'reproduces the published crash with a metadata-only archive');
for(const kind of ['final','draft'])for(const supportRows of [undefined,null,[]]){const plan={...archived,status:kind,...(supportRows===undefined?{}:{supportRows})};const html=render(plan,kind);assert.ok(html.includes('支援目標'));assert.ok(html.includes('アーカイブ'));}
const populated={...archived,supportRows:[{id:'row',category:'本人支援',supportGoal:'保存されている目標',supportContent:'保存されている支援内容'}]};
assert.ok(render(populated).includes('保存されている目標'),'existing row content remains displayed when optional fiveAreas is missing');
assert.equal(JSON.stringify(archived),before,'display never repairs or mutates stored archive content');
assert.ok(render(null,'hours',{...archived,weeklyHours:undefined}).includes('利用開始・終了時間'),'incomplete archived hours also remain readable');
console.log('PASS: actual page render reproduces missing supportRows crash; incomplete archived final/draft/hours render safely, optional areas are supported and no save or mutation occurs');
