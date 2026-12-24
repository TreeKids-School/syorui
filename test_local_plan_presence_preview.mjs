import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),exports={};
new Function('exports',require('typescript').transpileModule(readFileSync('src/lib/localPlanPresencePreview.ts','utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports);
const values=new Map(),storage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)},scope=['project','staff','office','2026-12'];
const enabled=(dev=true,selection=scope,search='')=>exports.localPlanPresencePreviewEnabled(dev,selection,search,storage);
const pilot=['documents-debug','test-syorui--debug-abc123.web.app','test-octopus-5b254','LNrWc8f6G703aUYRZ5e2','2026-12'];
assert.equal(exports.debugPlanPresenceEnabled(...pilot),true);
for(const [i,v] of ['production','test-syorui.web.app','other','home','2026-11'].entries()){
  const wrong=pilot.slice();wrong[i]=v;
  assert.equal(exports.debugPlanPresenceEnabled(...wrong),false);
}
assert.equal(enabled(),false);assert.equal(enabled(true,scope,'?planPresence=local'),true);
assert.equal(enabled(),true,'returning from a child document keeps the local-only choice');
assert.equal(enabled(false),false,'public build must ignore both URL and stored choice');
assert.equal(enabled(false,scope,'?planPresence=local'),false);
for(const other of [['other','staff','office','2026-12'],['project','other','office','2026-12'],['project','staff','other','2026-12'],['project','staff','office','2027-01']])assert.equal(enabled(true,other),false);
assert.equal(enabled(true,scope,'?planPresence=off'),false);assert.equal(enabled(),false);
console.log('PASS: opt-in survives child return only in this tab/account/office/month; public builds never opt in; explicit off clears it');
