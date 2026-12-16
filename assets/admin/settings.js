import {programmeSettings} from './referrals.js';
import {el as e,button,paragraph as p,dateTime} from '../coaching/ui.js';
import {unavailable} from './workspace.js';
import {businessDefaults,archiveVerification} from './workspace-tools.js';
import {designOnly,preservedExtras} from './capabilities.js';
import {simpleTable} from './records.js';

export async function renderWorkspaceSettings(ctx){
 const root=ctx.content,tabs=e('div',{class:'segment'}),body=e('div',{class:'workspace-settings-body'});let selected=ctx.workspaceState.settingsTab||'General';root.append(e('div',{class:'heading'},e('h1',{},'Settings')),button('Referral programme',async()=>programmeSettings(ctx,(await ctx.api('admin/referrals/dashboard')).settings)),tabs,body);
 async function draw(){ctx.workspaceState.settingsTab=selected;tabs.replaceChildren();for(const label of ['General','Appearance','Services & diagnostics','Design availability']){const b=button(label,()=>{selected=label;void draw();});b.setAttribute('aria-pressed',String(selected===label));tabs.append(b);}body.replaceChildren();
  if(selected==='Appearance'){
   const themes=e('div',{class:'theme-choices'});for(const theme of ['Black','Dark','Light','System']){const b=button(theme,()=>{applyAdminAppearance(theme.toLowerCase());void draw();});b.setAttribute('aria-pressed',String(document.body.dataset.workspaceTheme===theme.toLowerCase()));themes.append(b);}body.append(e('section',{class:'panel panelbody'},e('h2',{},'Workspace appearance'),p('Saved for this browser.','muted'),themes));return;
  }
  if(selected==='Design availability'){
   body.append(e('h2',{},'Design controls awaiting support'),simpleTable(['Area','Control','Current limit'],designOnly.map(row=>[row.area,row.label,row.reason])),e('h2',{class:'spaced'},'Existing tools preserved'),simpleTable(['Location','Tools'],preservedExtras));return;
  }
  if(selected==='General'){body.append(e('section',{class:'panel panelbody'},e('h2',{},'Administrator'),p('Signed in: '+ctx.status.owner),p('Authentication: '+(ctx.configuration.adminAuth?.accessEnabled?'Cloudflare Access passkey':'Administrator password')),p('Automatic sign out: 10 minutes of inactivity')),businessDefaults(ctx));return;}
  body.append(e('section',{class:'panel panelbody'},e('h2',{},'Connected services'),p('Stripe environment: '+(ctx.billing.mode==='live'?'Live':'Test')),p('WhatsApp: '+(ctx.status.whatsappReady?'Automatic API delivery':'Manual through WhatsApp Business')),p('Last payment reconciliation: '+dateTime(ctx.billing.lastReconciledAt)),...(ctx.status.missing?.length?[p('Setup required: '+ctx.status.missing.join(', '),'status-danger')]:[p('Onboarding service settings are available.','status-success')]),...(ctx.status.securityDiagnostic?[p('Last security-check issue: '+ctx.status.securityDiagnostic.code+' · '+dateTime(ctx.status.securityDiagnostic.at)+' · Reference '+ctx.status.securityDiagnostic.reference,'status-danger')]:[]),button('Reconcile Stripe now',()=>ctx.mutate('admin/billing/reconcile',{},'Stripe reconciliation completed.').catch(()=>{}))));
  const diagnostics=e('section',{class:'panel panelbody'},e('h2',{},'App synchronization reports'));body.append(diagnostics);try{const data=await ctx.api('admin/plans/sync-diagnostics',{});if(!data.syncDiagnostics.length)diagnostics.append(p('No synchronization reports.','muted'));for(const row of data.syncDiagnostics)diagnostics.append(e('div',{class:'listrow'},e('div',{},e('strong',{},row.name),p(dateTime(row.created_at)+' · '+row.detail.operation+' · '+row.detail.code+' · Reference '+row.detail.correlationId,'muted')),button('Open client',()=>ctx.go({view:'client',id:row.client_id,tab:'plans',planTab:'portal'}))));}catch(error){diagnostics.append(p(error.message,'notice error'));}body.append(archiveVerification(ctx));
 }
 await draw();
}
export function applyAdminAppearance(theme){
 const choice=['black','dark','light','system'].includes(theme)?theme:'black';document.body.dataset.workspaceTheme=choice;const actual=choice==='system'?(matchMedia('(prefers-color-scheme:light)').matches?'light':'dark'):choice==='black'?'dark':choice;document.documentElement.dataset.theme=actual;document.documentElement.style.colorScheme=actual;try{localStorage.setItem('mg_admin_appearance',choice);}catch{}
}
