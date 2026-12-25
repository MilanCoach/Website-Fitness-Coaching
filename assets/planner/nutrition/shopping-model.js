import {nutritionText as _mgText, nutritionMessage as _mgFormat} from './locale.js';
import {clone,uid,selectedIngredient,grams,foodName} from '../model.js';
import {localDay,shiftDay} from './core.js';

export const SHOPPING_CATEGORIES=['Meat & fish','Fruit & vegetables','Grains & cereals','Dairy & eggs','Legumes & nuts','Oils & condiments','Supplements','Other','Non-food items'];
const clean=(value,max=200)=>String(value??'').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').trim().slice(0,max);
export function shoppingCategory(food){
 if(SHOPPING_CATEGORIES.includes(food?.shoppingCategory))return food.shoppingCategory;
 const name=foodName(food).toLowerCase();
 if(/\b(chicken|beef|pork|turkey|lamb|meat|fish|salmon|tuna|cod|shrimp|prawn|sardine|mackerel)\b/.test(name))return 'Meat & fish';
 if(food?.category==='vegetable'||/\b(fruit|vegetable|potato|potatoes|tomato|banana|apple|orange|berry|berries|broccoli|spinach|carrot|onion|lettuce|pepper|avocado)\b/.test(name))return 'Fruit & vegetables';
 if(/\b(rice|oat|oats|bread|pasta|cereal|flour|quinoa|wheat|barley|couscous)\b/.test(name))return 'Grains & cereals';
 if(/\b(milk|yogurt|yoghurt|cheese|egg|eggs|cream|butter|skyr|quark)\b/.test(name))return 'Dairy & eggs';
 if(/\b(bean|beans|lentil|lentils|chickpea|chickpeas|almond|almonds|peanut|peanuts|walnut|walnuts|nut|nuts|tofu)\b/.test(name))return 'Legumes & nuts';
 if(/\b(oil|salt|sauce|vinegar|spice|spices|honey|sugar|mustard|ketchup)\b/.test(name))return 'Oils & condiments';
 return 'Other';
}
export function shoppingDates(start,end){
 const valid=date=>/^\d{4}-\d{2}-\d{2}$/.test(date)&&localDay(new Date(date+'T12:00:00'))===date;
 if(!valid(start)||!valid(end)||end<start)throw new Error(_mgText("Select a valid date range."));
 const dates=[];for(let date=start;date<=end;date=shiftDay(date,1)){if(dates.length>=366)throw new Error(_mgText("Select at most 366 days."));dates.push(date);if(date===end)break;}return dates;
}
export const shoppingDuration=(start,end)=>shoppingDates(start,end).length;
export function shoppingAmount(item){
 if(item.override!=null)return item.override;
 const n=value=>new Intl.NumberFormat('en',{maximumFractionDigits:2}).format(value);
 const amount=item.originalQuantity;
 return amount?.unit==='g'&&amount.amount>=1000?n(amount.amount/1000)+' kg':amount?n(amount.amount)+(amount.unit?' '+amount.unit:''):'';
}
export function ingredientPurchase(value,language='en'){
 const row=selectedIngredient(value),food=row.food;let amount,unit;
 try{amount=grams(row);unit='g';}catch{amount=Number(row.quantity);unit=row.unit;}
 if(!Number.isFinite(amount)||amount<0)throw new Error(_mgText("Invalid shopping quantity."));
 // State, food revision and conversion basis are part of the identity. Unknown
 // conversions retain their own units; there is no guessed purchase yield.
 const identity=food.id||foodName(food).toLowerCase(),key=JSON.stringify([identity,food.source||'',food.sourceVersion||'',food.state||'',unit]);
 return {key,name:foodName(food,language),food:clone(food),originalQuantity:{amount,unit},category:shoppingCategory(food)};
}
export function shoppingSections(days,language='en'){
 const sections=new Map();
 for(const day of days){
  const entries=[...(day.meals||[]).map(meal=>({id:meal.id,name:meal.name,ingredients:meal.ingredients})),...((day.supplementEntries||[]).length?[{id:'supplements',name:'Supplements',supplement:true,ingredients:day.supplementEntries}]:[])];
  for(const entry of entries){
   const sectionKey=(day.templateId||day.source?.templateId||'diary')+':'+entry.id,section=sections.get(sectionKey)||{id:sectionKey,name:entry.name,templateName:day.templateName||'',supplement:!!entry.supplement,items:[],selected:true};
   for(const ingredient of entry.ingredients){const item=ingredientPurchase(ingredient,language);if(!item.originalQuantity.amount)continue;const previous=section.items.find(row=>row.key===item.key);if(previous)previous.originalQuantity.amount+=item.originalQuantity.amount;else section.items.push({...item,id:section.id+':'+item.key,override:null});}
   sections.set(sectionKey,section);
  }
 }
 return [...sections.values()].filter(row=>row.items.length);
}
export function generateShoppingItems(sections){
 const combined=new Map();
 for(const section of sections.filter(row=>row.selected))for(const item of section.items){
  const key=item.key,existing=combined.get(key);
  if(existing){if(existing.override!=null||item.override!=null)existing.override=shoppingAmount(existing)+' + '+shoppingAmount(item);existing.originalQuantity.amount+=item.originalQuantity.amount;if(!existing.mealNames.includes(section.name))existing.mealNames.push(section.name);}
  else combined.set(key,{...clone(item),id:uid(),key,category:section.supplement?'Supplements':item.category,mealNames:[section.name],checked:false,custom:false});
 }
 return [...combined.values()].map((item,order)=>({...item,order}));
}

export function regenerateShopping(previous,sections,config){
 const generated=generateShoppingItems(sections),old=new Map((previous?.items||[]).filter(row=>!row.custom).map(row=>[row.key,row]));
 const items=generated.map(row=>{const before=old.get(row.key);if(!before)return row;if(before.manualQuantity&&row.originalQuantity?.unit===before.manualQuantity.unit)row.originalQuantity.amount+=before.manualQuantity.amount;return {...row,id:before.id,checked:before.checked,override:row.override??before.override,...(before.manualQuantity?{manualQuantity:clone(before.manualQuantity)}:{})};});
 for(const row of previous?.items||[])if(row.custom){const match=items.find(item=>item.key===row.key&&item.originalQuantity?.unit===row.originalQuantity?.unit&&!item.override&&!row.override);if(match&&row.originalQuantity){match.originalQuantity.amount+=row.originalQuantity.amount;match.manualQuantity={amount:(match.manualQuantity?.amount||0)+row.originalQuantity.amount,unit:row.originalQuantity.unit};}else items.push(clone(row));}
 return {schemaVersion:1,source:clone(config.source),start:config.start,end:config.end,templateId:config.templateId||null,grouping:previous?.grouping||'category',items:items.map((row,order)=>({...row,order}))};
}
export function shoppingGroups(list){
 const groups=new Map();
 for(const item of [...list.items].sort((a,b)=>a.order-b.order)){
  const title=list.grouping==='none'?'':list.grouping==='meal'?(item.mealNames.length>1?_mgText("Shared ingredients"):item.mealNames[0]||_mgText("Other items")):item.category;
  if(!groups.has(title))groups.set(title,[]);groups.get(title).push(item);
 }
 const entries=[...groups].map(([title,items])=>({title,items}));
 if(list.grouping==='category')entries.sort((a,b)=>SHOPPING_CATEGORIES.indexOf(a.title)-SHOPPING_CATEGORIES.indexOf(b.title));
 return entries;
}
export function customShoppingItem(name,amount='',category='Other',food=null){
 if(!clean(name))throw new Error(_mgText("Enter an item name."));
 return {id:uid(),key:'custom:'+uid(),name:clean(name),food:food?clone(food):null,originalQuantity:null,override:clean(amount,120),category:SHOPPING_CATEGORIES.includes(category)?category:'Other',mealNames:[],checked:false,custom:true,order:0};
}
export function parseShoppingText(value){
 if(typeof value!=='string'||new TextEncoder().encode(value).length>100000||/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(value))throw new Error(_mgText("Use plain text up to 100 KB."));
 const lines=value.split(/\r?\n/).map(line=>line.replace(/^\s*(?:[-*•]|\[[ xX]\])\s*/,'').trim()).filter(Boolean);if(lines.length>500)throw new Error(_mgText("Import at most 500 items at once."));
 return lines.map(line=>{
  let name=line,amount='';const split=line.match(/^(.+?)\s+[—–]\s+(.+)$/),prefix=line.match(/^(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?|[½¼¾])\s*(kg|mg|g|ml|l|oz|lb|packs?|bags?|bottles?|cans?|pieces?|tablets?|capsules?|scoops?)\b\s*(?:of\s+)?(.+)$/i),suffix=line.match(/^(.+?)\s+(\d+(?:[.,]\d+)?\s*(?:kg|mg|g|ml|l|oz|lb|packs?|bags?|bottles?|cans?|pieces?))$/i);
  if(split){name=split[1];amount=split[2];}else if(prefix){name=prefix[3];amount=prefix[1]+' '+prefix[2];}else if(suffix){name=suffix[1];amount=suffix[2];}
  return customShoppingItem(name,amount,shoppingCategory({name}));
 });
}
export function validateShoppingState(value){
 if(!value||value.schemaVersion!==1||!Array.isArray(value.items)||value.items.length>1000)throw new Error(_mgText("Invalid shopping list."));
 shoppingDates(value.start,value.end);if(!['category','meal','none'].includes(value.grouping))throw new Error(_mgText("Invalid grouping."));
 const ids=new Set(),items=value.items.map((row,index)=>{
  const id=clean(row.id,100),category=SHOPPING_CATEGORIES.includes(row.category)?row.category:'Other';if(!id||ids.has(id)||!clean(row.name))throw new Error(_mgText("Invalid shopping item."));ids.add(id);
  const quantity=row.originalQuantity;if(quantity&&(!Number.isFinite(quantity.amount)||quantity.amount<0||quantity.amount>1e10||typeof quantity.unit!=='string'))throw new Error(_mgText("Invalid shopping quantity."));
  return {id,key:clean(row.key,1500),name:clean(row.name,500),category,originalQuantity:quantity?{amount:quantity.amount,unit:clean(quantity.unit,30)}:null,override:row.override==null?null:clean(row.override,120),...(row.manualQuantity&&Number.isFinite(row.manualQuantity.amount)&&row.manualQuantity.amount>=0&&row.manualQuantity.amount<=1e10&&row.manualQuantity.unit===quantity?.unit?{manualQuantity:{amount:row.manualQuantity.amount,unit:clean(row.manualQuantity.unit,30)}}:{}),mealNames:(Array.isArray(row.mealNames)?row.mealNames:[]).slice(0,100).map(name=>clean(name)),checked:row.checked===true,custom:row.custom===true,order:Number.isSafeInteger(row.order)?row.order:index};
 });
 return {schemaVersion:1,source:{type:['coach','personal','diary'].includes(value.source?.type)?value.source.type:'diary',id:clean(value.source?.id,160)||null,title:clean(value.source?.title)},start:value.start,end:value.end,templateId:clean(value.templateId,100)||null,grouping:value.grouping,items};
}
export function shoppingText(list){return [_mgText("Shopping list"),list.start+' – '+list.end,'',...shoppingGroups(list).flatMap(group=>[...(group.title?[group.title]:[]),...group.items.map(item=>(item.checked?'☑ ':'☐ ')+item.name+(shoppingAmount(item)?' — '+shoppingAmount(item):'')),''])].join('\n').trim();}
