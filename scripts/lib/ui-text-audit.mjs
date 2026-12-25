import {parse} from 'acorn';

export const name=n=>n?.type==='Identifier'?n.name:n?.type==='MemberExpression'&&!n.computed?n.property.name:null;
export const children=n=>Object.values(n).flat().filter(x=>x&&typeof x==='object'&&typeof x.type==='string');
export const walk=(n,fn,ancestors=[])=>{fn(n,ancestors);for(const c of children(n))walk(c,fn,[...ancestors,n]);};
const trans=new Set(['_mgText','_mgFormat','_mgAdminText','adminText','adminFormat','nutritionText','nutritionMessage','nt','nf','tr','t','translate','g','it','appText','checkinText','pwaText','installText','demoText','demoFormat','guideText','guideFormat','guideInstruction','languageHref','statusText']);
const textProperties=new Set(['label','title','description','message','hint','placeholder','aria-label','alt','emptyText','confirmLabel','help','text','body','caption','summary','subtitle']);
const callIndices={button:[0],p:[0],paragraph:[0],panel:[0],field:[0],selectField:[0],sheet:[0],promptText:[0,1],askText:[0,1],askQuantity:[0,1],confirm:[0,1],confirmAction:[0,1],dialog:[0,1,3],confirmPanel:[0,2],flash:[0],toast:[0,2],heading:[1,2],tip:[0,1],setCustomValidity:[0],alert:[0],unavailable:[1],settingsRow:[0],showError:[0]};
const key=n=>n?.computed?null:n?.key?.name??n?.key?.value;
export const isText=s=>typeof s==='string'&&/[A-Za-z]{2}/u.test(s.replace(/\{value\d+\}/gu,'').replace(/\b(?:kg|g|kcal|MB|P|C|F|v|min|lb)\b/gu,''))&&!/^https?:|^\/|^[\w.+-]+@[\w.-]+\.[a-z]+$/u.test(s)&&!/^#[\w-]+$|^app-guide-/u.test(s)&&!/^\s*(?:kg|g|kcal|MB|P|C|F|v|min|lb|Excel|WhatsApp|Ciqual|USDA|ANSES Ciqual)\s*$/u.test(s.replace(/\{value\d+\}/gu,''));
export function textParts(n,source){
 if(n.type==='Literal'&&typeof n.value==='string')return [n.value];
 if(n.type==='TemplateLiteral')return n.quasis.flatMap((q,i)=>[q.value.cooked??q.value.raw,...(n.expressions[i]?[n.expressions[i]]:[])]);
 if(n.type==='BinaryExpression'&&n.operator==='+'&&(containsString(n.left)||containsString(n.right)))return [...textParts(n.left,source),...textParts(n.right,source)];
 return [n];
}
function containsString(n){return n.type==='Literal'&&typeof n.value==='string'||n.type==='TemplateLiteral'||n.type==='BinaryExpression'&&n.operator==='+'&&(containsString(n.left)||containsString(n.right));}
export function phrase(n,source){
 const parts=textParts(n,source);let index=0;
 const text=parts.map(p=>typeof p==='string'?p:`{value${++index}}`).join('');
 return {text,values:parts.filter(p=>typeof p!=='string')};
}
export function extract(source,file){
 if(['assets/planner/guide-topics.js','assets/pwa/install.js','assets/planner/guide-preview-entry.js'].includes(file))return {entries:[],sources:[]};
 const ast=parse(source,{ecmaVersion:'latest',sourceType:'module',locations:true});
 const displayNames=new Map();
 for(const statement of ast.body)if(statement.type==='ImportDeclaration')for(const binding of statement.specifiers||[])if(binding.type==='ImportSpecifier'){
  const imported=binding.imported.name||binding.imported.value;
  if(Object.hasOwn(callIndices,imported)||['e','el'].includes(imported))displayNames.set(binding.local.name,imported);
 }
 const picked=new Map(),sources=[];
 function pick(n,reason,ancestors){
  if(!n||!(n.type==='Literal'||n.type==='TemplateLiteral'||n.type==='BinaryExpression'&&n.operator==='+'))return;
  const {text,values}=phrase(n,source);if(['Max Mustermann','MG-XXXX-XXXX-XXXX','{value1} | Milan Grubor Coaching','⌘ K','Ctrl K'].includes(text)||/^84\.2 kg /u.test(text))return;
  if(file==='assets/planner/notifications.js'&&reason==='property hint'&&/Hint$/u.test(text)||file==='assets/planner/guides.js'&&reason==='property help'&&text==='checkins')return;
  if(!isText(text)||/^\{value\d+\}$/u.test(text))return;
  picked.set(n.start,{file,line:n.loc.start.line,start:n.start,end:n.end,text,values,reason,node:n,topLevel:!ancestors.some(a=>['FunctionDeclaration','FunctionExpression','ArrowFunctionExpression'].includes(a.type)),context:source.slice(Math.max(0,n.start-90),Math.min(source.length,n.end+90))});
 }
 function pickBranch(n,reason,ancestors){
  if(!n)return;
  if(n.type==='ConditionalExpression'){pickBranch(n.consequent,reason,ancestors);pickBranch(n.alternate,reason,ancestors);}
  else if(n.type==='LogicalExpression'){pickBranch(n.right,reason,ancestors);}
  else pick(n,reason,ancestors);
 }
 walk(ast,(n,ancestors)=>{
  if(ancestors.some(a=>a.type==='CallExpression'&&(trans.has(name(a.callee))||name(a.callee)==='label'&&source.includes('notificationLabel as label'))))return;
  if(ancestors.some(a=>a.type==='Property'&&['en','de','fr','sr'].includes(key(a))))return;
  if(n.type==='CallExpression'){
   const local=name(n.callee),callee=displayNames.get(local)||local,args=n.arguments;
   const collect=value=>{if(value?.type==='Literal'&&isText(value.value))sources.push({file,line:value.loc.start.line,text:value.value,kind:'authored label passed through a display helper'});};
   if(['table','simpleTable'].includes(callee)&&args[0]?.type==='ArrayExpression')for(const value of args[0].elements)collect(value);
   if(callee==='createField'&&file==='assets/admin/reminders.js')collect(args[1]);
   if(callee==='fact'&&file==='assets/admin/applications.js')collect(args[0]);
   if(callee==='e'||callee==='el')for(const arg of args.slice(2))pickBranch(arg,'element child',ancestors);
   if(callee==='add'&&file==='assets/admin/workspace-data.js')for(const i of [2,4])pickBranch(args[i],'task display text',ancestors);
   if(Object.hasOwn(callIndices,callee))for(const i of callee==='field'&&file==='assets/admin/applicants.js'?[1]:callIndices[callee])pickBranch(args[i],callee+' argument '+i,ancestors);
   if(callee==='mutate')pickBranch(args[2],'mutation feedback',ancestors);
   if(callee==='setAttribute'&&['aria-label','title','alt','placeholder'].includes(args[0]?.value))pickBranch(args[1],'attribute',ancestors);
  }
  if(n.type==='NewExpression'&&name(n.callee)==='Error')pickBranch(n.arguments[0],'error',ancestors);
  if(n.type==='Property'&&textProperties.has(key(n))&&n.kind==='init'){
   if(!['assets/planner/model.js','assets/check-in/model.js','assets/check-in/schema.js'].includes(file))pickBranch(n.value,'property '+key(n),ancestors);
  }
  if(n.type==='AssignmentExpression'&&['textContent','innerText','placeholder','title'].includes(name(n.left)))pickBranch(n.right,'text assignment',ancestors);
  if(n.type==='AssignmentPattern'&&['title','label','description','message','hint','placeholder','text','confirmLabel'].includes(n.left.name))pickBranch(n.right,'default '+n.left.name,ancestors);
 });
 return {ast,entries:[...picked.values()],sources};
}
