// Keep the stored value in ISO format while letting every browser edit a full
// date without native segmented-input resets during draft refreshes.
export function dateOfBirthControl(input,bounds){
 const visible=document.createElement('input');visible.type='text';visible.id=input.id+'-display';visible.required=true;visible.autocomplete='bday';visible.inputMode='numeric';visible.placeholder='DD/MM/YYYY';visible.setAttribute('aria-label','Date of birth');
 const format=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)?value.slice(8)+'/'+value.slice(5,7)+'/'+value.slice(0,4):value;
 visible.value=format(input.value);input.type='hidden';input.required=false;input.before(visible);document.querySelector('label[for="'+input.id+'"]')?.setAttribute('for',visible.id);
 const update=()=>{
  const raw=visible.value.trim(),match=/^(\d{2})[/.\-](\d{2})[/.\-](\d{4})$/.exec(raw)||/^(\d{2})(\d{2})(\d{4})$/.exec(raw);
  const iso=match?match[3]+'-'+match[2]+'-'+match[1]:/^\d{4}-\d{2}-\d{2}$/.test(raw)?raw:'';
  const date=new Date(iso+'T12:00:00Z'),valid=Number.isFinite(+date)&&date.toISOString().slice(0,10)===iso;
  input.value=valid?iso:'';visible.setCustomValidity(!raw?'':!valid?'Enter a valid date as DD/MM/YYYY.':iso<bounds.min||iso>bounds.max?'Enter a date of birth between '+format(bounds.min)+' and '+format(bounds.max)+'.':'');
 };
 visible.addEventListener('input',update);visible.addEventListener('change',()=>{update();if(input.value)visible.value=format(input.value);});update();return visible;
}
