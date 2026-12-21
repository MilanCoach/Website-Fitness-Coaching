import {languageHref} from '../i18n/core.js';
export async function startWhatsAppVerification({app,api,token}) {
  const section=document.createElement('section');section.className='opening';
  const heading=document.createElement('h1');heading.textContent='Confirm your WhatsApp number';
  const note=document.createElement('p');note.setAttribute('role','status');note.textContent='Opening your verification link…';
  const button=document.createElement('button');button.type='button';button.className='button';button.textContent='Confirm my number';button.hidden=true;
  section.append(heading,note,button);app.replaceChildren(section);
  try{
    const context=await api('whatsapp-verification-context',{token});
    note.textContent=context.verified?'Your WhatsApp number is already verified. You can return to your passkey setup email.':'Confirm that '+context.phoneHint+' is your WhatsApp number.';
    button.hidden=context.verified;
  }catch(error){note.textContent=error.message;return;}
  button.addEventListener('click',async()=>{
    if(button.disabled)return;button.disabled=true;
    try{await api('whatsapp-verification-confirm',{token});heading.textContent='WhatsApp number verified';note.textContent='You can return to the setup link in your email and request your passkey setup code.';button.hidden=true;history.replaceState(null,'',languageHref('/onboarding/verify-whatsapp'));}
    catch(error){note.textContent=error.message;button.disabled=false;}
  });
}
