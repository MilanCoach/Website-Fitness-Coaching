import {planTemplates,planDay} from '../assets/planner/nutrition/day-templates.js';
import {PDFDocument,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {nutrition,nutrientText,NUTRIENTS,foodName,grams,selectedIngredient,shoppingList} from '../assets/planner/model.js';
const encoder=new TextEncoder();
const xml=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'');
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function zip(files){
 const parts=[],central=[];let offset=0;
 const rec=(size,values)=>{const a=new Uint8Array(size),v=new DataView(a.buffer);for(const [at,n,len]of values)len===2?v.setUint16(at,n,true):v.setUint32(at,n>>>0,true);return a;};
 for(const [name,content]of files){const n=encoder.encode(name),data=encoder.encode(content);let crc=0xffffffff;for(const byte of data)crc=crcTable[(crc^byte)&255]^(crc>>>8);crc=(crc^0xffffffff)>>>0;const header=rec(30,[[0,0x04034b50,4],[4,20,2],[6,0x800,2],[12,33,2],[14,crc,4],[18,data.length,4],[22,data.length,4],[26,n.length,2]]);parts.push(header,n,data);central.push(rec(46,[[0,0x02014b50,4],[4,20,2],[6,20,2],[8,0x800,2],[14,33,2],[16,crc,4],[20,data.length,4],[24,data.length,4],[28,n.length,2],[42,offset,4]]),n);offset+=header.length+n.length+data.length;}
 const start=offset;for(const part of central){parts.push(part);offset+=part.length;}parts.push(rec(22,[[0,0x06054b50,4],[8,files.length,2],[10,files.length,2],[12,offset-start,4],[16,start,4]]));const bytes=new Uint8Array(parts.reduce((sum,p)=>sum+p.length,0));let at=0;for(const part of parts){bytes.set(part,at);at+=part.length;}return bytes;
}
const safeGrams=ingredient=>{try{return grams(ingredient);}catch{return null;}};
const massLabel=ingredient=>{const value=safeGrams(ingredient);return value===null?'':(' ('+Number(value.toFixed(2))+' g)');};
const excelTotal=total=>total.value!==null&&!total.partial?total.value:nutrientText(total);
const col=index=>{let result='';for(let n=index+1;n;n=Math.floor((n-1)/26))result=String.fromCharCode(65+(n-1)%26)+result;return result;};
function sheet(rows){return '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="20" width="26" customWidth="1"/></cols><sheetData>'+rows.map((row,index)=>'<row r="'+(index+1)+'">'+row.map((value,i)=>value===null||value===undefined?'':typeof value==='number'&&Number.isFinite(value)?'<c r="'+col(i)+(index+1)+'"><v>'+value+'</v></c>':'<c r="'+col(i)+(index+1)+'" t="inlineStr"><is><t xml:space="preserve">'+xml(value)+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>';}
export function planRows(version,clientName){
 if(version.plan.dayTemplates?.length){const rows=[['Summary',[['Plan',version.plan.title],['Client',clientName],['Version ID',version.id],['Day templates',version.plan.dayTemplates.map(row=>row.name).join(', ')]]]];for(const [index,day]of version.plan.dayTemplates.entries()){const child=planRows({...version,plan:planDay(version.plan,day.id)},clientName);for(const [title,values]of child)if(title!=='Home')rows.push([('D'+(index+1)+' '+day.name.replace(/[\[\]\*\/\\?:]/g,'').slice(0,12)+' '+title).slice(0,31),values]);}rows.push(['Home',[['Guide','Instructions'],...Object.entries(version.plan.guides||{}).map(([key,value])=>[key,value])]]);return rows;}

 const plan=version.plan,summary=[['Plan',plan.title],['Client',clientName],['Version',version.sequence],['Issued',new Date(version.publishedAt).toISOString()],['Author',version.author],['Version ID',version.id],['Language',plan.language]];
 const sheets=[['Summary',summary]];
 if(plan.kind==='nutrition'){
  const totals=nutrition(plan.meals);summary.push(['Mode',plan.mode],['Nutrition basis','Per 100 g edible portion; energy EU 1169/2011; protein N × 6.25'],['Database','Anses. 2025. Ciqual French food composition table.'],['Source','https://doi.org/10.57745/RDMHWY']);
  for(const key of ['kcal','protein','carbs','fat','fibre',...plan.displayNutrients])summary.push([NUTRIENTS[key].label,excelTotal(totals[key]),NUTRIENTS[key].unit,plan.targets[key]??plan.references[key]?.value??'',plan.references[key]?.source||'']);
  const rows=[['Dish','Label','Timing','Food','State','Quantity','Unit','Grams','Calories','Protein g','Carbs g','Fat g','Preparation','Approved alternatives']];
  for(const meal of plan.meals)for(const original of meal.ingredients){const ingredient=selectedIngredient(original),t=nutrition([{ingredients:[ingredient]}]);rows.push([meal.name,meal.label,meal.timing,foodName(ingredient.food,plan.language),ingredient.food.state,ingredient.quantity,ingredient.unit,safeGrams(ingredient),...['kcal','protein','carbs','fat'].map(k=>excelTotal(t[k])),meal.instructions,(original.swaps||[]).map(s=>foodName(s.food,plan.language)+' '+s.quantity+' '+s.unit+massLabel(s)).join('; ')]);}
  sheets.push(['Meals',rows],['Meal totals',[['Dish','Calories','Protein g','Carbs g','Fat g','Fibre g'],...plan.meals.map(m=>[m.name,...['kcal','protein','carbs','fat','fibre'].map(k=>excelTotal(nutrition([m])[k]))])]],['Instructions',[['Dish','Preparation'],['General instructions',plan.instructions],...plan.meals.map(m=>[m.name,m.instructions]),['Supplements',plan.supplements]]]);
 }else{
  const rows=[['Routine','Exercise ID','Exercise','Type','Set ID','Set type','Weight kg','Assistance kg','Reps','Seconds','Metres','Rest seconds','Group','Approved alternatives','Coach notes','Client notes']];
  for(const routine of plan.routines)for(const exercise of routine.exercises)for(const set of exercise.setRows||[])rows.push([routine.name,exercise.exerciseId,exercise.name,exercise.type,set.id,set.type,set.weightKg,set.assistanceKg,set.reps,set.seconds,set.distanceM,exercise.restSeconds,exercise.group,(exercise.alternatives||[]).map(row=>row.name).join('; '),exercise.notes?.coach,exercise.notes?.client]);sheets.push(['Training',rows],['Instructions',[['Section','Coach notes','Client notes'],['General training instructions',plan.instructions,''],...plan.routines.map(r=>[r.name,r.notes?.coach||r.instructions,r.notes?.client])]]);

 }
 sheets.push(['Home',[['Guide','Instructions'],...Object.entries(plan.guides).map(([k,v])=>[k,v])]]);return sheets;
}
export function makePlanExcel(version,clientName){
 const sheets=planRows(version,clientName),files=[['[Content_Types].xml','<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>'],['_rels/.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],['xl/workbook.xml','<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+sheets.map(([name],i)=>'<sheet name="'+xml(name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>'],['xl/_rels/workbook.xml.rels','<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'</Relationships>']];
 sheets.forEach(([,rows],i)=>files.push(['xl/worksheets/sheet'+(i+1)+'.xml',sheet(rows)]));return zip(files);
}
export async function makePlanPDF(env,version,clientName,origin){
 if(version.plan.dayTemplates?.length){const combined=await PDFDocument.create();for(const day of version.plan.dayTemplates){const bytes=await makePlanPDF(env,{...version,plan:{...planDay(version.plan,day.id),title:version.plan.title+' · '+day.name}},clientName,origin),document=await PDFDocument.load(bytes);for(const page of await combined.copyPages(document,document.getPageIndices()))combined.addPage(page);}combined.setTitle(version.plan.title);combined.setAuthor(version.author||'Coach');return combined.save();}

 const doc=await PDFDocument.create();doc.registerFontkit(fontkit);const source=await env.ASSETS.fetch(new Request(new URL('/assets/onboarding/fonts/sans.ttf',origin)));if(!source.ok)throw new Error('Plan PDF font unavailable');const font=await doc.embedFont(await source.arrayBuffer(),{subset:true});let page,y;
 const next=()=>{page=doc.addPage([595.28,841.89]);y=792;};next();
 const line=(text,{size=10,bold=false}={})=>{
  const draw=text=>{if(y<52)next();if(text)page.drawText(text,{x:48,y,size,font,color:rgb(.1,.1,.1)});y-=size+5;};
  for(const paragraph of String(text??'').split('\n')){let buffer='';for(const word of paragraph.split(/\s+/)){const proposed=buffer?buffer+' '+word:word;if(font.widthOfTextAtSize(proposed,size)<=490){buffer=proposed;continue;}if(buffer){draw(buffer);buffer='';}for(const char of word){if(font.widthOfTextAtSize(buffer+char,size)>490){draw(buffer);buffer='';}buffer+=char;}}draw(buffer);}if(bold)y-=3;
 };
 const macros=meals=>{const totals=nutrition(meals);return ['kcal','protein','carbs','fat'].map(key=>NUTRIENTS[key].label+': '+nutrientText(totals[key])+' '+NUTRIENTS[key].unit).join(' · ');};
 const plan=version.plan;line('MILAN GRUBOR COACHING',{size:11});line(plan.title,{size:21,bold:true});line(clientName+' · '+(version.sequence?'Coach plan · v'+version.sequence:'Personal meal plan')+' · '+new Date(version.publishedAt).toISOString().slice(0,10));line('Issued by '+version.author+' · '+version.id,{size:8});y-=12;
 if(plan.instructions){line('General instructions',{size:14,bold:true});line(plan.instructions);y-=10;}
 if(plan.kind==='nutrition'){
  const targets=['kcal','protein','carbs','fat','fibre'].filter(k=>plan.targets[k]!=null).map(k=>NUTRIENTS[k].label+': '+plan.targets[k]+' '+NUTRIENTS[k].unit).join(' · ');if(targets){line('Assigned targets',{size:14,bold:true});line(targets);y-=8;}
  for(const meal of plan.meals){if(y<160)next();line(meal.name,{size:15,bold:true});if(meal.timing&&!meal.notes?.coach)line('Coach note: Timing: '+meal.timing,{size:9});for(const [author,note]of Object.entries(meal.notes||{}))if(note)line((author==='coach'?'Coach note: ':'Client note: ')+note,{size:9});line(macros([meal]),{size:9});
   for(const original of meal.ingredients){const ingredient=selectedIngredient(original);line(foodName(ingredient.food,plan.language)+' · '+ingredient.quantity+' '+ingredient.unit+massLabel(ingredient)+(ingredient.food.state?' · '+ingredient.food.state:''));line(macros([{ingredients:[ingredient]}]),{size:8});for(const [author,note]of Object.entries(original.notes||{}))if(note)line((author==='coach'?'Coach note: ':'Client note: ')+note,{size:9});for(const swap of original.swaps||[])line('Permitted alternative: '+foodName(swap.food,plan.language)+' · '+swap.quantity+' '+swap.unit+massLabel(swap),{size:8});}
   if(meal.instructions){y-=4;line('Cooking instructions',{size:11,bold:true});line(meal.instructions);}y-=14;
  }
  if(plan.supplementItems?.length){line('Supplements',{size:14,bold:true});for(const item of plan.supplementItems){line((item.name||item.food.name)+' · prescribed '+item.prescribedQuantity+' '+item.prescribedUnit+(item.timing?' · '+item.timing:''),{size:10});if(item.taken)line('Taken: '+item.quantity+' '+item.unit,{size:9});if(item.instructions)line(item.instructions,{size:9});}y-=10;}
  if(plan.supplements){line('Supplements',{size:14,bold:true});line(plan.supplements);y-=10;}
  line('Daily planned nutrition',{size:14,bold:true});const totals=nutrition(plan.meals);for(const key of ['kcal','protein','carbs','fat','fibre',...plan.displayNutrients])line(NUTRIENTS[key].label+': '+nutrientText(totals[key])+' '+NUTRIENTS[key].unit);
  y-=8;line('Missing values remain unknown; partial totals are labelled. Anses. 2025. Ciqual French food composition table. https://doi.org/10.57745/RDMHWY. Per 100 g edible portion; energy EU 1169/2011; protein N × 6.25.',{size:8});
 }else{
  for(const routine of plan.routines){if(y<180)next();line(routine.name,{size:16,bold:true});if(routine.notes?.coach||routine.instructions)line(routine.notes?.coach||routine.instructions);if(routine.notes?.client)line('Client notes: '+routine.notes.client);if(routine.restSeconds!=null)line('Default rest: '+routine.restSeconds+' s',{size:9});
   for(const exercise of routine.exercises){y-=8;line(exercise.name,{size:12,bold:true});if(exercise.group)line('Superset / circuit: '+exercise.group,{size:9});if(exercise.notes?.coach)line('Coach notes: '+exercise.notes.coach);if(exercise.notes?.client)line('Client notes: '+exercise.notes.client);
    for(const [index,set]of (exercise.setRows||[]).entries())line((index+1)+' · '+set.type+' · '+[set.weightKg!=null?set.weightKg+' kg':null,set.assistanceKg!=null?set.assistanceKg+' kg assistance':null,set.reps!=null?set.reps+' reps':null,set.seconds!=null?set.seconds+' s':null,set.distanceM!=null?set.distanceM+' m':null].filter(Boolean).join(' · '));
    if(exercise.restSeconds!=null)line('Rest: '+exercise.restSeconds+' s',{size:9});if(exercise.alternatives?.length)line('Approved alternatives: '+exercise.alternatives.map(row=>row.name).join(' · '),{size:9});}y-=15;
  }

 }
 for(const [key,value]of Object.entries(plan.guides||{}))if(value){y-=10;line(key==='startHere'?'Home instructions':key,{size:13,bold:true});line(value);}
 if(plan.kind==='nutrition'){next();line('Shopping list',{size:21,bold:true});line('One day · consolidated ingredient quantities',{size:10});y-=12;for(const item of shoppingList([{meals:plan.meals,supplementEntries:(plan.supplementItems||[]).map(row=>({...row,taken:true}))}]))line(foodName(item.food,plan.language)+' · '+(item.grams===null?item.quantity+' '+item.unit:Number(item.grams.toFixed(2))+' g')+(item.food.state?' · '+item.food.state:''));}
 const pages=doc.getPages();pages.forEach((p,i)=>p.drawText((i+1)+' / '+pages.length,{x:520,y:28,size:8,font}));doc.setTitle(plan.title);doc.setAuthor(version.author);return doc.save();
}
