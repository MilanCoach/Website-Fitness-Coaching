import {nutritionText as _mgText, nutritionMessage as _mgFormat} from './locale.js';
import {nutritionText as nt} from './locale.js';
import {clone,foodName} from '../model.js';
import {e,p,action,heading,line,ellipsis,menu,run,toast,swipeRemove,panel,confirm} from './components.js';
import {localDay,shiftDay,formatDay} from './core.js';
import {dateRangeCalendar} from './calendar.js';
import {planTemplates,templateFor,templateForDate,planDay} from './day-templates.js';
import {SHOPPING_CATEGORIES,shoppingCategory,shoppingDates,shoppingDuration,shoppingAmount,shoppingSections,regenerateShopping,shoppingGroups,customShoppingItem,parseShoppingText,shoppingText} from './shopping-model.js';

export function createShopping({screens,api,getPWA,getData,store,search,copying,language}){
 let list=null,revision=0,loaded=false,persisting=Promise.resolve(),contextDay=null,disposed=false;
 const draftKey=()=> 'nutrition-shopping:'+getData().profile.clientId;
 const span=(start,end,long=false)=>{
  if(start.slice(0,7)===end.slice(0,7))return Number(start.slice(-2))+(start===end?'':'–'+Number(end.slice(-2)))+' '+formatDay(end,language(),{month:long?'long':'short'});
  return formatDay(start,language(),{day:'numeric',month:long?'long':'short',...(start.slice(0,4)!==end.slice(0,4)?{year:'numeric'}:{})})+' – '+formatDay(end,language(),{day:'numeric',month:long?'long':'short',...(start.slice(0,4)!==end.slice(0,4)?{year:'numeric'}:{})});
 };
 async function save(){
  if(disposed||!list)return;const snapshot=clone(list),key=draftKey(),pwa=getPWA();await pwa?.saveDraft?.(key,{list:snapshot,revision});
  persisting=persisting.catch(()=>{}).then(async()=>{try{const result=await api('nutrition-shopping-save',{list:snapshot,revision});revision=result.revision;if(!disposed&&list)await pwa?.saveDraft?.(key,{list:clone(list),revision});}catch(error){toast(nt('Shopping list is saved on this device. Reconnect to sync.'));throw error;}});void persisting.catch(()=>{});
 }
 async function open(day){
  contextDay=clone(day);
  if(!loaded){const draft=getPWA()?.readDraft?.(draftKey());try{const saved=await api('nutrition-shopping');list=saved.list;revision=saved.revision;}catch{if(draft){list=draft.list;revision=draft.revision||0;}}loaded=true;}
  if(list)show();else await configure();
 }
 function sourceOptions(){
  const data=getData(),choices=[],seen=new Set();const add=choice=>{if(seen.has(choice.type+':'+choice.id))return;seen.add(choice.type+':'+choice.id);choices.push(choice);};
  if(data.current.nutrition?.plan.mode==='meal-plan')add({type:'coach',id:data.current.nutrition.id,title:nt('Coach meal plan'),version:data.current.nutrition});
  if(contextDay?.baseline?.id)add({type:'coach',id:contextDay.baseline.id,title:contextDay.baseline.plan.title,version:contextDay.baseline});
  for(const row of data.versions.filter(row=>row.kind==='nutrition'))add({type:'coach',id:row.id,title:row.title+' · v'+row.sequence,version:row.plan?row:null});
  for(const row of data.personalPlans)add({type:'personal',id:row.id,title:row.plan.title,version:row});if(list?.source&&list.source.type!=='diary')add({...list.source,version:null});add({type:'diary',id:null,title:nt('Food diary'),version:null});return choices;
 }

 async function configure(){
  const options=sourceOptions(),initial=list?.source||contextDay?.source,source=options.find(row=>row.type===initial?.type&&(row.type==='diary'||row.id===initial?.id))||options[0],state={source,version:source.version,start:list?.start||localDay(),end:list?.end||shiftDay(localDay(),6),templateId:list?.templateId||null,custom:false,includeOpen:true,sections:[],expanded:new Set()},node=e('section',{class:'nut-screen nut-shopping-config','data-no-tab-swipe':true});
  state.custom=!!list&&(list.start!==localDay()||![1,3,7,14].includes(shoppingDuration(list.start,list.end)));let generation=0,loading=false,error='';
  async function load(){
   const current=++generation,source=state.source,start=state.start,end=state.end,selectedTemplateId=state.templateId;loading=true;error='';state.version=source.version;render();
   try{
    if(source.type!=='diary'&&!source.version)source.version=(await api('version',{id:source.id})).version;
    const version=source.version,dates=shoppingDates(start,end),days=[];
    for(const date of dates){
     if(current!==generation)return;if(source.type==='diary'){const day=await store.get(date);if(day.revision>0||day.foodConfirmed)days.push({meals:clone(day.meals),supplementEntries:clone(day.supplementEntries.filter(row=>row.taken)),source:day.source});}
     else{
      const plan=version.plan;let templateId=selectedTemplateId;
      if(!templateId&&planTemplates(plan).length>1){const saved=await store.get(date);templateId=saved.source?.id===source.id?saved.source.templateId:templateForDate(plan,date).id;}
      const template=templateFor(plan,templateId),day=planDay(plan,template.id),weekday=new Date(date+'T12:00:00').getDay();days.push({meals:day.meals,templateId:template.id,templateName:planTemplates(plan).length>1?template.name:'',supplementEntries:(day.supplementItems||[]).filter(row=>!row.weekdays||row.weekdays.includes(weekday))});
     }
    }
    if(current!==generation)return;state.version=version;state.sections=shoppingSections(days,language());state.expanded.clear();
   }catch(cause){if(current!==generation)return;error=cause.message||nt('This source could not be loaded.');state.sections=[];}finally{if(current===generation){loading=false;render();}}
  }
  const duration=(days)=>{state.start=localDay();state.end=shiftDay(state.start,days-1);state.custom=false;void load();};
  function custom(){dateRangeCalendar({screens,language:language(),start:state.custom?state.start:localDay(),end:state.custom?state.end:shiftDay(localDay(),1),onSelect:async(start,end)=>{state.start=start;state.end=end;state.custom=true;screens.back();await load();}});}
  function render(){
   const close=action('×',()=>screens.back(),'nut-close',{'aria-label':nt('Close shopping configuration')}),source=action(state.source.title+' ⌄',()=>menu(source,options.map(option=>({label:option.title,checked:option.type===state.source.type&&option.id===state.source.id,onClick:()=>{state.source=option;state.templateId=null;void load();}})),{label:nt('Shopping source'),width:260}),'nut-shopping-source');
   node.replaceChildren(heading(nt('Shopping list'),{menu:close}),line(e('strong',{},nt('Source')),source,'nut-shopping-source-line'),line(e('strong',{},nt('Duration')),e('span',{},span(state.start,state.end,true)),'nut-shopping-duration-line'));
   const choices=e('div',{class:'nut-shopping-durations',role:'group','aria-label':nt('Duration')}),days=shoppingDuration(state.start,state.end);
   for(const count of [1,3,7,14])choices.append(action(count+' '+(count===1?'day':'days'),()=>duration(count),'',{'aria-pressed':String(!state.custom&&days===count)}));choices.append(action(nt('Custom'),custom,'',{'aria-pressed':String(state.custom)}));node.append(choices);
   const templates=state.version?.plan?planTemplates(state.version.plan):[];
   if(state.source.type!=='diary'&&templates.length>1){const select=action((state.templateId?templateFor(state.version.plan,state.templateId).name:nt('Scheduled days'))+' ⌄',()=>menu(select,[{label:nt('Scheduled days'),checked:!state.templateId,onClick:()=>{state.templateId=null;void load();}},...templates.map(row=>({label:row.name,checked:state.templateId===row.id,onClick:()=>{state.templateId=row.id;void load();}}))],{label:nt('Plan days')}));node.append(line(nt('Plan days'),select,'nut-shopping-plan-days'));}
   const include=action(nt('All meals & supplements ')+(state.includeOpen?'⌃':'⌄'),()=>{state.includeOpen=!state.includeOpen;render();},'',{'aria-expanded':String(state.includeOpen),'aria-label':nt('Included meals and supplements')});node.append(line(e('strong',{},nt('Include')),include,'nut-shopping-include-heading'));
   const body=e('div',{class:'nut-shopping-includes'});
   if(loading)body.append(p(nt('Loading ingredients…'),'nut-muted'));else if(error)body.append(p(error,'nut-danger'));else if(!state.sections.length)body.append(p(nt('No foods are entered for these dates.'),'nut-muted'));
   if(state.includeOpen)for(const section of state.sections){
    const check=e('input',{type:'checkbox',checked:section.selected,'aria-label':nt('Include ')+section.name});check.onchange=()=>{section.selected=check.checked;render();};
    const expanded=state.expanded.has(section.id),name=action(section.name,()=>{expanded?state.expanded.delete(section.id):state.expanded.add(section.id);render();},'nut-shopping-meal-name',{'aria-expanded':String(expanded)}),group=e('section',{class:'nut-shopping-include-group'},line(e('div',{class:'nut-shopping-include-title'},check,name),null));
    if(section.templateName)group.append(p(section.templateName,'nut-shopping-template-label nut-muted'));
    const ingredients=e('div',{class:'nut-shopping-config-ingredients'+(expanded?'':' nut-shopping-collapsed')});
    for(const [index,item]of (expanded?section.items:section.items.slice(0,1)).entries()){
     const title=e('span',{},item.name+(!expanded&&section.items.length>1?'…':'')),row=e('div',{class:'nut-shopping-config-ingredient'+(index===0?' nut-hierarchy-first':'')});
     if(expanded){const amount=action(shoppingAmount(item),null,'nut-shopping-amount',{'aria-label':nt('Shopping quantity of ')+item.name});amount.onclick=()=>editAmount(amount,item,()=>{});row.append(title,amount);}else row.append(title);ingredients.append(row);
    }
    group.append(ingredients);body.append(group);
   }
   const generate=action(nt('Generate shopping list'),run(async()=>{if(loading)return;list=regenerateShopping(list,state.sections,{source:state.source,start:state.start,end:state.end,templateId:state.templateId});await save();screens.back();if(screens.current?.node.classList.contains('nut-shopping-list'))screens.replace(listScreen());else show();}),'nut-primary nut-full');generate.disabled=loading||!state.sections.some(row=>row.selected);
   node.append(body,e('div',{class:'nut-shopping-config-footer'},generate));
  }
  render();screens.push({node,dispose:()=>generation++});await load();
 }
 function editAmount(button,item,changed){
  const input=e('input',{class:'nut-shopping-quantity-input',type:'text',value:shoppingAmount(item),maxlength:120,'aria-label':nt('Shopping quantity of ')+item.name}),previous=item.override;let done=false;button.replaceWith(input);input.focus();input.select();
  const finish=cancel=>{if(done)return;done=true;item.override=cancel?previous:input.value.trim();button.textContent=shoppingAmount(item);input.replaceWith(button);if(!cancel)changed();};
  input.onblur=()=>finish(false);input.onkeydown=event=>{if(event.key==='Enter'||event.key==='Escape'){event.preventDefault();finish(event.key==='Escape');}};
 }
 function show(){screens.push(listScreen());}
 function listScreen(){
  const node=e('section',{class:'nut-screen nut-shopping-list','data-no-tab-swipe':true}),expanded=new Set(),inline=e('div',{class:'nut-shopping-inline-slot'});let adding=false;
  function reset(){list.items.forEach(row=>row.checked=false);expanded.clear();void save();render();}
  async function share(notes=false){const text=shoppingText(list);if(navigator.share){try{await navigator.share({title:nt('Shopping list'),text});return;}catch(error){if(error.name==='AbortError')return;}}try{await navigator.clipboard.writeText(text);toast(notes?nt('List copied. Paste it into Notes.'):nt('Shopping list copied'));}catch{panel(notes?nt('Export to Notes'):nt('Share shopping list'),body=>body.append(p(nt('Copy this list and paste it into your preferred app.'),'nut-muted'),e('textarea',{readonly:true,rows:12,'aria-label':nt('Shopping list text')},text)));}}
  function listMenu(anchor){menu(anchor,[{label:nt('Group by'),header:true},...['category','meal','none'].map(value=>({label:nt(({category:nt('Category'),meal:nt('Meals'),none:nt('No grouping')})[value]),checked:list.grouping===value,onClick:()=>{list.grouping=value;expanded.clear();void save();render();}})),null,{label:nt('▦  Change source & dates'),onClick:configure},{label:nt('↑  Import shopping list'),onClick:()=>importList(render)},{label:nt('↻  Reset checklist'),onClick:reset},null,{label:nt('↗  Share list'),onClick:()=>share()},{label:nt('▤  Export to Notes'),onClick:()=>share(true)},{label:nt('↓  Export as PDF · Coming later'),disabled:true}],{label:nt('Shopping list actions'),width:250});}
  function removed(id){const at=list.items.findIndex(row=>row.id===id);if(at<0)return;const item=clone(list.items[at]);list.items.splice(at,1);void save();render();toast(nt('Item removed'),()=>{if(list.items.some(row=>row.id===item.id))return;list.items.splice(Math.min(at,list.items.length),0,item);void save();render();});}
  function itemRow(item,checked=false,index=0){
   const row=e('div',{class:'nut-shopping-item'+(checked?' nut-shopping-item-checked':'')+(checked&&index===0?' nut-hierarchy-first':''),'data-shopping-id':item.id}),body=e('div',{class:'nut-shopping-item-body'}),check=e('input',{type:'checkbox',checked:item.checked,'aria-label':nt('Check ')+item.name}),name=e('span',{class:'nut-shopping-item-name'},item.food?foodName(item.food,language()):item.name),amount=action(shoppingAmount(item),null,'nut-shopping-amount',{'aria-label':nt('Shopping quantity of ')+item.name});
   const toggle=()=>{const positions=new Map([...node.querySelectorAll('[data-shopping-id]')].map(row=>[row.dataset.shoppingId,row.getBoundingClientRect()]));item.checked=!item.checked;void save();render();if(!matchMedia('(prefers-reduced-motion: reduce)').matches)for(const row of node.querySelectorAll('[data-shopping-id]')){const old=positions.get(row.dataset.shoppingId),now=row.getBoundingClientRect();if(old)row.animate?.([{transform:'translateY('+(old.top-now.top)+'px)'},{transform:'translateY(0)'}],{duration:180,easing:'ease-out'});}};
   check.onchange=toggle;body.onclick=event=>{if(event.target.closest('button,input,textarea'))return;toggle();};body.tabIndex=0;body.setAttribute('role','group');body.setAttribute('aria-label',item.name);body.onkeydown=event=>{if(event.target===body&&(event.key===' '||event.key==='Enter')){event.preventDefault();toggle();}};amount.onclick=()=>editAmount(amount,item,()=>void save());body.append(check,name,amount);row.append(body);swipeRemove(row,()=>removed(item.id));return row;
  }
  function render(){
   const options=ellipsis(()=>listMenu(options),nt('Shopping list options')),count=list.items.filter(row=>row.checked).length,total=list.items.length,track=e('div',{class:'nut-shopping-progress',role:'progressbar','aria-valuemin':0,'aria-valuemax':Math.max(1,total),'aria-valuenow':count,'aria-label':nt('Items checked')},e('span'));track.firstChild.style.width=(total?count/total*100:0)+'%';
   node.replaceChildren(line(action(nt('‹ Nutrition'),()=>screens.back(),'nut-back'),options),line(e('h1',{},nt('Shopping list')),e('span',{class:'nut-shopping-range nut-muted'},span(list.start,list.end)+' · '+shoppingDuration(list.start,list.end)+(shoppingDuration(list.start,list.end)===1?nt(' day'):nt(' days'))),'nut-shopping-title'),line(p(count+nt(' of ')+total+nt(' items checked'),'nut-muted'),action(nt('Reset'),reset),'nut-shopping-progress-label'),track);
   for(const group of shoppingGroups(list)){
    const section=e('section',{class:'nut-shopping-group'});if(group.title)section.append(e('h2',{},list.grouping==='category'||[nt('Shared ingredients'),nt('Other items')].includes(group.title)?nt(group.title):group.title));
    for(const item of group.items.filter(row=>!row.checked))section.append(itemRow(item));
    const checked=group.items.filter(row=>row.checked);if(checked.length){const open=expanded.has(group.title),button=action(e('span',{class:'nut-shopping-checked-arrow','aria-hidden':'true'},open?'⌃':'⌄'),()=>{open?expanded.delete(group.title):expanded.add(group.title);render();},'nut-shopping-checked-toggle',{'aria-expanded':String(open)});button.append(e('span',{},nt('Checked… (')+checked.length+')'));section.append(button);if(open){const rows=e('div',{class:'nut-shopping-checked-items'},...checked.map((row,index)=>itemRow(row,true,index)));section.append(rows);}}
    node.append(section);
   }
   if(!total)node.append(p(nt('Your shopping list is empty.'),'nut-muted'));
   node.append(inline,e('div',{class:'nut-shopping-bottom'},action(nt('+ Add item'),()=>{if(adding)return;adding=true;inlineAdd(inline,()=>{adding=false;render();});},'nut-shopping-add'),action(nt('▢ Copy'),()=>copying.open({date:contextDay.date,destination:'shopping',onCopy:meals=>{const sections=shoppingSections([{meals}],language()),copied=regenerateShopping(null,sections,{source:list.source,start:list.start,end:list.end}).items;for(const item of copied){item.custom=true;const existing=list.items.find(row=>row.key===item.key);if(existing&&existing.originalQuantity&&item.originalQuantity&&existing.originalQuantity.unit===item.originalQuantity.unit){if(existing.override!=null)existing.override=shoppingAmount(existing)+' + '+shoppingAmount(item);existing.originalQuantity.amount+=item.originalQuantity.amount;existing.manualQuantity={amount:(existing.manualQuantity?.amount||0)+item.originalQuantity.amount,unit:item.originalQuantity.unit};existing.checked=false;}else list.items.push({...item,id:crypto.randomUUID(),order:list.items.length});}void save();render();toast(nt('Added to shopping list'));}}))));
  }
  render();return {node,refresh(){expanded.clear();render();}};
 }
 function inlineAdd(slot,finished){
  let chosen=null,queryId=0;const name=e('input',{type:'text',placeholder:nt('Item name'),maxlength:200,'aria-label':nt('Item name')}),amount=e('input',{type:'text',placeholder:nt('Amount'),maxlength:120,'aria-label':nt('Item amount')}),suggestions=e('div',{class:'nut-shopping-suggestions'}),confirmAdd=action('✓',()=>customForm(),'',{'aria-label':nt('Add shopping item')}),cancel=action('×',()=>{slot.replaceChildren();finished();},'',{'aria-label':nt('Cancel adding item')}),root=e('div',{class:'nut-shopping-inline-add'},line(e('input',{type:'checkbox',disabled:true,'aria-hidden':'true'}),name),amount,confirmAdd,cancel);
  const add=(category,food=null)=>{const item=customShoppingItem(food?foodName(food,language()):name.value,amount.value,category,food);item.order=list.items.length;list.items.push(item);void save();slot.replaceChildren();finished();};
  const customForm=()=>{if(!name.value.trim())return;panel(nt('Add custom item'),(body,close)=>{
   let category=shoppingCategory({name:name.value}),saveFood=false;const itemName=e('input',{type:'text',value:name.value,'aria-label':nt('Custom item name'),maxlength:200}),itemAmount=e('input',{type:'text',value:amount.value,'aria-label':nt('Custom item amount'),maxlength:120}),select=action(nt(category)+' ⌄',()=>menu(select,SHOPPING_CATEGORIES.map(value=>({label:nt(value),checked:category===value,onClick:()=>{category=value;select.textContent=nt(value)+' ⌄';saveRow.hidden=category==='Non-food items';if(saveRow.hidden){saveFood=false;saveCheck.checked=false;}}})),{label:nt('Item category')})),saveCheck=e('input',{type:'checkbox','aria-label':nt('Save to My foods')}),saveRow=e('label',{class:'nut-shopping-save-food'},saveCheck,e('span',{},nt('Save to My foods')));
   saveCheck.onchange=()=>saveFood=saveCheck.checked;
   body.classList.add('nutrition-app','nut-shopping-custom');body.append(line(itemName,itemAmount),line(nt('Category'),select),saveRow,action(nt('Add item'),run(async()=>{if(!itemName.value.trim())return;name.value=itemName.value;amount.value=itemAmount.value;add(category);close();if(saveFood)search.createCustom({initialName:itemName.value,onSaved:search.preload});}),'nut-primary nut-full'));
  });};
  name.oninput=async()=>{chosen=null;const marker=++queryId,query=name.value.trim();suggestions.replaceChildren();if(!query)return;const foods=await search.matches(query,4);if(marker!==queryId||!slot.isConnected)return;suggestions.append(p(nt('Matching foods'),'nut-muted'));for(const food of foods)suggestions.append(action(foodName(food,language()),()=>{chosen=food;add(shoppingCategory(food),food);}));suggestions.append(e('hr'),action(nt('+ Add “')+query+nt('” as custom item'),customForm),action(line(nt('Browse all foods'),'›'),()=>search.open({date:contextDay.date,shopping:true,onPick:async item=>{add(shoppingCategory(item.food),item.food);screens.back();}})));};
  name.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();customForm();}if(event.key==='Escape'){slot.replaceChildren();finished();}};
  slot.replaceChildren(root,suggestions);name.focus();root.scrollIntoView({block:'nearest'});
 }
 function importList(changed){
  const node=e('section',{class:'nut-screen nut-shopping-import'}),text=e('textarea',{rows:4,placeholder:_mgText("2 packs of rice\n1 kg chicken breast\nBananas"),'aria-label':nt('Shopping list text'),maxlength:100000}),preview=e('div',{class:'nut-shopping-import-preview'}),notice=p('','nut-muted');let items=[];
  const submit=action(nt('Add items'),run(async()=>{if(!items.length||items.some(row=>!row.name.trim()))return;for(const row of items)list.items.push({...row,order:list.items.length});await save();screens.back();changed();toast(items.length+nt(' items added'));}),'nut-primary nut-full');submit.disabled=true;
  function parse(){try{items=parseShoppingText(text.value);notice.textContent='';renderPreview();}catch(error){notice.textContent=error.message;items=[];preview.replaceChildren();submit.disabled=true;}}
  function renderPreview(){preview.replaceChildren();if(items.length)preview.append(p(nt('Preview'),'nut-muted'));for(const item of items){const name=e('input',{type:'text',value:item.name,'aria-label':nt('Imported item name'),maxlength:200}),amount=e('input',{type:'text',value:shoppingAmount(item),'aria-label':nt('Imported item amount'),maxlength:120}),check=e('input',{type:'checkbox',checked:item.checked,'aria-label':nt('Already checked ')+item.name});check.onchange=()=>item.checked=check.checked;name.oninput=()=>{item.name=name.value;submit.disabled=items.some(row=>!row.name.trim());};amount.oninput=()=>item.override=amount.value;preview.append(e('div',{class:'nut-shopping-import-row'},check,name,amount));}submit.textContent=nt('Add ')+items.length+' '+(items.length===1?nt('item'):nt('items'));submit.disabled=!items.length;}
  const input=e('input',{type:'file',accept:'.txt,text/plain',hidden:true});input.onchange=()=>void run(async()=>{const file=input.files?.[0];if(!file)return;if(!/\.txt$/i.test(file.name)||file.type&&!['text/plain','application/octet-stream'].includes(file.type)||file.size>100000)throw new Error(nt('Choose a plain .txt file up to 100 KB.'));text.value=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());parse();input.value='';})();
  node.append(heading(nt('Import shopping list'),{menu:action('×',()=>screens.back(),'nut-close',{'aria-label':nt('Close import')})}),action(nt('▤  Paste from clipboard'),run(async()=>{try{text.value=await navigator.clipboard.readText();parse();}catch{notice.textContent=nt('Paste your list into the text field below.');text.focus();}}),'nut-full'),action(nt('▧  Choose text file'),()=>input.click(),'nut-full'),action(nt('✎  Enter list manually'),()=>text.focus(),'nut-full'),e('hr'),text,notice,preview,submit,input);text.oninput=parse;screens.push({node});
 }
 return {open,configure,dispose(){disposed=true;list=null;loaded=false;}};
}
