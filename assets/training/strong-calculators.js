import {e,p,field,selectField} from '../planner/ui.js';
import {plateLoad} from './model.js';
import {tr} from './locale.js';

export function strongPlateCalculator({language='en',weightUnit='kg',sheet,action}={}){
 const t=key=>tr(language,key),weights=weightUnit==='lb'?[45,35,25,10,5,2.5]:[25,20,15,10,5,2.5,1.25];let total=weightUnit==='lb'?225:100,bar=weightUnit==='lb'?45:20,available=[...weights];
 return sheet(t('plates'),body=>{
  body.closest('dialog').classList.add('strong-plate-calculator');const input=e('input',{type:'number',min:0,max:10000,step:weightUnit==='lb'?5:2.5,value:total,'aria-label':t('total')}),minus=action('−',()=>adjust(-1),{icon:true}),plus=action('+',()=>adjust(1),{icon:true}),result=e('div'),choices=e('div',{class:'strong-plate-choices'});
  minus.setAttribute('aria-label',t('down'));plus.setAttribute('aria-label',t('up'));body.append(e('div',{class:'strong-plate-controls'},minus,e('label',{},input,e('span',{},t('total')+' · '+weightUnit)),plus),selectField(t('bar'),bar,(weightUnit==='lb'?[45,35,25,15,0]:[20,15,10,7.5,5,0]).map(value=>[String(value),value+' '+weightUnit]),value=>{bar=Number(value);render();}),result,choices);
  function adjust(direction){total=Math.max(0,total+direction*(weightUnit==='lb'?5:2.5));input.value=String(total);render();}
  function render(){result.replaceChildren();choices.replaceChildren();try{const value=plateLoad(total,bar,available),discs=value.plates.flatMap(row=>Array.from({length:Math.min(8,row.count)},()=>row.weight));result.append(e('div',{class:'strong-plate-bar','aria-hidden':'true'},...discs.slice().reverse().map(weight=>e('span',{class:'strong-plate-disc',style:'height:'+Math.max(46,45+weight*(weightUnit==='lb'?1.5:3))+'px'},String(weight))),e('strong',{},bar+' '+weightUnit),...discs.map(weight=>e('span',{class:'strong-plate-disc',style:'height:'+Math.max(46,45+weight*(weightUnit==='lb'?1.5:3))+'px'},String(weight)))),e('div',{class:'strong-plate-per-side'},e('strong',{},t('perSide')),e('span',{},(total-bar-value.remainder)/2+' '+weightUnit)));for(const row of value.plates)result.append(e('div',{class:'strong-record-row'},e('span',{},row.weight+' '+weightUnit),e('strong',{},'× '+row.count)));if(value.remainder)result.append(p(t('remainder')+' · '+value.remainder+' '+weightUnit,'notice'));}catch(error){result.append(p(error.message,'notice'));}
   for(const weight of weights){const button=action(weight+' '+weightUnit,()=>{available=available.includes(weight)?available.filter(value=>value!==weight):[...available,weight];render();});button.setAttribute('aria-pressed',String(available.includes(weight)));choices.append(button);}
  }input.oninput=()=>{total=Number(input.value);render();};render();
 },language);
}
