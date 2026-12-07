import {el as e,button} from './ui.js';
const stamp=(year,month,day=1)=>String(year).padStart(4,'0')+'-'+String(month+1).padStart(2,'0')+'-'+String(day).padStart(2,'0');
export function calendarControl(input){
 const control=e('div',{class:'date-control'}),toggle=button('▦',open,'calendar-toggle');toggle.setAttribute('aria-label','Open calendar for '+(input.getAttribute('aria-label')||input.name||'date'));control.append(input,toggle);
 function open(){
  if(input.disabled||input.readOnly)return;const monthly=input.type==='month',fallback=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'}),initial=/^\d{4}-\d{2}/.test(input.value)?input.value:fallback;let [year,month]=initial.split('-').map(Number),selected=input.value;month--;
  const box=e('dialog',{class:'document-dialog calendar-dialog'}),title=e('h2',{},monthly?'Choose month':'Choose date'),grid=e('div',{class:'calendar-grid'}),yearInput=e('select',{'aria-label':'Calendar year'}),monthName=e('span',{class:'calendar-month'}),minYear=Number(input.min?.slice(0,4))||1900,maxYear=Number(input.max?.slice(0,4))||new Date().getFullYear()+20;year=Math.min(maxYear,Math.max(minYear,year));
  for(let value=minYear;value<=maxYear;value++)yearInput.append(e('option',{value},value));
  const allowed=value=>(!input.min||value>=input.min)&&(!input.max||value<=input.max),previous=button('‹',()=>move(-1),'calendar-arrow'),next=button('›',()=>move(1),'calendar-arrow');previous.setAttribute('aria-label','Previous month');next.setAttribute('aria-label','Next month');
  const choose=button('Select',()=>{if(!selected||!allowed(selected))return;input.value=selected;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));box.close();},''),cancel=button('Return',()=>box.close()),selection=e('p',{class:'calendar-selection','aria-live':'polite'});
  function move(change){month+=change;if(month<0){month=11;year--;}if(month>11){month=0;year++;}render();}
  function render(){
   yearInput.value=String(year);monthName.textContent=new Intl.DateTimeFormat('en-GB',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(year,month,1)));grid.replaceChildren();grid.classList.toggle('calendar-month-grid',monthly);
   previous.disabled=monthly||stamp(year,month).slice(0,7)<=(input.min?.slice(0,7)||'1900-01');next.disabled=monthly||stamp(year,month).slice(0,7)>=(input.max?.slice(0,7)||maxYear+'-12');
   if(monthly){for(let value=0;value<12;value++){const date=stamp(year,value).slice(0,7),day=button(new Intl.DateTimeFormat('en-GB',{month:'short',timeZone:'UTC'}).format(new Date(Date.UTC(year,value,1))),()=>{selected=date;render();},'calendar-day');day.disabled=!allowed(date);day.setAttribute('aria-pressed',String(selected===date));grid.append(day);}}
   else{for(const day of ['Mo','Tu','We','Th','Fr','Sa','Su'])grid.append(e('span',{class:'calendar-weekday'},day));const offset=(new Date(Date.UTC(year,month,1)).getUTCDay()+6)%7;for(let value=0;value<offset;value++)grid.append(e('span'));for(let value=1;value<=new Date(Date.UTC(year,month+1,0)).getUTCDate();value++){const date=stamp(year,month,value),day=button(String(value),()=>{selected=date;render();},'calendar-day');day.disabled=!allowed(date);day.setAttribute('aria-pressed',String(selected===date));day.setAttribute('aria-label',date);grid.append(day);}}
   choose.disabled=!selected||!allowed(selected);selection.textContent=selected||'Choose a date, then select to confirm.';
  }
  yearInput.addEventListener('change',()=>{year=Number(yearInput.value);render();});box.append(title,e('div',{class:'calendar-navigation'},previous,monthName,yearInput,next),grid,selection,e('div',{class:'dialog-actions'},cancel,choose));document.body.append(box);box.addEventListener('close',()=>{box.remove();toggle.focus();},{once:true});box.addEventListener('click',event=>{if(event.target===box)box.close();});render();box.showModal();cancel.focus();
 }
 return control;
}
