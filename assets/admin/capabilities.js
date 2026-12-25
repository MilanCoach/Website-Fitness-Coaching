import {adminText as _mgText, adminFormat as _mgFormat} from './text.js';
// The design contains aspirational controls. Never simulate a successful write.
export const designOnly = [
 {id:'messages',area:'Work desk',get label(){return _mgText("Send a general coaching message");},reason:'Deferred. Use the existing WhatsApp tools.'},
 {id:'shared-exercises',area:'Plan library',get label(){return _mgText("Shared custom-exercise catalogue");},reason:'Deferred. Custom exercises remain available in each client’s training editor.'}
];

export const preservedExtras = [
 ['App access / Documents','Manual WhatsApp verification links, passkey setup codes and document download codes'],
 ['Check-ins / Work desk','Manual WhatsApp preparation and explicit Mark as sent'],
 ['Onboarding / First conversations','Independent name/email checks, number verification and contact-outcome gates'],
 ['App access','Email and manual setup/recovery invitations, including private link copying'],
 ['Billing / Client account','Payment-update link revocation and retries of unfinished confirmed operations'],
 ['Billing / Export month','Accounting ZIP with optional invoice PDFs']
];
