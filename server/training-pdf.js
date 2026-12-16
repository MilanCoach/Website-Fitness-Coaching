import {PDFDocument,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {columns,rounded} from '../assets/training/model.js';
export async function makeTrainingPDF(env,entry,clientName,origin){
 const doc=await PDFDocument.create();doc.registerFontkit(fontkit);
 const response=await env.ASSETS.fetch(new Request(new URL('/assets/onboarding/fonts/sans.ttf',origin)));if(!response.ok)throw new Error('Training PDF font unavailable');
 const font=await doc.embedFont(await response.arrayBuffer(),{subset:true});let page,y;
 const next=()=>{page=doc.addPage([595.28,841.89]);y=790;};next();
 const line=(value,size=10)=>{for(const paragraph of String(value||'').split('\n')){let buffer='';for(const character of paragraph){if(font.widthOfTextAtSize(buffer+character,size)>490){if(y<55)next();page.drawText(buffer,{x:48,y,size,font,color:rgb(.1,.1,.1)});y-=size+5;buffer='';}buffer+=character;}if(y<55)next();if(buffer)page.drawText(buffer,{x:48,y,size,font,color:rgb(.1,.1,.1)});y-=size+5;}};
 const notes=value=>{for(const [author,note]of Object.entries(value||{}))if(note)line((author==='coach'?'Coach notes: ':'Your notes: ')+note,9);};
 const snapshot=entry.template;line('MG COACHING',11);line(snapshot.name,23);line(clientName+' · '+(entry.kind==='coach'?'Coach template · '+entry.programme+' · programme v'+entry.sequence:'Personal template'),9);if(entry.templateVersion)line('Template version: '+entry.templateVersion,8);line(new Date(entry.publishedAt||Date.now()).toISOString().slice(0,10),9);y-=12;notes(snapshot.notes);if(snapshot.restSeconds!=null)line('Default rest: '+snapshot.restSeconds+' s',9);
 for(const [index,exercise]of snapshot.exercises.entries()){
  if(y<170)next();line((index+1)+'. '+exercise.name,14);if(exercise.rir!=null)line('Target RIR: '+exercise.rir,9);if(exercise.group)line('Superset / circuit: '+exercise.group,9);notes(exercise.notes);
  for(const [number,set]of exercise.setRows.entries())line((number+1)+' · '+set.type+' · '+columns(exercise.type).map(key=>({weightKg:'Weight',assistanceKg:'Assistance',reps:'Reps',seconds:'Time',distanceM:'Distance'}[key])+': '+(set[key]==null?'—':rounded(set[key]))+' '+({weightKg:'kg',assistanceKg:'kg',reps:'',seconds:'s',distanceM:'m'}[key])).join(' · '),10);
  if(exercise.restSeconds!=null)line('Rest: '+exercise.restSeconds+' s',9);if(exercise.alternatives.length)line('Approved alternatives: '+exercise.alternatives.map(row=>row.name).join(' · '),9);y-=14;
 }
 doc.getPages().forEach((page,index)=>page.drawText((index+1)+' / '+doc.getPageCount(),{x:520,y:28,size:8,font}));doc.setTitle(snapshot.name);doc.setAuthor('MG Coaching');return doc.save();
}
