import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const execute=promisify(execFile);

test('translation audit distinguishes explicit catalogue names, static keys and heuristic UI review items',async()=>{
 const {stdout}=await execute(process.execPath,['scripts/audit-translations.mjs','--json'],{cwd:new URL('../',import.meta.url),maxBuffer:5*1024*1024});
 const report=JSON.parse(stdout);
 assert.deepEqual(report.languages,['en','de','fr','sr']);assert.deepEqual(report.warnings,[]);
 assert.ok(report.dictionaries.length>=14);assert.ok(report.summary.staticKeyReferences>500);
 assert.equal(report.summary.missingStaticKeys,0);
 const ciqual=report.catalogues.find(row=>row.file.endsWith('ciqual-2025.json')),usda=report.catalogues.find(row=>row.file.endsWith('usda-sr-2018.json')),exercises=report.catalogues.find(row=>row.file.endsWith('training/catalogue.js'));
 assert.ok(ciqual.total>3000);assert.equal(ciqual.explicitNames.en,ciqual.total);assert.equal(ciqual.explicitNames.fr,ciqual.total);
 assert.ok(ciqual.explicitNames.de<ciqual.total);assert.ok(ciqual.explicitNames.sr<ciqual.total);
 assert.equal(usda.explicitNames.en,usda.total);assert.equal(usda.explicitNames.de,0);assert.equal(usda.explicitNames.fr,0);assert.equal(usda.explicitNames.sr,0);
 for(const language of report.languages)assert.equal(exercises.explicitNames[language],exercises.total);
 assert.ok(report.candidates.length>0);assert.ok(report.candidates.every(row=>typeof row.file==='string'&&Number.isInteger(row.line)&&typeof row.dictionaryKnown==='boolean'));
 assert.ok(report.notes.some(note=>note.includes('not a claim')));
});
