// Prepare a narrowly scoped Hosting hotfix without publishing the unpaired common-save update.
// Input is a previously authenticated Hosting file manifest. No Firestore access.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import ts from 'typescript';

const root=path.resolve(process.argv[2]||'.release-review.local');
const manifest=JSON.parse(await fs.readFile(path.join(root,'public-base-manifest.local.json'),'utf8'));
const out=path.join(root,'release-dist');
const hash=data=>createHash('sha256').update(data).digest('hex');
const originals=new Map();
for(const file of manifest.files.filter(file=>!file.path.startsWith('/__/'))){
  assert(!file.path.includes('..'));
  const response=await fetch('https://test-syorui.web.app'+file.path);
  assert(response.ok,file.path);
  const bytes=Buffer.from(await response.arrayBuffer());
  assert.equal(hash(gzipSync(bytes,{level:9})),file.hash,'Published base changed: '+file.path);
  originals.set(file.path,bytes);
}
const entry='/assets/index-H95_O970.js';
const original=originals.get(entry).toString('utf8');
const source=ts.createSourceFile('published.js',original,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
const matches=[];
function visit(node){
  if(ts.isObjectLiteralExpression(node)&&node.parent.name?.getText(source)==='value'){
    const names=node.properties.map(p=>p.name?.getText(source)).sort().join(',');
    if(names==='busy,canReview,edit,error,mode,notes,select,toggle')matches.push(node);
  }
  ts.forEachChild(node,visit);
}
visit(source);
assert.equal(matches.length,1);
const target=matches[0],oldContext=target.getText(source);
const inactive='{mode:false,canReview:false,notes:[],select:()=>{},edit:()=>{},toggle:async()=>{},busy:false,error:""}';
assert.equal(original.split('26.12.2.3').length,2);
assert(!original.includes('communicationRecords'),'Common-save update must remain unpublished');
let patched=original.slice(0,target.getStart(source))+inactive+original.slice(target.end);
patched=patched.replace('26.12.2.3','26.12.10.1');
// Prove every byte outside the review context and version literal was preserved.
assert.equal(patched.replace(inactive,oldContext).replace('26.12.10.1','26.12.2.3'),original);
const syntax=ts.createSourceFile('hotfix.js',patched,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
assert.equal(syntax.parseDiagnostics.length,0);
const newEntry='/assets/index-review-'+hash(patched).slice(0,12)+'.js';
const html=originals.get('/index.html').toString('utf8');
assert.equal(html.split(entry).length,2);
const nextHtml=html.replace(entry,newEntry);
assert.equal(nextHtml.replace(newEntry,entry),html);
for(const [name,bytes] of originals){
  const destination=path.join(out,name.slice(1));
  await fs.mkdir(path.dirname(destination),{recursive:true});
  await fs.writeFile(destination,name==='/index.html'?nextHtml:bytes);
}
await fs.writeFile(path.join(out,newEntry.slice(1)),patched);
const config=JSON.parse(await fs.readFile('firebase.json','utf8'));
await fs.writeFile(path.join(root,'firebase.review.local.json'),JSON.stringify({hosting:{...config.hosting,public:'release-dist'}},null,2));
const report={baseVersion:manifest.version,version:'26.12.10.1',originalEntry:entry,entry:newEntry,originalSha256:hash(original),sha256:hash(patched),unchangedFiles:[...originals.keys()].filter(name=>name!=='/index.html'),changes:['Review context disabled; annotations retained','Version literal','HTML module URL'],firestoreAccess:false};
await fs.writeFile(path.join(root,'review-hotfix-report.local.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
