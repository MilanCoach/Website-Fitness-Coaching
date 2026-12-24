import {el as e,button,paragraph as p} from '../coaching/ui.js';
import {prepareDocumentHost,loadDocumentStyle} from './document-chrome.js';
export async function renderConfirmation({app,result,download,onError,payment}){
 prepareDocumentHost(app,'confirmation');await loadDocumentStyle('/assets/onboarding/confirmation.css');document.querySelector('link[href="/assets/onboarding/confirmation.css"]').disabled=false;
 const contract=result.kind==='contract',complete=String(result.contractState||'').startsWith('complete'),main=e('main',{class:'mg-confirmation'}),mark=e('div',{class:'confirmation-mark','aria-hidden':'true'},'✓'),error=e('p',{class:'confirmation-error',role:'alert',hidden:true});
 main.append(mark,e('h1',{},contract?'Thank you for your trust.':'Thank you.'),p(contract?(complete?'Your contract is ready.':'Your proposal has been sent.'):'Your answers have been sent.','confirmation-intro'));
 if(contract){
  const copy=button('Download my copy',async()=>{copy.disabled=true;error.hidden=true;try{await download();}catch(value){error.textContent=value.message;error.hidden=false;onError?.(value);}finally{copy.disabled=false;}},'confirmation-download');
  main.append(copy);if(!complete)main.append(p('I’ll just check that everything has been filled in. It usually takes about a day. I’ll message you as soon as it’s done.','confirmation-description'));
 }
 if(contract&&complete&&result.paymentRoute==='stripe'&&result.paymentToken&&!result.paymentExemption?.blocked&&payment)main.append(button('Open payment setup',payment,'confirmation-payment'));
 main.append(p('You may close this window now.','confirmation-close'),error);app.replaceChildren(main);window.scrollTo(0,0);
}
