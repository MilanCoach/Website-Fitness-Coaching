import {el as e,button,paragraph as p} from '../coaching/ui.js';

export function referralEntry({saved=false,confirmed=false,apply,onChange=()=>{}}){
 const root=e('section',{class:'intake-referral','aria-label':'Referral'}),status=p(saved?'✓ Referral saved':'','referral-saved');
 const disclosure=e('details',{},e('summary',{},saved?'Use a different referral code':'Have a referral code?'));
 const code=e('input',{type:'text',name:'referralCode',autocomplete:'off',autocapitalize:'characters',spellcheck:'false',maxlength:32,placeholder:'MG-XXXX-XXXX-XXXX','aria-label':'Referral code'});
 const error=p('','referral-error');error.setAttribute('role','alert');
 const request=button('Apply',async()=>{if(!code.value.trim()){error.textContent='Enter a referral code.';code.focus();return;}request.disabled=true;error.textContent='';try{const result=await apply(code.value);status.textContent='✓ Referral saved';disclosure.open=false;disclosure.querySelector('summary').textContent='Use a different referral code';onChange(result);}catch(problem){error.textContent=problem.message||'This code could not be saved.';}finally{request.disabled=false;}});
 code.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();request.click();}});
 disclosure.append(e('div',{class:'referral-code-row'},code,request),error);
 root.append(status);if(!confirmed)root.append(disclosure);return root;
}

export function referralShare(personal){
 if(!personal)return null;
 const root=e('details',{class:'questionnaire-referral'}),status=p('','field-note');status.setAttribute('role','status');
 const share=button('Refer someone',async()=>{
  const data={title:'Milan Grubor Coaching',text:'Personal training and nutrition coaching. Use my referral link for €25 coaching credit each when eligible.',url:personal.url};
  try{if(navigator.share){await navigator.share(data);status.textContent='';}else{await navigator.clipboard.writeText(personal.url);status.textContent='Referral link copied.';}}catch(error){if(error.name==='AbortError')return;input.hidden=false;input.focus();input.select();status.textContent='Copy your link below.';}
 });
 const input=e('input',{readonly:true,value:personal.url,hidden:true,'aria-label':'Your personal referral link'});
 root.append(e('summary',{},'Do you want to refer someone?'),p('Share your personal link now. You can also find it under Referrals in the app. Eligible referrals give you both €25 coaching credit.','field-note'),share,e('span',{class:'referral-personal-code'},personal.code),input,status);return root;
}
