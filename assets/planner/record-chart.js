import {nutritionText as _mgText} from './nutrition/locale.js';
import {checkinText as ct} from '../check-in/locale.js';
import {daysBetween} from '../coaching/billing-rules.js';
// Shared Home / Check-ins chart: date-proportional positions and gaps for missing days.
export function recordChart(points,{start,end,label=ct(_mgText("Recorded values")),compact=false}={}){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),add=(tag,attrs,text)=>{const node=document.createElementNS(ns,tag);for(const [key,value]of Object.entries(attrs))node.setAttribute(key,value);if(text!==undefined)node.textContent=text;svg.append(node);return node;};
 points=points.filter(row=>Number.isFinite(row.value)).sort((a,b)=>a.date.localeCompare(b.date));
 svg.setAttribute('viewBox',compact?'0 0 320 66':'0 0 340 142');svg.setAttribute('class',compact?'home-weight-chart':'checkin-record-chart');svg.setAttribute('role','img');svg.setAttribute('aria-label',label);
 if(!points.length){add('text',{x:170,y:65,'text-anchor':'middle',class:'chart-empty'},ct(_mgText("Not enough comparable data")));return svg;}
 start||=points[0].date;end||=points.at(-1).date;
 const values=points.map(row=>row.value),low=Math.min(...values),high=Math.max(...values),spread=high-low||Math.max(Math.abs(low)*.01,.5),step=10**Math.floor(Math.log10(spread/4)),min=Math.floor((low-spread*.12)/step)*step,max=Math.ceil((high+spread*.12)/step)*step,x0=compact?8:35,x1=compact?312:331,y0=compact?10:12,y1=compact?54:112;
 const position=row=>[x0+Math.max(0,daysBetween(start,row.date))/Math.max(1,daysBetween(start,end))*(x1-x0),y1-(row.value-min)/(max-min||1)*(y1-y0)];
 if(!compact){for(let i=0;i<5;i++){const value=min+(max-min)*i/4,y=y1-(y1-y0)*i/4;add('line',{x1:x0,y1:y,x2:x1,y2:y,class:'chart-grid'});add('text',{x:x0-7,y:y+3,'text-anchor':'end',class:'chart-label'},Number(value.toFixed(2)).toString());}
  for(const [date,anchor]of [[start,'start'],[new Date((Date.parse(start+'T12:00Z')+Date.parse(end+'T12:00Z'))/2).toISOString().slice(0,10),'middle'],[end,'end']])add('text',{x:position({date,value:min})[0],y:136,'text-anchor':anchor,class:'chart-label'},new Date(date+'T12:00Z').toLocaleDateString(document.documentElement.lang||'en',{day:'numeric',month:'short',timeZone:'UTC'}));
 }
 let segment=[];const flush=()=>{if(segment.length>1)add('polyline',{points:segment.map(row=>position(row).join(',')).join(' '),class:'chart-series'});segment=[];};
 for(const [i,row]of points.entries()){if(i&&daysBetween(points[i-1].date,row.date)>1&&!compact)flush();segment.push(row);const [x,y]=position(row),dot=add('circle',{cx:x,cy:y,r:compact?2:2.5,class:'chart-point'}),title=document.createElementNS(ns,'title');title.textContent=row.date+': '+Number(row.value.toFixed(2));dot.append(title);}flush();return svg;
}
