import {onboardingText as t} from '../onboarding/i18n.js';
import {el as e,paragraph as p} from './ui.js';
import {contractText} from '../onboarding/text.js';
export async function startTerms({app,api}){
 const {snapshot}=await api('public-terms');document.title='Terms and Conditions | Milan Grubor Coaching';const paper=e('article',{class:'paper public-terms'});app.replaceChildren(e('div',{class:'opening'},e('h1',{},'Terms and Conditions'),p('Your agreed price and accepted contract version are recorded in your completed coaching contract.','lead')),paper);
 paper.before(p(t('Contract terms are currently in English.'),'field-note'));
 paper.append(e('section',{class:'document-section'},e('h2',{},'Milan Grubor Coaching'),p('Igor Grubor, sole trader'),p([snapshot.provider.street,snapshot.provider.postcodeCity,'Germany'].join(', ')),p(snapshot.provider.email+' · '+snapshot.provider.phone)));
 for(const section of snapshot.sections.filter(section=>!['What you need to know','Purpose of the contract','Terms and conditions','Model withdrawal form'].includes(section.title))){const node=e('section',{class:'document-section'},e('h2',{},section.title));for(const paragraph of section.paragraphs){const text=p(contractText(paragraph,snapshot),'clause');text.lang='en';node.append(text);}paper.append(node);}paper.append(e('section',{class:'document-section'},e('a',{href:'/cancel',class:'button secondary'},'Cancel contract here'),p('To exercise the initial withdrawal right, send an unequivocal statement to the contact address above. The model withdrawal form is included in your completed contract.','field-note')));
}
