import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript'),exports={};
new Function('exports',ts.transpileModule(fs.readFileSync('src/lib/manualFutureSaveFailure.ts','utf8'),{compilerOptions:{module:1,target:9}}).outputText)(exports);
const format=exports.manualFutureSaveFailure;
assert.match(format({code:'firestore/permission-denied'}),/権限/);
assert.match(format({code:'resource-exhausted'}),/利用上限/);
assert.match(format({code:'unavailable'}),/通信/);
assert.match(format(Error('別の画面が書類を開いたか、編集権の期限が切れたため保存を中止しました。')),/編集権/);
assert.match(format(Error('保存結果を確認できませんでした。')),/保存結果/);
for(const error of [null,Error('path offices/private-child-secret'),{code:'invalid-argument',message:'internal-id'},{code:'permission-denied'}]){
  const message=format(error);assert.match(message,/入力は残っています/);assert.doesNotMatch(message,/offices|private-child|internal-id/);
}
console.log('PASS: failed saves show useful reasons while retaining input, without displaying internal paths or IDs');
