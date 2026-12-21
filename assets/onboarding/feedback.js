import {getLanguage,setLanguage} from '../i18n/core.js';
import {installOnboardingI18n,onboardingText as t} from './i18n.js';
setLanguage(getLanguage(),{notify:false});
installOnboardingI18n(document.body);
import {el as e,button,paragraph as p} from '../coaching/ui.js';
const root=document.querySelector('#feedback'),token=new URLSearchParams(location.hash.slice(1)).get('feedback');
const api=async(action,body={})=>{const r=await fetch('/api/onboarding/feedback/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,language:getLanguage(),...body})});const value=await r.json();if(!r.ok)throw new Error(value.error?.message||value.message||'This feedback link is unavailable.');return value;};
async function start(){
 try{
  const state=await api('view');root.replaceChildren(e('h1',{},'How was coaching for you?'));
  const thanks=()=>root.replaceChildren(e('h1',{},'Thank you for taking the time.'),p('Your feedback has reached me.'));
  if(state.submitted){thanks();return;}
  const form=e('form'),ratings=e('div',{class:'feedback-rating',role:'group','aria-label':'Coaching experience rating'});let rating=null;
  for(let n=1;n<=5;n++){const b=button(String(n),()=>{rating=n;for(const choice of ratings.children)choice.setAttribute('aria-pressed',String(choice===b));},'button secondary');b.setAttribute('aria-label',t(n+' out of 5'));b.setAttribute('aria-pressed','false');ratings.append(b);}
  const message=e('textarea',{id:'feedback-message',rows:5,maxlength:4000}),reason=e('textarea',{id:'feedback-reason',rows:3,maxlength:4000}),error=p('','notice error');error.hidden=true;
  form.append(p('I’d like to hear how it was for you.'),ratings,e('div',{class:'feedback-rating-labels field-note'},e('span',{},'Not good'),e('span',{},'Very good')),e('div',{class:'field'},e('label',{for:'feedback-message'},'What would you like me to know?'),message));
  if(state.askLeavingReason)form.append(e('div',{class:'field'},e('label',{for:'feedback-reason'},'Why have you decided to stop?'),reason));
  const submit=e('button',{type:'submit',class:'button button-primary'},'Send feedback');form.append(error,submit);root.append(form);
  form.addEventListener('submit',async event=>{event.preventDefault();if(!rating&&!message.value.trim()&&!reason.value.trim()){error.textContent='Add a rating or a message before sending.';error.hidden=false;return;}submit.disabled=true;error.hidden=true;try{await api('submit',{rating,message:message.value,reason:reason.value});thanks();}catch(value){error.textContent=value.message;error.hidden=false;submit.disabled=false;}});
 }catch(error){root.replaceChildren(e('h1',{},'Feedback link unavailable'),p(error.message),p('You can reply to the email instead.'));}
}
start();
