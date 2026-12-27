import {clearSessionDrafts} from '../session-drafts.js';
import {adminText as _mgText, adminFormat as _mgFormat} from './text.js';
import {createReadSession,clientReads,adminReads,syncMessage,transientReadError} from '../read-session.js';
import {captureView,restoreView} from '../view-state.js';
import {claimSession} from '../session-owner.js';
import {administratorPath} from './address.js';
import {adminText as _mgAdminText} from './text.js';
import {getLanguage} from '../i18n/core.js';
import {adminText as t} from './text.js';
import {renderReferrals} from './referrals.js';
import {renderReminders} from './reminders.js';
import {mountWorkspace,loadWorkspaceStyles,renderDesk,renderRequestsPage,renderProgrammes} from './workspace.js';
import {createReferences} from './references.js';
import {renderWorkspaceSettings,applyAdminAppearance} from './settings.js';
import {renderInbox} from './inbox.js';
import {previewDocument} from './document-preview.js';
import {renderSavedPlans} from './plans.js';
import {openAdminSession} from './auth.js';
import {el as e,button,paragraph as p,dateTime} from '../coaching/ui.js';
import {icon} from './icons.js';
import {dialog,confirmPanel} from './dialog.js';
import {renderClients,inviteClient} from './clients.js';
import {renderClient} from './client.js';
import {renderCheckins} from './checkins.js';
import {renderPayments} from './payments.js';
const IDLE=600000;
export async function startAdmin({app,api,downloadFile}){
 const transport=api,isRead=action=>adminReads.has(action)||action.startsWith('admin/plans/')&&(clientReads.has(action.slice(12))||['onboarding-note','activity','portal-state','saved-plans','archived-templates'].includes(action.slice(12)));
 const reads=createReadSession({transport,isRead,onStatus:()=>{const notice=app.querySelector('[data-sync-notice]');if(notice){notice.hidden=!reads.failed();notice.textContent=syncMessage(getLanguage());}},onRecovered:()=>{void refresh({renderView:canRedraw()}).then(()=>workspace?.references.navigate(page,{fresh:true}));}});
 api=async(action,body={})=>{let result;try{result=await reads.request(action,body);}catch(error){if(isRead(action)&&transientReadError(error))error.syncReadFailure=true;throw error;}if(!isRead(action)&&!['admin/activity','admin/login','admin/logout'].includes(action))reads.invalidate();return result;};
 document.body.classList.add('management-body','mg-workspace');await loadWorkspaceStyles();document.title=t('Coach workspace')+' | Milan Grubor Coaching';app.setAttribute('aria-live','off');let status,configuration;try{configuration=await fetch('/api/security-config',{cache:'no-store'}).then(response=>response.json());}catch{configuration={adminAuth:{accessEnabled:true}};}
 const monogram=(message='')=>e('div',{class:'admin-monogram-screen',role:'status'},e('span',{class:'monogram','aria-hidden':'true'}),message?p(message):null);
 const loading=()=>monogram();
 app.replaceChildren(loading());
 try{status=await api('admin/status');}catch(error){
  if(transientReadError(error)){status={};}
  else if(configuration.adminAuth?.accessRequired&&!configuration.adminAuth?.accessEnabled){app.replaceChildren(monogram('Administrator passkey setup is required.'));return;}
  else if(configuration.adminAuth?.accessEnabled){
   app.replaceChildren(e('div',{class:'admin-login-screen'},loading()));
   try{let loggedOutAt=0;try{loggedOutAt=Number(sessionStorage.getItem('mg_admin_logged_out_at'))||0;}catch{}status=await openAdminSession(api,{loggedOutAt});try{sessionStorage.removeItem('mg_admin_logged_out_at');}catch{}history.replaceState(null,'','/admin'+location.hash);}catch(value){
    const retry=()=>location.assign('/admin?sign_in='+Date.now()+location.hash);app.replaceChildren(e('div',{class:'admin-login-screen'},e('h1',{},t('Administrator sign in')),p(_mgAdminText('Your Cloudflare session needs to be renewed.')),button(t('Sign in'),retry,'')));return;
   }
  }else{
   const errors=e('p',{class:'notice error',hidden:true,role:'alert'}),password=e('input',{type:'password',required:true,autocomplete:'current-password','aria-label':_mgAdminText('Administrator password'),placeholder:_mgAdminText('Administrator password')}),submit=e('button',{type:'submit',class:'button'},_mgAdminText('Sign in')),login=e('form',{class:'admin-login'},password,submit);app.replaceChildren(e('div',{class:'admin-login-screen'},e('h1',{},t('Administrator sign in')),p(_mgAdminText('Access is restricted to authorised representatives and employees of Milan Grubor Coaching.'),'lead'),login,errors));login.addEventListener('submit',async event=>{event.preventDefault();if(!login.reportValidity())return;submit.disabled=true;try{await api('admin/login',{password:password.value});password.value='';await startAdmin({app,api,downloadFile});}catch(value){errors.textContent=value.message;errors.hidden=false;submit.disabled=false;}});return;
  }
 }
 app.replaceChildren(monogram(t('Welcome back')));
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches)await new Promise(resolve=>setTimeout(resolve,650));
 let signedIn=true,lastActivity=status.sessionExpiresAt?Date.now()-Math.max(0,IDLE-(status.sessionExpiresAt-status.serverNow)):Date.now(),lastSent=Date.now(),heartbeat=null,interval,refreshInterval,clients=[],applicants=[],checkinData={checkins:[],awaiting:[]},billing={metrics:{},accounts:[],invoices:[]},requests={pauses:[],cancellations:[]},planReviews=[],workspaceRecords={followups:[],snoozes:[]},referralData={reviews:[]},retentionTasks=[],inboxCounts={applications:0,enquiries:0,total:0},refreshPromise=null,lastRefreshAt=0,lastSnapshot='',refreshVersion=0,appliedRefreshVersion=0,page={view:'overview'},generation=0;
 const sessionOwner=claimSession('admin',()=>{signedIn=false;reads.dispose();clearSessionDrafts();generation++;clearInterval(interval);clearInterval(refreshInterval);clearTimeout(heartbeat);workspace?.dispose();clearViews({all:true});for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();app.replaceChildren(e('div',{class:'admin-login-screen'},e('h1',{},_mgText("Signed out")),p(_mgText("Your account was opened in another tab or window."),'session-information'),button(_mgText("Sign in here"),()=>location.reload())));});
 const workspaceState={disposables:new Set()};const viewCache=new Map(),viewStates=new Map(),prefetchedClients=new Set(),lastRoutes=new Map();let workspace,lastClientSection=null;const clearViews=({all=false}={})=>{for(const [key,node]of viewCache){if(!all&&node!==content.firstChild&&node.querySelector('[data-planner-editing=true],textarea'))continue;viewStates.set(key,captureView(node));viewCache.delete(key);}if(all){for(const view of workspaceState.disposables)view.dispose();workspaceState.disposables.clear();viewCache.clear();viewStates.clear();}};
 const shell=e('div',{class:'management-shell'}),sidebar=e('aside',{class:'management-sidebar'}),main=e('div',{class:'management-content'}),flash=e('div',{class:'management-flash',role:'status',hidden:true}),error=e('div',{class:'notice error',role:'alert',hidden:true}),content=e('div',{class:'management-view'}),nav=e('nav',{'aria-label':_mgAdminText('Management navigation')}),session=e('span',{class:'session-countdown','aria-live':'off',title:_mgAdminText('Automatic sign out after ten minutes without activity')});const menu=button(_mgAdminText('Menu'),()=>{const open=shell.dataset.menuOpen!=='true';shell.dataset.menuOpen=String(open);menu.setAttribute('aria-expanded',String(open));},'management-menu-toggle');menu.setAttribute('aria-expanded','false');menu.setAttribute('aria-controls','management-main-nav');nav.id='management-main-nav';sidebar.append(menu,e('a',{href:'/admin#view=overview',class:'management-wordmark',onclick:event=>{event.preventDefault();go({view:'overview'});}},e('span',{class:'monogram','aria-hidden':'true'}),e('span',{},t('Management'))),nav);
 const hashNavigation=()=>go(Object.fromEntries(new URLSearchParams(location.hash.slice(1))),{fromHistory:true});
 const signOut=async(expired=false)=>{if(!signedIn)return;signedIn=false;reads.dispose();clearSessionDrafts();sessionOwner.dispose();try{sessionStorage.setItem('mg_admin_logged_out_at',String(Date.now()));}catch{}generation++;workspace?.dispose();clearViews({all:true});clearInterval(interval);clearInterval(refreshInterval);clearTimeout(heartbeat);for(const dialog of document.querySelectorAll('dialog.admin-dialog'))dialog.close('cancel');for(const type of activityTypes)document.removeEventListener(type,activity);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('focus',focusRefresh);window.removeEventListener('hashchange',hashNavigation);window.removeEventListener('popstate',hashNavigation);clients=[];checkinData={checkins:[],awaiting:[]};billing={};app.replaceChildren(e('div',{class:'admin-login-screen'},e('h1',{},t('Signed out')),p(expired?_mgText("Logged out due to inactivity."):_mgText("You are logged out."),'session-information')));await fetch('/api/onboarding/admin/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(5000)}).catch(()=>{});if(configuration.adminAuth?.accessEnabled&&configuration.adminAuth.logoutUrl)location.replace(configuration.adminAuth.logoutUrl+'?returnTo='+encodeURIComponent(location.origin+'/onboarding/signed-out?reason='+(expired?'inactivity':'logout')));else location.replace('/onboarding/signed-out?reason='+(expired?'inactivity':'logout'));};
 const sendHeartbeat=()=>{heartbeat=null;if(!signedIn)return;lastSent=Date.now();api('admin/activity').catch(value=>{if(value.code==='unauthorised')signOut(true);});};
 const activity=event=>{if(!event.isTrusted||!signedIn)return;if(Date.now()-lastActivity>=IDLE){signOut(true);return;}lastActivity=Date.now();if(Date.now()-lastSent>=15000){clearTimeout(heartbeat);sendHeartbeat();}else if(!heartbeat)heartbeat=setTimeout(sendHeartbeat,15000-(Date.now()-lastSent));};
 const canRedraw=()=>!document.querySelector('[data-planner-editing=true],dialog[open],details[open]')&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName);const focusRefresh=()=>{if(!document.hidden&&signedIn){if(Date.now()-lastActivity>=IDLE){signOut(true);return;}if(Date.now()-lastRefreshAt>=30000)refresh({renderView:canRedraw()});}};const visibility=()=>{if(!document.hidden)focusRefresh();};window.addEventListener('focus',focusRefresh);const activityTypes=['pointerdown','pointermove','keydown','input','wheel','touchstart'];for(const type of activityTypes)document.addEventListener(type,activity,{passive:true});document.addEventListener('visibilitychange',visibility);
 const timer=()=>{const remaining=Math.max(0,IDLE-(Date.now()-lastActivity)),seconds=Math.ceil(remaining/1000);session.textContent=t('Session')+' '+String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');session.classList.toggle('ending',remaining<60000);if(!remaining)signOut(true);};timer();interval=setInterval(timer,1000);
 const syncNotice=e('p',{'data-sync-notice':true,role:'status',class:'notice',hidden:!reads.failed()},syncMessage(getLanguage()));
 const footer=e('div',{class:'management-sidebar-bottom'},session,button(t('Settings'),()=>go({view:'settings'}),'nav-button'),button(t('Sign out'),()=>signOut(),'nav-button'));footer.children[1].prepend(icon('settings'));footer.children[2].prepend(icon('logout'));sidebar.append(footer);main.append(flash,error,syncNotice,content);shell.append(sidebar,main);app.replaceChildren(shell);
 const tell=text=>{flash.textContent=text;flash.hidden=false;setTimeout(()=>{if(flash.textContent===text)flash.hidden=true;},7000);};
 const showError=value=>{if(value?.syncReadFailure)return;error.textContent=value.message;error.hidden=false;error.scrollIntoView({block:'center',behavior:'smooth'});if(value.code==='unauthorised')signOut(true);};
 async function mutate(action,body,message){try{const result=await api(action,body);if(action==='admin/checkins/review'&&workspaceState.checkinDrafts)delete workspaceState.checkinDrafts[body.id];clearViews();if(message)tell(message);await refresh({fresh:true});return result;}catch(value){showError(value);throw value;}}
 async function download(row,file){try{const manifest=await api('admin/manifest',{id:row.id}),entry=file?manifest.files.find(item=>item.id===file):manifest.files.findLast(item=>item.id==='contract-final')||manifest.files.find(item=>item.id==='document');if(!entry)throw new Error(_mgText("This document is unavailable."));await downloadFile('admin/file',{id:row.id,file:entry.id},entry.name,true);}catch(value){showError(value);}}
 const openPlanCopy=async(id,plan)=>{const {draftStore}=await import('../planner/drafts.js'),drafts=draftStore();if(drafts.load(id,plan.kind)){if(!await confirmPanel(_mgText("Replace saved draft?"),p(_mgAdminText('The previous browser draft is retained in draft history.')),_mgText("Replace draft")))return;drafts.backup(id,plan.kind);}const current=await api('admin/plans/bootstrap',{clientId:id});drafts.save(id,plan.kind,plan,current.versions.find(v=>v.kind===plan.kind)?.id||null);const copy=crypto.randomUUID();workspaceState.planCopies??=new Map();workspaceState.planCopies.set(copy,structuredClone(plan));await go({view:'client',id,tab:'plans',kind:plan.kind,copy});};
 const context=()=>({toggleAppearance:()=>applyAdminAppearance(document.documentElement.dataset.theme==='light'?'dark':'light'),openPlanCopy,workspace,workspaceState,api,mutate,clients,applicants,checkinData,billing,requests,planReviews,workspaceRecords,referralData,retentionTasks,inboxCounts,invalidateViews:clearViews,status,configuration,dialog,confirmPanel,go,flash:tell,error:showError,download,preview:row=>previewDocument(context(),row),refresh,content,invite:()=>inviteClient(context())});
 try{applyAdminAppearance(localStorage.getItem('mg_admin_appearance')||'black');}catch{applyAdminAppearance('black');}
 workspace=mountWorkspace({shell,sidebar,main,content,nav,footer,getContext:context,signOut,session});
 workspace.references=createReferences({workspace,getContext:context});const themeMedia=matchMedia('(prefers-color-scheme:light)'),themeChanged=()=>{if(document.body.dataset.workspaceTheme==='system')applyAdminAppearance('system');};themeMedia.addEventListener('change',themeChanged);const disposeWorkspace=workspace.dispose;workspace.dispose=()=>{themeMedia.removeEventListener('change',themeChanged);disposeWorkspace();};
 function redrawNav(){workspace?.redraw();}
 const cacheKey=value=>{const route={...value,interfaceLanguage:getLanguage()};if(route.view==='checkins'){route.tab||='review';if(!route.id&&route.tab!=='awaiting')route.id=checkinData.checkins.find(row=>route.tab==='reviewed'?row.reviewed_at:!row.reviewed_at)?.submission_id;}if(route.view==='client'){route.tab||='overview';if(route.tab==='plans'){route.kind||='nutrition';route.planTab||='editor';}}return new URLSearchParams(Object.entries(route).filter(([,v])=>v!==undefined&&v!==null).sort()).toString();};
 async function render({refreshData=false}={}){
  if(!signedIn)return;const id=++generation;error.hidden=true;redrawNav();
  const target={...page},key=cacheKey(target),cached=viewCache.get(key),viewRoot=cached||e('div',{class:'workspace-page'});
  viewRoot.dataset.routeKey=key;content.replaceChildren(viewRoot);const ctx={...context(),content:viewRoot,onRefresh:callback=>{viewRoot.refreshData=callback;}};
  try{
   if(!cached){
    if(target.view==='inbox')await renderInbox(ctx,target);
    else if(target.view==='plans')await renderSavedPlans(ctx,target);
    else if(target.view==='client')await renderClient(ctx,target);
    else if(target.view==='checkins')await renderCheckins(ctx,target);
    else if(target.view==='clients'||target.view==='onboarding')renderClients(ctx,target);
    else if(target.view==='referrals')await renderReferrals(ctx,target);
    else if(target.view==='reminders')renderReminders(ctx,target);
    else if(target.view==='payments')await renderPayments(ctx,target);
    else if(target.view==='requests')renderRequestsPage(ctx);
    else if(target.view==='programmes')renderProgrammes(ctx);
    else if(target.view==='settings')await renderWorkspaceSettings(ctx);
    else renderDesk(ctx,target);
    viewCache.set(key,viewRoot);restoreView(viewRoot,viewStates.get(key));
   }
   if(cached&&refreshData)await viewRoot.refreshData?.(ctx);
   if(id!==generation)return;
   await workspace.references.navigate(target,{fresh:refreshData});
   if(id===generation)workspace.restoreScroll();
  }catch(value){if(id===generation&&!transientReadError(value))showError(value);}
 }
 async function go(next,{fromHistory=false}={}){
  if(!signedIn)return;shell.dataset.menuOpen='false';menu.setAttribute('aria-expanded','false');
  next={...next};if(!fromHistory&&Object.keys(next).length===1&&lastRoutes.has(next.view))next={...lastRoutes.get(next.view)};if(next.view==='client'&&!next.tab&&lastClientSection)Object.assign(next,lastClientSection);
  if(['applications','applicant'].includes(next.view))next={...next,view:'inbox',tab:'applications'};if(next.view==='client'){next.tab||='overview';if(next.tab==='plans'){next.kind||='nutrition';next.planTab||='editor';}}
  if(cacheKey(next)===cacheKey(page))return;
  if(content.firstChild?.dataset.routeKey)viewCache.set(content.firstChild.dataset.routeKey,content.firstChild);
  page=next;lastRoutes.set(page.view,{...page});if(page.view==='client')lastClientSection={tab:page.tab,kind:page.kind,planTab:page.planTab,trainingTab:page.trainingTab};workspace.remember(page);const params=new URLSearchParams(Object.entries(page).filter(([,value])=>value!==undefined));if(!fromHistory)history.pushState(null,'',administratorPath(location,document)+'#'+params);
  await render();if(page.view==='client'&&page.focus==='whatsapp'){const block=content.querySelector('#access-whatsapp');block?.scrollIntoView?.({block:'center'});block?.focus();}
  if(page.view==='client'&&!prefetchedClients.has(page.id)){prefetchedClients.add(page.id);void Promise.allSettled([api('admin/plans/bootstrap',{clientId:page.id}),api('admin/plans/training-state',{clientId:page.id})]);}
 }
 async function refresh({renderView=true,fresh=false}={}){
  if(!signedIn)return;
  if(fresh)reads.invalidate();
  try{
   if(!refreshPromise)refreshPromise={id:++refreshVersion,promise:Promise.all(['admin/list','admin/checkins/list','admin/billing/dashboard','admin/requests/list','admin/cancellations/list','admin/plans/review-queue','admin/plans/workspace-state','admin/referrals/dashboard','admin/retention-tasks','admin/inbox/counts'].map(action=>reads.refresh(action)))};
   const pending=refreshPromise,results=await pending.promise;if(refreshPromise===pending)refreshPromise=null;if(!signedIn||pending.id<appliedRefreshVersion)return;appliedRefreshVersion=pending.id;
   lastRefreshAt=Date.now();const snapshot=JSON.stringify(results),changed=snapshot!==lastSnapshot;lastSnapshot=snapshot;
   clients=results[0].clients;applicants=results[0].applicants||[];checkinData=results[1];billing=results[2];requests={pauses:results[3].requests,cancellations:results[4].requests,followups:results[4].followups||[]};planReviews=results[5].reviews;workspaceRecords=results[6];referralData=results[7];retentionTasks=results[8].tasks||[];inboxCounts=results[9];
   if(changed){reads.invalidate(action=>action.startsWith('admin/plans/')||action==='admin/client'||action==='admin/billing/client');if(canRedraw())for(const [key,node]of viewCache)if(!node.querySelector('[data-planner-editing=true],textarea')){viewStates.set(key,captureView(node));viewCache.delete(key);}}
   if(renderView&&(fresh||changed||!content.childElementCount))await render({refreshData:fresh||changed});else redrawNav();
  }catch(value){refreshPromise=null;if(!transientReadError(value))showError(value);if(!content.childElementCount)await render();}
 }
 window.addEventListener('hashchange',hashNavigation);
 window.addEventListener('popstate',hashNavigation);
 const params=new URLSearchParams(location.hash.slice(1));if(params.has('view'))page=Object.fromEntries(params);if(['applications','applicant'].includes(page.view))page={...page,view:'inbox',tab:'applications'};lastRoutes.set(page.view,{...page});if(page.view==='client')lastClientSection={tab:page.tab||'overview',kind:page.kind,planTab:page.planTab,trainingTab:page.trainingTab};workspace.remember(page);await refresh();void api('admin/plans/saved-plans').catch(()=>{});refreshInterval=setInterval(()=>{if(!document.hidden&&canRedraw())refresh();},30000);
}
