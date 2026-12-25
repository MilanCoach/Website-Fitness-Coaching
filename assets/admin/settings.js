import {adminText as _mgText, adminFormat as _mgFormat} from './text.js';
import {adminText as _mgAdminText} from './text.js';
import {getLanguage,setLanguage,LANGUAGES} from '../i18n/core.js';
import {adminText as t} from './text.js';
import {programmeSettings} from './referrals.js';
import {el as e,button,paragraph as p,dateTime} from '../coaching/ui.js';
import {unavailable} from './workspace.js';
import {businessDefaults,archiveVerification} from './workspace-tools.js';
import {designOnly,preservedExtras} from './capabilities.js';
import {simpleTable} from './records.js';

export async function renderWorkspaceSettings(ctx){
 const root=ctx.content,tabs=e('div',{class:'segment'}),body=e('div',{class:'workspace-settings-body'});let selected=ctx.workspaceState.settingsTab||'General';root.append(e('div',{class:'heading'},e('h1',{},t('Settings'))),button(t('Referral programme'),async()=>programmeSettings(ctx,(await ctx.api('admin/referrals/dashboard')).settings)),tabs,body);
 async function draw(){root.querySelector('h1').textContent=t('Settings');root.querySelector(':scope > button').textContent=t('Referral programme');ctx.workspaceState.settingsTab=selected;tabs.replaceChildren();for(const label of ['General','Appearance','Services & diagnostics',_mgText("Design availability")]){const b=button(t(label),()=>{selected=label;void draw();});b.setAttribute('aria-pressed',String(selected===label));tabs.append(b);}body.replaceChildren();
  if(selected==='Appearance'){
   const themes=e('div',{class:'theme-choices'});for(const theme of ['Black','Dark','Light','System']){const b=button(t(theme),()=>{applyAdminAppearance(theme.toLowerCase());void draw();});b.setAttribute('aria-pressed',String(document.body.dataset.workspaceTheme===theme.toLowerCase()));themes.append(b);}body.append(e('section',{class:'panel panelbody'},e('h2',{},t('Workspace appearance')),p(t('Saved for this browser.'),'muted'),themes));return;
  }
  if(selected==='Design availability'){
   body.append(e('h2',{},t('Design controls awaiting support')),simpleTable(['Area','Control',_mgText("Current limit")].map(label=>t(label)),designOnly.map(row=>[t(row.area),row.label,t(row.reason)])),e('h2',{class:'spaced'},t('Existing tools preserved')),simpleTable(['Location','Tools'].map(label=>t(label)),preservedExtras.map(row=>row.map(cell=>t(cell)))));return;
  }
  if(selected==='General'){const language=e('select',{'aria-label':t('Interface language')},...LANGUAGES.map(([value,label])=>e('option',{value},label)));language.value=getLanguage();language.addEventListener('change',()=>{setLanguage(language.value);void draw().catch(ctx.error);});body.append(e('section',{class:'panel panelbody'},e('h2',{},t('Language')),e('label',{class:'field'},e('span',{},t('Interface language')),language),p(t('Food names follow your interface language.'),'muted')));body.append(e('section',{class:'panel panelbody'},e('h2',{},t('Administrator')),p(_mgFormat("Signed in: {value1}", {value1: ctx.status.owner})),p(_mgFormat("Authentication: {value1}", {value1: ctx.configuration.adminAuth?.accessEnabled?_mgText("Cloudflare Access passkey"):_mgText("Administrator password")})),p(t('Automatic sign out: 10 minutes of inactivity'))),businessDefaults(ctx));return;}
  body.append(e('section',{class:'panel panelbody'},e('h2',{},t('Connected services')),p(_mgFormat("Stripe environment: {value1}", {value1: ctx.billing.mode==='live'?'Live':'Test'})),p(_mgFormat("WhatsApp: {value1}", {value1: ctx.status.whatsappReady?_mgText("Automatic API delivery"):_mgText("Manual through WhatsApp Business")})),p(_mgFormat("Last payment reconciliation: {value1}", {value1: dateTime(ctx.billing.lastReconciledAt)})),...(ctx.status.missing?.length?[p(_mgFormat("Setup required: {value1}", {value1: ctx.status.missing.join(', ')}),'status-danger')]:[p(_mgAdminText('Onboarding service settings are available.'),'status-success')]),...(ctx.status.securityDiagnostic?[p(_mgFormat("Last security-check issue: {value1} · {value2} · Reference {value3}", {value1: ctx.status.securityDiagnostic.code, value2: dateTime(ctx.status.securityDiagnostic.at), value3: ctx.status.securityDiagnostic.reference}),'status-danger')]:[]),button(t('Reconcile Stripe now'),()=>ctx.mutate('admin/billing/reconcile',{},_mgText("Stripe reconciliation completed.")).catch(()=>{}))));
  const diagnostics=e('section',{class:'panel panelbody'},e('h2',{},t('App synchronization reports')));body.append(diagnostics);try{const data=await ctx.api('admin/plans/sync-diagnostics',{});if(!data.syncDiagnostics.length)diagnostics.append(p(t('No synchronization reports.'),'muted'));for(const row of data.syncDiagnostics)diagnostics.append(e('div',{class:'listrow'},e('div',{},e('strong',{},row.name),p(_mgFormat("{value1} · {value2} · {value3} · Reference {value4}", {value1: dateTime(row.created_at), value2: row.detail.operation, value3: row.detail.code, value4: row.detail.correlationId}),'muted')),button(t('Open client'),()=>ctx.go({view:'client',id:row.client_id,tab:'plans',planTab:'portal'}))));}catch(error){diagnostics.append(p(error.message,'notice error'));}body.append(archiveVerification(ctx));
 }
 await draw();
}
export function applyAdminAppearance(theme){
 const choice=['black','dark','light','system'].includes(theme)?theme:'black';document.body.dataset.workspaceTheme=choice;const actual=choice==='system'?(matchMedia('(prefers-color-scheme:light)').matches?'light':'dark'):choice==='black'?'dark':choice;document.documentElement.dataset.theme=actual;document.documentElement.style.colorScheme=actual;try{localStorage.setItem('mg_admin_appearance',choice);}catch{}
}
