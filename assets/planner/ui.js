import {getLanguage} from '../i18n/core.js';
import {formDraft} from '../session-drafts.js';
import {nutritionText as nt,nutritionMessage as nf} from './nutrition/locale.js';
import {el as e,button,paragraph as p,downloadBlob} from '../coaching/ui.js';
import {NUTRIENTS,nutrition,nutrientText,foodName,availableUnits,grams,selectedIngredient,quantity,clone,uid,MASS_UNITS,referencePercent,normaliseIngredient} from './model.js';
import {loadCatalogue,searchFoods} from './catalogue.js';
export {e,button,p,downloadBlob};
export const safe=fn=>{let previousError;return async(...args)=>{previousError?.remove();previousError=null;try{return await fn(...args);}catch(error){previousError=showError(error);}};};
export function showError(error){
 if(error?.syncReadFailure)return null;
 const target=document.querySelector('dialog[open]')||document.querySelector('.portal-login')||document.querySelector('.portal-content');
 if(target){target.querySelector('[data-portal-error]')?.remove();const box=e('div',{class:'notice error',role:'alert','data-portal-error':true},p(nt(error.message||String(error))));target.append(box);setTimeout(()=>box.remove(),30000);return box;}
 const box=e('div',{class:'planner-toast',role:'alert'},nt(error.message||String(error)));document.body.append(box);setTimeout(()=>box.remove(),30000);return box;
}
export function field(label,value,onChange,{type='text',multiline=false,placeholder='',min,max,step,maxlength,required=false,path}={}){
 const input=e(multiline?'textarea':'input',{type:multiline?null:type,value:multiline?null:value??'',placeholder,min,max,step,maxlength,required,'aria-label':label,'data-plan-path':path}),error=e('small',{class:'planner-field-error',hidden:true});
 if(multiline)input.value=value||'';
 input.addEventListener('input',()=>{
  input.setCustomValidity('');
  const invalid=type==='number'&&(input.validity.badInput||input.value!==''&&(!Number.isFinite(Number(input.value))||min!==undefined&&Number(input.value)<Number(min)||max!==undefined&&Number(input.value)>Number(max)));
  if(invalid){const message=max!==undefined?min!==undefined?nf('Enter a number from {min} to {max}.',{min,max}):nf('Enter a number no greater than {max}.',{max}):min!==undefined?nf('Enter a number of at least {min}.',{min}):nt('Enter a valid number.');input.setCustomValidity(message);input.setAttribute('aria-invalid','true');error.textContent=message;error.hidden=false;return;}
  input.removeAttribute('aria-invalid');error.hidden=true;onChange(input.value);
 });
 return e('label',{class:'planner-field'},e('span',{},label),input,error);
}
export function validateFields(root){
 const input=[...root.querySelectorAll('input,select,textarea')].find(input=>!input.disabled&&!input.checkValidity());
 if(input){for(let node=input.parentElement;node&&node!==root;node=node.parentElement)if(node.tagName==='DETAILS')node.open=true;input.focus();input.reportValidity();throw new Error(input.validationMessage||nt('Check the highlighted field.'));}
}
export function selectField(label,value,options,onChange){const input=e('select',{'aria-label':label},options.map(([v,name])=>e('option',{value:v},name)));input.value=value;input.addEventListener('change',()=>onChange(input.value));return e('label',{class:'planner-field'},e('span',{},label),input);}
export function panel(title,build,{wide=false,draftKey=null}={}){return new Promise(resolve=>{
 const dialog=e('dialog',{class:'planner admin-dialog planner-dialog'+(wide?' planner-wide':'')}),body=e('div'),draft=formDraft(body,draftKey||document.defaultView.location.pathname+':'+document.defaultView.location.hash+':'+title);
 const close=value=>{if(value===null){if(!draft.canClose())return;draft.remember();}else draft.clear();resolve(value);dialog.close();dialog.remove();};
 dialog.append(e('div',{class:'planner-dialog-head'},e('h2',{},title),button(nt('Close'),()=>close(null),'quiet')),body);
 dialog.addEventListener('cancel',event=>{event.preventDefault();close(null);});dialog.addEventListener('close',()=>{if(dialog.isConnected){draft.remember();dialog.remove();resolve(null);}},{once:true});
 document.body.append(dialog);Promise.resolve(build(body,close)).then(()=>draft.restore()).catch(error=>{body.replaceChildren(p(error.message,'notice error'));});dialog.showModal();
});}

export async function askText(title,label,value='',{multiline=false}={}){return panel(title,(body,close)=>{const f=field(label,value,v=>value=v,{multiline});body.append(f,button(nt('Save'),()=>close(value),''));f.querySelector('input,textarea').focus();});}
export function askQuantity(title,label,value=1,{hint=''}={}){return panel(title,(body,close)=>{const input=e('input',{type:'text',inputmode:'decimal',value,'aria-label':label,required:true}),error=p('','planner-field-error'),form=e('form',{},e('label',{class:'planner-field'},e('span',{},label),input),hint?p(hint,'muted'):null,error,e('button',{type:'submit',class:'button primary'},nt('Use servings')));form.addEventListener('submit',event=>{event.preventDefault();try{const amount=quantity(input.value);if(amount<=0||amount>10000)throw new Error(nt('Enter a number greater than zero and at most 10,000.'));close(amount);}catch(value){error.textContent=value.message;input.focus();}});body.append(form);input.focus();});}
export function confirm(title,text){return panel(title,(body,close)=>body.append(p(text),e('div',{class:'planner-actions'},button(nt('Cancel'),()=>close(false)),button(nt('Continue'),()=>close(true),''))));}
const numberText=value=>typeof value==='number'?Number(value.toFixed(1)):'—';
export const macroText=totals=>['kcal','protein','carbs','fat'].map(key=>numberText(totals[key]?.partial?null:totals[key]?.value)+(key==='kcal'?' kcal':' '+({protein:'P',carbs:'C',fat:'F'}[key]))).join(' · ');
export function nutrientValue(total,unit=''){
 const known=typeof total?.value==='number',text=known?(total.partial?'≥ ':'')+Number(total.value.toFixed(1)):'—',node=e('span',{class:'nutrient-value'},text+(unit?' '+unit:''));
 if(!known||total?.partial){const info=button('i',()=>panel(nt('Nutritional data'),body=>body.append(p(nt('Nutritional data is unavailable or incomplete for one or more ingredients. Known amounts are shown where available; missing values are never counted as zero.')))),'nutrient-info quiet');info.setAttribute('aria-label',nt('Information about incomplete nutritional data'));info.addEventListener('click',event=>event.stopPropagation());node.append(info);}
 return node;
}
export function ringSummary(meals,targets,{title=nt('Nutrition'),onAnalysis}={}){
 const root=e('section',{class:'planner-rings','aria-label':title}),totals=nutrition(meals);
 for(const key of ['kcal','protein','carbs','fat']){
  const total=totals[key],target=targets?.[key],value=total.value,ratio=target>0&&value!==null&&!total.partial?Math.min(1,value/target):0,svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 100 100');svg.setAttribute('aria-hidden','true');
  for(const active of [false,true]){const circle=document.createElementNS(svg.namespaceURI,'circle');for(const [attr,v]of Object.entries({cx:50,cy:50,r:44,fill:'none','stroke-width':5,'stroke-dasharray':active?(ratio*276.46)+' 276.46':null,'class':active?'ring-value':'ring-track'}))if(v!==null)circle.setAttribute(attr,v);svg.append(circle);}
  root.append(e('div',{class:'planner-ring'},svg,e('span',{class:'ring-inner'},e('strong',{},nutrientValue(total)),e('small',{},target!=null?'/ '+target+' '+NUTRIENTS[key].unit:NUTRIENTS[key].unit)),e('span',{class:'ring-label'},nt(NUTRIENTS[key].label))));
 }
 return root;
}
export function nutrientStrip(meals,keys,onClick){return e('div',{class:'planner-nutrient-details'},button(nt('Micronutrients'),()=>onClick('nutrients'),'micronutrients-button quiet'));}
export async function foodPicker({api,language=getLanguage()}={}){return panel(nt('Add food'),async(body,close)=>{const search=e('input',{type:'search',placeholder:nt('Search foods'),'aria-label':nt('Search foods')}),results=e('ul',{class:'food-results'});body.append(e('div',{class:'planner-search'},search));const [source,custom]=await Promise.all([loadCatalogue(),api?api('foods'):Promise.resolve({foods:[]})]);const foods=[...(custom.foods||custom.entries?.filter(row=>!row.archived_at).map(row=>row.food)||[]),...source.foods],select=(label,key)=>e('select',{'aria-label':nt(label)},e('option',{value:''},nt(label)),...[...new Set(foods.map(food=>food[key]).filter(Boolean))].sort().map(value=>e('option',{value},value))),sources=select('All sources','source'),categories=select('All categories','category');body.append(e('div',{class:'planner-actions'},sources,categories),results);let timer;const render=()=>{results.replaceChildren();const matches=searchFoods(foods.filter(food=>(!sources.value||food.source===sources.value)&&(!categories.value||food.category===categories.value)),search.value,language);for(const food of matches){const totals=nutrition([{ingredients:[{food,quantity:100,unit:'g'}]}]);results.append(e('li',{},e('button',{type:'button',class:'food-result',onclick:()=>close(clone(food))},e('strong',{},foodName(food,language)),e('small',{},macroText(totals)+' / 100 g'))));}if(!matches.length)results.append(e('li',{},p(search.value?nt('No foods found.'):nt('Search by food name.'),'muted')));};sources.onchange=categories.onchange=render;search.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(render,120);});render();search.focus();});}
export async function addIngredient({api,language=getLanguage(),unit='g'}={}){const food=await foodPicker({api,language});if(!food)return null;return {id:uid(),food,quantity:Number((100/(MASS_UNITS[unit]||1)).toFixed(4)),unit,swaps:[]};}
export function analysis(plan,meals=plan.meals,{tab='macros'}={}){return panel(nt('Nutrition analysis'),(body)=>{const tabs=e('div',{class:'planner-tabs',role:'tablist'}),view=e('div',{class:'planner-analysis',role:'tabpanel',tabindex:'0'});let selected=tab==='nutrients'?1:0,expanded=false;const totals=nutrition(meals),render=()=>{view.replaceChildren();for(const [i,tab]of [...tabs.children].entries())tab.setAttribute('aria-selected',String(i===selected));if(!selected){for(const key of ['kcal','protein','carbs','fat','fibre'])view.append(e('div',{class:'analysis-line'},e('strong',{},nt(NUTRIENTS[key].label)),p(nutrientText(totals[key])+' '+NUTRIENTS[key].unit+(plan.targets[key]!=null?' / '+plan.targets[key]:''))));for(const meal of meals){view.append(e('h3',{},meal.name),p(macroText(nutrition([meal]))));for(const ingredient of meal.ingredients){const actual=selectedIngredient(ingredient);view.append(e('div',{class:'analysis-ingredient'},foodName(actual.food,getLanguage())+' · '+Number(grams(actual).toFixed(2))+' g',e('small',{},macroText(nutrition([{ingredients:[actual]}])))));}}}else{for(const key of expanded?Object.keys(NUTRIENTS).filter(k=>!['kcal','protein','carbs','fat'].includes(k)):['fibre',...plan.displayNutrients]){const ref=plan.references[key],percent=referencePercent(totals[key],ref);view.append(e('div',{class:'analysis-line'},e('span',{},nt(NUTRIENTS[key].label)),e('div',{},nutrientText(totals[key])+' '+NUTRIENTS[key].unit,percent!==null?e('small',{},' · '+Number(percent.toFixed(0))+'% · '+ref.source):null)));}view.append(button(expanded?nt('Show selected nutrients'):nt('Show all nutrients'),()=>{expanded=!expanded;render();},'quiet'));}};for(const [i,label]of [nt('Calories & macros'),nt('Nutrients')].entries())tabs.append(button(label,()=>{selected=i;render();},'quiet'));for(const tab of tabs.children)tab.setAttribute('role','tab');let touch;view.addEventListener('touchstart',event=>{touch=event.touches[0];},{passive:true});view.addEventListener('touchend',event=>{const end=event.changedTouches[0];if(touch&&Math.abs(end.clientX-touch.clientX)>65&&Math.abs(end.clientY-touch.clientY)<60){selected=end.clientX<touch.clientX?1:0;render();}touch=null;},{passive:true});body.append(tabs,view);render();},{wide:true});}
