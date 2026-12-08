// One-way, hash-pinned source import. Never writes to the diary workspace.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {fileURLToPath} from 'node:url';
const expected=process.argv[process.argv.indexOf('--sha256')+1];
if(!process.argv.includes('--sha256')||!/^[a-f0-9]{64}$/i.test(expected||''))throw Error('取り込み前に確認した --sha256 を指定してください。');
const directory=path.dirname(fileURLToPath(import.meta.url));
const source='C:/Users/info/.gemini/antigravity/scratch/branch-repo/shared-records/clinicalRuntime.mjs';
const content=fs.readFileSync(source),sha256=crypto.createHash('sha256').update(content).digest('hex');
if(sha256!==expected.toLowerCase())throw Error('共通元が更新されています。差分と契約を確認してから取り込んでください。');
fs.writeFileSync(path.join(directory,'clinicalRuntime.mjs'),content);
fs.copyFileSync(path.join(path.dirname(source),'COMMON-SAVE-CONTRACT-2026-12-03.txt'),path.join(directory,'COMMON-SAVE-CONTRACT-2026-12-03.txt'));
for(const name of ['CLEAN-DOCUMENT-API-2026-12-03.txt'])if(fs.existsSync(path.join(path.dirname(source),name)))fs.copyFileSync(path.join(path.dirname(source),name),path.join(directory,name));
fs.writeFileSync(path.join(directory,'CLINICAL_RUNTIME_VENDOR.json'),JSON.stringify({owner:'日誌側',source,sha256,importedOn:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),contract:'COMMON-SAVE-CONTRACT-2026-12-03.txt',policy:'Vendor snapshot. No direct changes or reverse copy.'},null,2)+'\n');
console.log('Imported '+sha256+' into document workspace only.');
