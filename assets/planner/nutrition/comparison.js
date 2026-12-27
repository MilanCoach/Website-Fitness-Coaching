import {nutritionText as nt} from './locale.js';
import {nutrition,selectedIngredient,foodName} from '../model.js';
import {mealPlanDifferences} from '../changes.js';
import {e,p,action,line,valueText,pencil,number} from './components.js';
import {nutrientColour,MACROS} from './nutrients.js';

export function textDifference(before,after){
 const a=String(before).match(/\s+|[^\s]+/g)||[],b=String(after).match(/\s+|[^\s]+/g)||[];
 const unchangedA=new Set(),unchangedB=new Set();
 if(a.length*b.length<=360000){
  const rows=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1));
  for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)rows[i][j]=a[i]===b[j]?rows[i+1][j+1]+1:Math.max(rows[i+1][j],rows[i][j+1]);
  for(let i=0,j=0;i<a.length&&j<b.length;)if(a[i]===b[j]){unchangedA.add(i++);unchangedB.add(j++);}else if(rows[i+1][j]>=rows[i][j+1])i++;else j++;
 }else{
  let head=0;while(head<Math.min(a.length,b.length)&&a[head]===b[head]){unchangedA.add(head);unchangedB.add(head++);}let tail=0;while(tail<Math.min(a.length,b.length)-head&&a[a.length-1-tail]===b[b.length-1-tail]){unchangedA.add(a.length-1-tail);unchangedB.add(b.length-1-tail++);}
 }
 return {before:a.map((text,i)=>({text,changed:!unchangedA.has(i)})),after:b.map((text,i)=>({text,changed:!unchangedB.has(i)}))};
}
const delta=(before,after)=>!before||!after||before.partial||after.partial||before.value===null||after.value===null?null:Math.round((after.value-before.value)*10)/10;
const signed=value=>(value>0?'+':value<0?'−':'')+Math.abs(value).toLocaleString('en',{maximumFractionDigits:1});
function macros(totals,before=null){
 const box=e('div',{class:'nut-compare-macros'});for(const key of ['protein','carbs','fat']){const change=before?delta(before[key],totals[key]):null;if(before&&(change===null||change===0))continue;const text=(before?signed(change):valueText(totals[key]))+({protein:'P',carbs:'C',fat:'F'}[key]),span=e('span',{},text);span.style.color=nutrientColour(key);box.append(span);}return box;
}
function textStates(before,after){const diff=textDifference(before==='—'?'':before,after==='—'?'':after),box=e('div',{class:'nut-comparison-states nut-comparison-text'});for(const key of ['before','after']){const text=p('','nut-prose');for(const part of diff[key])text.append(e(part.changed&&key==='before'?'del':'span',{class:part.changed?'nut-text-'+(key==='before'?'removed':'added'):''},part.text));box.append(e('section',{},p(key==='before'?nt('Before'):nt('After'),'nut-muted'),text));}return box;}
function ingredientStates(first,next){
 const box=e('div',{class:'nut-comparison-states'}),replacement=first&&next&&(first.food.id!==next.food.id||foodName(first.food)!==foodName(next.food));
 for(const [label,item]of [[nt('Before'),first],[nt('After'),next]])if(item){const totals=nutrition([{ingredients:[item]}]),section=e('section',{},p(label,'nut-muted'));if(replacement||!first||!next)section.append(p(foodName(item.food)),p(number(item.quantity,2)+' '+item.unit+' · '+valueText(totals.kcal,{unit:'kcal'}),'nut-muted'));else section.append(p(valueText(totals.kcal,{unit:'kcal'})));section.append(macros(totals));box.append(section);}return box;
}
export function nutritionComparison(original,requested,{selected=null,onSelection=null,projected=()=>requested}={}){
 const root=e('div',{class:'nut-comparison'}),differences=mealPlanDifferences(original,requested).filter(row=>!row.key.endsWith(':name')),headers=[],totals=e('div',{class:'nut-request-totals'});
 const summary=e('section',{class:'nut-request-summary'},p(nt('Daily plan totals'),'nut-muted'),totals);root.append(summary);
 function update(){
  const plan=projected(),before=nutrition(original.meals),after=nutrition(plan.meals);totals.replaceChildren(...MACROS.map(key=>{const change=delta(before[key],after[key]),cell=e('div',{},e('small',{},key==='kcal'?nt('Calories'):key==='carbs'?nt('Carbs'):key[0].toUpperCase()+key.slice(1)),e('span',{class:'nut-compare-original'},valueText(before[key])+(key==='kcal'?'':'g')),e('strong',{},valueText(after[key])+(key==='kcal'?'':'g')));cell.style.setProperty('--nut-colour',key==='kcal'?'var(--nut-text)':nutrientColour(key));if(change)cell.append(e('span',{class:'nut-compare-delta'},signed(change)+(key==='kcal'?'':'g')));return cell;}));
  for(const entry of headers){const first=original.meals.find(row=>row.id===entry.id),next=plan.meals.find(row=>row.id===entry.id),a=nutrition(first?[first]:[]),b=nutrition(next?[next]:[]),change=delta(a.kcal,b.kcal);entry.current.replaceChildren(e('span',{},valueText(b.kcal,{unit:'kcal'})),macros(b));entry.difference.replaceChildren(change?e('span',{},signed(change)+' kcal'):null,macros(b,a));}
 }
 function changeRow(change){
  const [kind,mealId,id]=change.key.split(':'),first=kind==='ingredient'?original.meals.find(row=>row.id===mealId)?.ingredients.find(row=>row.id===id):null,next=kind==='ingredient'?requested.meals.find(row=>row.id===mealId)?.ingredients.find(row=>row.id===id):null,a=first?selectedIngredient(first):null,b=next?selectedIngredient(next):null;
  const replacement=a&&b&&(a.food.id!==b.food.id||foodName(a.food)!==foodName(b.food)),row=e('div',{class:'nut-comparison-change'}),content=e('div',{class:'nut-comparison-collapse'});content.hidden=true;
  let name=change.item,description=nt('Modified');
  if(kind==='ingredient'){name=replacement?foodName(a.food)+' → '+foodName(b.food):foodName((b||a).food);description=!a?nt('Added ingredient'):!b?nt('Removed ingredient'):replacement?nt('Replaced ingredient'):a.unit===b.unit?number(a.quantity,2)+' → '+number(b.quantity,2)+' '+b.unit:number(a.quantity,2)+' '+a.unit+' → '+number(b.quantity,2)+' '+b.unit;content.append(ingredientStates(a,b));}
  else{if(id==='instructions')name=nt('Preparation');else if(change.key==='plan:instructions')name=nt('Plan notes');if(/instructions|notes|note:/.test(change.key))content.append(textStates(change.before,change.after));else content.append(e('div',{class:'nut-comparison-states'},e('section',{},p(nt('Before'),'nut-muted'),p(change.before,'nut-prose')),e('section',{},p(nt('After'),'nut-muted'),p(change.after,'nut-prose'))));}
  const toggle=action(e('span',{class:'nut-comparison-change-copy'},e('span',{},name),e('small',{class:'nut-muted'},description)),()=>{const open=content.hidden;content.hidden=!open;toggle.setAttribute('aria-expanded',String(open));if(open&&!matchMedia('(prefers-reduced-motion: reduce)').matches)content.animate?.([{opacity:0,maxHeight:'0px'},{opacity:1,maxHeight:content.scrollHeight+'px'}],{duration:180,easing:'ease-out'});},'nut-comparison-toggle',{'aria-expanded':'false'});toggle.prepend(replacement?e('span',{class:'nut-comparison-symbol','aria-hidden':'true'},'⇄'):pencil());
  const top=line(toggle,null);if(selected){const check=e('input',{type:'checkbox',checked:selected.has(change.key),'aria-label':change.meal+' · '+change.item});check.onchange=()=>{check.checked?selected.add(change.key):selected.delete(change.key);update();onSelection?.();};top.prepend(check);}row.append(top,content);return row;
 }
 for(const meal of [...(requested.meals||[]),...(original.meals||[]).filter(row=>!requested.meals.some(next=>next.id===row.id))]){
  const changes=differences.filter(row=>row.key.startsWith('meal:'+meal.id+':')||row.key.startsWith('ingredient:'+meal.id+':'));if(!changes.length)continue;
  const current=e('div',{class:'nut-compare-current'}),difference=e('div',{class:'nut-compare-difference'}),card=e('div',{class:'nut-compare-meal'},current,e('strong',{title:meal.name},meal.name),difference);headers.push({id:meal.id,current,difference});root.append(card,...changes.map(changeRow));
 }
 for(const change of differences.filter(row=>row.key.startsWith('plan:')))root.append(changeRow(change));update();return root;
}
