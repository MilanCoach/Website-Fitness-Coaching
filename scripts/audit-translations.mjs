import {readFile,readdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
import {extract as extractUIStrings} from './lib/ui-text-audit.mjs';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const languages=['en','de','fr','sr'];
const clean=value=>String(value??'').replace(/\s+/gu,' ').trim();
const cache=new Map();
const read=async file=>{if(!cache.has(file))cache.set(file,await readFile(path.join(ROOT,file),'utf8'));return cache.get(file);};
// Only evaluate the balanced data literal, never a UI module or its initialization code.
function dataLiteral(source,name){
 const match=new RegExp('(?:const|let)\\s+'+name+'\\s*=\\s*').exec(source);
 if(!match)throw new Error('Data declaration not found: '+name);
 const start=match.index+match[0].length,value=literalAt(source,start,name);
 if(value&&typeof value==='object'&&!Array.isArray(value))for(const addition of source.matchAll(new RegExp('Object\\.assign\\(\\s*'+name+'\\s*,\\s*','gu')))Object.assign(value,literalAt(source,addition.index+addition[0].length,name));
 return value;
}
function literalAt(source,start,name){
 if(!['[','{'].includes(source[start]))throw new Error('Not a static data literal: '+name);
 let depth=0,quote=null,escaped=false;
 for(let i=start;i<source.length;i++){
  const char=source[i];
  if(quote){if(escaped)escaped=false;else if(char==='\\')escaped=true;else if(char===quote)quote=null;continue;}
  if(['"',"'",'`'].includes(char)){quote=char;continue;}
  if(char==='['||char==='{')depth++;
  if(char===']'||char==='}')if(--depth===0)return vm.runInNewContext('('+source.slice(start,i+1)+')',Object.create(null),{timeout:100});
 }
 throw new Error('Unclosed data literal: '+name);
}
const registry=[
 {file:'assets/public/copy.js',export:'publicCopy'},
 {file:'assets/public/faq-copy.js',export:'faqCopy'},
 {file:'assets/public/legal-copy.js',export:'legalCopy',shape:'sourceObject'},
 {file:'assets/onboarding/questionnaire-copy.js',export:'questionnaireRows'},
 {file:'assets/onboarding/flow-copy.js',export:'onboardingFlowRows'},
 {file:'assets/onboarding/i18n.js',export:'onboardingRows',functions:{onboardingText:0}},
 {file:'assets/planner/nutrition/locale.js',export:'nutritionTranslations',functions:{nutritionText:0}},
 {file:'assets/check-in/locale.js',export:'checkinRows',functions:{checkinText:0}},
 {file:'assets/pwa/locale.js',export:'pwaRows',functions:{pwaText:0}},
 {file:'assets/pwa/install-locale.js',export:'installRows',functions:{installText:0}},
 {file:'assets/admin/text.js',export:'adminTranslationRows',shape:'sourceObject',functions:{adminText:0,adminFormat:0}},
 {file:'assets/i18n/error-copy.js',export:'errorRows'},
 {file:'assets/i18n/status.js',export:'statusRows',shape:'keyObject',functions:{statusText:0}},
 {file:'assets/pwa/sw.js',literal:'pushWords',shape:'languageObject'},
 {file:'server/notification-scheduler.js',literal:'privatePushTitles',shape:'languageObject'},
 {file:'server/email-locale.js',export:'EMAIL_TRANSLATIONS',functions:{emailText:0}},
 {file:'assets/planner/app-locale.js',literal:'rows',shape:'keyObject',functions:{appText:1}},
 {file:'assets/planner/locale.js',literal:'words',shape:'languageObject',functions:{translate:1}},
 {file:'assets/training/locale.js',literal:'words',shape:'keyObject',functions:{tr:1}},
 {file:'assets/planner/guide-locale.js',literal:'rows'}
];
const dictionaryStats=[],knownEnglish=new Set(),dictionaryKeys=new Map(),warnings=[];
for(const definition of registry){
 try{
  const value=definition.literal?dataLiteral(await read(definition.file),definition.literal):(await import(pathToFileURL(path.join(ROOT,definition.file)).href))[definition.export];
  if(!value)throw new Error('Missing dictionary export '+definition.export);
  let entries;
  if(definition.shape==='sourceObject')entries=Object.entries(value).map(([source,row])=>({key:source,row:[source,...row]}));
  else if(definition.shape==='keyObject')entries=Object.entries(value).map(([key,row])=>({key,row}));
  else if(definition.shape==='languageObject')entries=Object.entries(value.en).map(([key,en])=>({key,row:languages.map(language=>value[language]?.[key])}));
  else entries=value.map(row=>({key:row[0],row}));
  const missing=Object.fromEntries(languages.map(language=>[language,[]])),sameAsEnglish=Object.fromEntries(languages.slice(1).map(language=>[language,0]));
  for(const entry of entries){
   if(clean(entry.row[0]))knownEnglish.add(clean(entry.row[0]));
   for(const [index,language]of languages.entries())if(typeof entry.row[index]!=='string'||!clean(entry.row[index]))missing[language].push(entry.key);
   for(const [index,language]of languages.entries())if(index&&entry.row[index]===entry.row[0])sameAsEnglish[language]++;
  }
  dictionaryKeys.set(definition.file,new Set(entries.map(entry=>entry.key)));
  dictionaryStats.push({file:definition.file,rows:entries.length,uniqueKeys:new Set(entries.map(entry=>entry.key)).size,completeRows:entries.filter(entry=>languages.every((_,index)=>typeof entry.row[index]==='string'&&clean(entry.row[index]))).length,missing,sameAsEnglish});
 }catch(error){warnings.push(definition.file+': '+error.message);}
}

function catalogueStats(name,items){
 const explicitNames=Object.fromEntries(languages.map(language=>[language,items.filter(item=>typeof item.names?.[language]==='string'&&clean(item.names[language])).length]));
 return {file:name,total:items.length,explicitNames,missingNames:Object.fromEntries(languages.map(language=>[language,items.length-explicitNames[language]])),englishFallbackAvailable:items.filter(item=>clean(item.names?.en||item.name)).length};
}
const catalogues=[];
for(const file of ['assets/planner/ciqual-2025.json','assets/planner/nutrition/usda-sr-2018.json']){
 try{const data=JSON.parse(await read(file));catalogues.push(catalogueStats(file,Array.isArray(data)?data:data.foods||[]));}catch(error){warnings.push(file+': '+error.message);}
}
try{const {CATALOGUE}=await import(pathToFileURL(path.join(ROOT,'assets/training/catalogue.js')).href);catalogues.push(catalogueStats('assets/training/catalogue.js',CATALOGUE));}catch(error){warnings.push(error.message);}

const ignored=new Set(['.git','node_modules','dist','vendor','media','fonts','templates','design']);
async function filesIn(directory=''){
 const result=[];
 for(const entry of await readdir(path.join(ROOT,directory),{withFileTypes:true})){
  const file=path.posix.join(directory,entry.name);
  if(entry.name.startsWith('.')||ignored.has(entry.name))continue;
  if(entry.isDirectory()){if(!directory&&!['assets','server'].includes(entry.name))continue;result.push(...await filesIn(file));}
  else if(/\.(?:js|html)$/.test(file))result.push(file);
 }
 return result;
}
const candidates=[],keyReferences=[],missingKeys=[],unlocalizedUI=[],interpolationErrors=[];
const tokens=value=>[...String(value).matchAll(/\{(\w+)\}/gu)].map(match=>match[1]).sort().join(',');
for(const definition of registry){
 const data=definition.literal?dataLiteral(await read(definition.file),definition.literal):(await import(pathToFileURL(path.join(ROOT,definition.file)).href))[definition.export];
 const rows=definition.shape==='sourceObject'?Object.entries(data).map(([source,row])=>[source,...row]):definition.shape==='keyObject'?Object.values(data):definition.shape==='languageObject'?Object.keys(data.en).map(key=>languages.map(language=>data[language]?.[key])):data;
 for(const row of rows||[])for(let i=1;i<4;i++)if(tokens(row[i])!==tokens(row[0]))interpolationErrors.push({file:definition.file,key:row[0],language:languages[i]});
}
const literalValue=raw=>{try{return vm.runInNewContext(raw,Object.create(null),{timeout:50});}catch{return null;}};
const stringLiteral=String.raw`(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')`;
function callArguments(source,start){
 let depth=0,quote=null,escaped=false,part=start,argumentsFound=[];
 for(let i=start;i<source.length;i++){
  const char=source[i];
  if(quote){if(escaped)escaped=false;else if(char==='\\')escaped=true;else if(char===quote)quote=null;continue;}
  if(['"',"'",'`'].includes(char)){quote=char;continue;}
  if('([{'.includes(char))depth++;
  if(')]}'.includes(char)){if(char===')'&&depth===0){argumentsFound.push(source.slice(part,i).trim());return argumentsFound;}depth--;}
  if(char===','&&depth===0){argumentsFound.push(source.slice(part,i).trim());part=i+1;}
 }
 return [];
}
for(const file of await filesIn()){
 if(registry.some(definition=>definition.file===file)||/-(?:copy|locale)\.js$|\/locale\.js$/.test(file))continue;
 const source=await read(file),lineAt=index=>source.slice(0,index).split('\n').length;
 if(/^assets\/(?:admin|planner|training|check-in|pwa)\//u.test(file)&&file.endsWith('.js')&&!/-(?:copy|locale)\.js$/u.test(file)){
  try{
   const display=extractUIStrings(source,file);
   for(const entry of display.entries)unlocalizedUI.push({file,line:entry.line,text:entry.text,kind:entry.reason});
   const dictionary=file.startsWith('assets/admin/')?'assets/admin/text.js':'assets/planner/nutrition/locale.js';
   for(const entry of display.sources||[])if(!dictionaryKeys.get(dictionary)?.has(entry.text))unlocalizedUI.push(entry);
  }catch(error){warnings.push(file+': '+error.message);}
 }
 if(file.endsWith('.html')){
  const dom=new JSDOM(source),doc=dom.window.document;
  const walker=doc.createTreeWalker(doc.documentElement,dom.window.NodeFilter.SHOW_TEXT);let node;
  while((node=walker.nextNode())){
   if(node.parentElement?.closest('script,style,noscript,code,pre,textarea,[data-preserve-language],[translate="no"]'))continue;
   const text=clean(node.nodeValue);if(!/[A-Za-z]{3}/.test(text)||text.length<4||knownEnglish.has(text))continue;
   candidates.push({file,line:lineAt(Math.max(0,source.indexOf(text))),kind:'html text without dictionary match',text:text.slice(0,240),dictionaryKnown:false});
  }
  dom.window.close();continue;
 }
 // Static key checks follow explicit imports and common `t=key=>translator(language(),key)` aliases.
 const bindings=new Map();
 for(const match of source.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]/gu)){
  const target=path.posix.normalize(path.posix.join(path.posix.dirname(file),match[2])),definition=registry.find(item=>item.file===target);
  if(!definition?.functions)continue;
  for(const item of match[1].split(',')){
   const [original,local=original]=item.trim().split(/\s+as\s+/u);
   if(Object.hasOwn(definition.functions,original))bindings.set(local,{target,index:definition.functions[original]});
  }
 }
 for(const [name,binding]of [...bindings])for(const match of source.matchAll(new RegExp('\\b(\\w+)\\s*=\\s*key\\s*=>\\s*'+name+'\\s*\\(','gu')))bindings.set(match[1],{...binding,index:0});
 for(const [name,binding]of bindings){
  for(const match of source.matchAll(new RegExp('\\b'+name+'\\s*\\(','gu'))){
   const argument=callArguments(source,match.index+match[0].length)[binding.index];
   if(!argument||!new RegExp('^'+stringLiteral+'$','u').test(argument))continue;
   const key=literalValue(argument);if(typeof key!=='string')continue;
   const reference={file,line:lineAt(match.index),key,dictionary:binding.target};keyReferences.push(reference);
   if(!dictionaryKeys.get(binding.target)?.has(key))missingKeys.push(reference);
  }
 }
 const expressions=[
  new RegExp('\\b(?:button|p|paragraph|panel|field|selectField|sheet|promptText|confirmAction)\\(\\s*('+stringLiteral+')','gu'),
  new RegExp("(?:['\"](?:aria-label|placeholder|title)['\"]|placeholder|title)\\s*:\\s*("+stringLiteral+')','gu')
 ];
 for(const expression of expressions)for(const match of source.matchAll(expression)){
  const text=clean(literalValue(match[1]));if(text.length<4||!/[A-Za-z]{3}/.test(text)||/^(?:https?:|\/assets\/|[a-z][a-z0-9_-]+\.[a-z]{2,})/i.test(text))continue;
  candidates.push({file,line:lineAt(match.index),kind:'raw UI literal; review translation wiring',text:text.slice(0,240),dictionaryKnown:knownEnglish.has(text)});
 }
}
const uniqueCandidates=[...new Map(candidates.map(row=>[row.file+':'+row.line+':'+row.text,row])).values()];
const report={languages,notes:[
 'Counts describe registered dictionary data, not a claim that every UI surface is fully translated.',
 'Static key checks cover literal calls through known imported translators and simple key aliases; dynamic keys are not inferred.',
 'Raw UI candidates are heuristic review items. DictionaryKnown means a matching source exists somewhere; it does not prove that the correct translator is wired at this call.',
 'HTML candidates exclude exact known dictionary sources. Legacy root copies may be included alongside active asset files.',
 'Identical English and translated values are reported, not treated as missing (for example Cardio and brand names).',
 'Catalogue counts use explicit nonempty names[language] fields; English fallback never counts as a German or Serbian translation.',
 'Registered dictionary tables can overlap. Do not sum their row counts as unique repository strings.'
],summary:{dictionaries:dictionaryStats.length,incompleteDictionaryRows:dictionaryStats.reduce((n,row)=>n+row.rows-row.completeRows,0),staticKeyReferences:keyReferences.length,missingStaticKeys:missingKeys.length,unlocalizedUISources:unlocalizedUI.length,interpolationErrors:interpolationErrors.length,rawUICandidates:uniqueCandidates.length,candidatesWithoutDictionaryMatch:uniqueCandidates.filter(row=>!row.dictionaryKnown).length},dictionaries:dictionaryStats,catalogues,missingStaticKeys:missingKeys,unlocalizedUI,interpolationErrors,candidates:uniqueCandidates,warnings};
const args=process.argv.slice(2),limit=Number(args.find(arg=>arg.startsWith('--limit='))?.split('=')[1]||30),output=args.find(arg=>arg.startsWith('--output='))?.slice(9);
if(output)await writeFile(path.resolve(ROOT,output),JSON.stringify(report,null,2)+'\n');
if(args.includes('--json'))console.log(JSON.stringify(report,null,2));
else{
 console.log('Translation audit — EN / DE / FR / SR (Latin)');
 console.table(dictionaryStats.map(row=>({dictionary:row.file,rows:row.rows,complete:row.completeRows,uniqueKeys:row.uniqueKeys})));
 console.table(catalogues.map(row=>({catalogue:row.file,total:row.total,...row.explicitNames})));
 console.log('Static translation keys: '+keyReferences.length+' checked; '+missingKeys.length+' missing.');
 console.log('App and coach workspace: '+unlocalizedUI.length+' raw display expressions; '+interpolationErrors.length+' interpolation mismatches.');
 if(unlocalizedUI.length)console.table(unlocalizedUI.slice(0,Math.max(0,limit)));
 if(interpolationErrors.length)console.table(interpolationErrors);
 console.log('Raw UI review candidates: '+uniqueCandidates.length+' ('+report.summary.candidatesWithoutDictionaryMatch+' without an exact dictionary match).');
 console.table((args.includes('--all')?uniqueCandidates:uniqueCandidates.slice(0,Math.max(0,limit))).map(row=>({file:row.file+':'+row.line,text:row.text,dictionaryKnown:row.dictionaryKnown})));
 if(missingKeys.length)console.table(missingKeys);
 for(const warning of warnings)console.warn('Warning: '+warning);
 console.log('Use --json for the complete machine-readable report, --all for every candidate, or --output=path.json to save it. Candidate counts are a review queue, not a translation completion percentage.');
}
if(args.includes('--check')&&(report.summary.incompleteDictionaryRows||missingKeys.length||unlocalizedUI.length||interpolationErrors.length||warnings.length))process.exitCode=1;
