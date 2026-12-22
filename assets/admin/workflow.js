import {adminText as _mgAdminText} from './text.js';
import {acceptOfferButton} from './contract-approval.js';
import {el as e,button,paragraph as p} from '../coaching/ui.js';

export function workflowGroups(clients,reviews=[]) {
 const current=clients.filter(client=>client.lifecycle!=='left');
 const pending=(client,kind)=>client[kind]&&(kind==='contract'&&client.contract.contract_state==='provider_pending'||!(client.reviewedDocumentIds||[]).includes(client[kind].id));
 return [
  {id:'contracts',label:'Contracts to review',rows:current.filter(client=>pending(client,'contract')).map(client=>({client,document:client.contract}))},
  {id:'questionnaires',label:'Questionnaires to review',rows:current.filter(client=>pending(client,'questionnaire')).map(client=>({client,document:client.questionnaire}))},
  {id:'awaiting',label:'Awaiting questionnaire',rows:current.filter(client=>(client.contract?.contract_state||'complete').startsWith('complete')&&client.contract&&!client.questionnaire).map(client=>({client,document:client.contract}))},
  ...['training','nutrition'].map(kind=>({id:kind,label:kind==='training'?'Training plans':'Nutrition plans',rows:current.filter(client=>client.questionnaire&&!(client.publishedPlanKinds||[]).includes(kind)).map(client=>({client,kind}))})),
  {id:'changes',label:'Client change requests',rows:reviews.map(review=>({client:clients.find(client=>client.id===review.client_id),review})).filter(row=>row.client)}
 ];
}

export function renderWorkflow(ctx) {
 const groups=workflowGroups(ctx.clients,ctx.planReviews),section=e('section',{class:'workspace-section workflow-summary'},e('h2',{},_mgAdminText('To Do'))),tabs=e('div',{class:'workspace-tabs',role:'tablist','aria-label':_mgAdminText('To Do categories')}),list=e('div',{class:'workspace-card task-list',role:'tabpanel',id:'workflow-list'});
 let selected=groups.find(group=>group.rows.length)?.id||'contracts';
 const age=stamp=>{const days=Math.max(0,Math.floor((Date.now()-stamp)/86400000));return days===0?'today':days===1?'1 day ago':days+' days ago';};
 function render(){
  tabs.replaceChildren();list.replaceChildren();
  for(const group of groups)tabs.append(e('button',{type:'button',role:'tab',id:'workflow-'+group.id,'aria-controls':'workflow-list','aria-selected':String(selected===group.id),class:'button secondary tab'+(selected===group.id?' selected':''),onclick:()=>{selected=group.id;render();}},group.label+' ('+group.rows.length+')'));
  const group=groups.find(group=>group.id===selected);list.setAttribute('aria-labelledby','workflow-'+selected);
  if(!group.rows.length)list.append(p(_mgAdminText('Nothing waiting here.'),'empty-state'));
  for(const row of group.rows){const client=row.client,controls=e('div',{class:'heading-actions'}),description=row.review?'Plan change requested '+age(row.review.submitted_at):row.kind?'Publish a '+row.kind+' plan to complete this task.':(row.document.kind==='contract'?'Signed contract ':'Completed questionnaire ')+age(row.document.created_at);
   if(row.document?.contract_state==='provider_pending')controls.append(acceptOfferButton(ctx,client));
   if(row.document){controls.append(button(_mgAdminText('View document'),()=>ctx.preview(row.document)));if(!(client.reviewedDocumentIds||[]).includes(row.document.id))controls.append(button(_mgAdminText('Mark reviewed'),()=>ctx.mutate('admin/document-reviewed',{id:row.document.id},'Document marked as reviewed.').catch(()=>{}),'secondary'));}
   if(row.kind)controls.append(button(_mgAdminText('Create plan'),()=>ctx.go({view:'client',id:client.id,tab:'plans',kind:row.kind})));
   if(row.review)controls.append(button(_mgAdminText('Review changes'),()=>ctx.go({view:'client',id:client.id,tab:'plans',planTab:row.review.kind==='training'?'logs':'requests'})));
   controls.append(button(_mgAdminText('Open client'),()=>ctx.go({view:'client',id:client.id}),'quiet'));
   list.append(e('div',{class:'workspace-task'},e('div',{},e('strong',{},client.name),p(description,'muted')),controls));
  }
 }
 section.append(tabs,list);render();return section;
}
