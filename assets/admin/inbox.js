import {adminText as _mgAdminText} from './text.js';
import {el as e,button,paragraph as p} from '../coaching/ui.js';
import {renderApplications} from './applications.js';

export async function renderInbox(ctx,page={}) {
 ctx.content.classList.add('workspace-inbox-page');
 const tab=page.tab==='enquiries'?'enquiries':'applications',root=e('section',{class:'inbox-page','aria-label':_mgAdminText('Inbox')});
 const tabs=e('div',{class:'inbox-tabs',role:'group','aria-label':_mgAdminText('Inbox category')});
 for(const [id,label] of [['applications','Applications'],['enquiries','Enquiries']]) {
  const count=ctx.inboxCounts?.[id]||0,node=button([_mgAdminText(label),count?e('span',{class:'inbox-tab-count'},count):null],()=>ctx.go({view:'inbox',tab:id}),'quiet');
  node.dataset.inboxTab=id;node.setAttribute('aria-pressed',String(tab===id));tabs.append(node);
 }
 const content=e('div',{class:'inbox-content'});
 root.append(e('div',{class:'workspace-heading'},e('div',{},e('h1',{},_mgAdminText('Inbox')),p(_mgAdminText('Applications, call bookings and general enquiries.'),'muted'))),tabs,content);ctx.content.append(root);
 await renderApplications({...ctx,content},page,{enquiry:tab==='enquiries',embedded:true});
}
