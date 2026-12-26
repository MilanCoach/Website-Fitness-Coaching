import {normalisePlan} from './model.js';
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
export const planContent=plan=>JSON.stringify(canonical(normalisePlan(plan)));
export const samePlan=(before,after)=>!!before&&planContent(before)===planContent(after);
export function planChangeCount(before,after){
 const count=(a,b)=>{if(JSON.stringify(a)===JSON.stringify(b))return 0;if(a&&b&&typeof a==='object'&&typeof b==='object')return [...new Set([...Object.keys(a),...Object.keys(b)])].reduce((sum,key)=>sum+count(a[key],b[key]),0);return 1;};
 return before?count(canonical(normalisePlan(before)),canonical(normalisePlan(after))):0;
}
