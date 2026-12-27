import {statusText} from '../i18n/status.js';
import {adminText as _mgText, adminFormat as _mgFormat} from './text.js';
import {adminText as _mgAdminText} from './text.js';
import {el as e,button,paragraph as p,dateTime} from '../coaching/ui.js';
import {inviteApplication,declineApplication,applicationDecision} from './application-actions.js';
import {cancelApplicantCall} from './cancellation-emails.js';

const methods={video:'Video call',whatsapp_audio:'WhatsApp audio call',whatsapp_messaging:'WhatsApp messages',other:'Other'};
const text=value=>value===undefined||value===null?'':String(value);
const own=(object,key)=>Object.prototype.hasOwnProperty.call(object,key);
const when=value=>{try{return value?dateTime(typeof value==='string'&&/^\d+$/.test(value)?Number(value):value):_mgText("Not recorded");}catch{return _mgText("Not recorded");}};
const timestamp=value=>{if(typeof value==='number'||/^\d+$/.test(text(value))){const number=Number(value);return number<1e11?number*1000:number;}return Date.parse(value);};
const methodOf=(method,other)=>methods[method]==='Other'&&other?other:(methods[method]?_mgText(methods[method]):method)||_mgText("Not recorded");

function emailHref(value){
 const email=text(value).trim();
 if(!/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/u.test(email)||/[\r\n]/.test(email))return null;
 return 'mailto:'+encodeURIComponent(email).replace(/%40/g,'@');
}
function whatsappHref(value){
 const phone=text(value).trim().replace(/^00/,'+');
 if(!/^\+?[1-9][\d ()-]+$/.test(phone))return null;
 const digits=phone.replace(/\D/g,'');
 return /^\d{7,15}$/.test(digits)?'https://wa.me/'+digits:null;
}
function meetingHref(value){
 try{if(/[\r\n]/.test(text(value)))return null;const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:null;}catch{return null;}
}
function contactLink(kind,value,label){
 const href=kind==='email'?emailHref(value):whatsappHref(value);
 return href?e('a',{href,class:'applications-contact-link',...(kind==='whatsapp'?{target:'_blank',rel:'noopener noreferrer'}:{})},label||value):e('span',{},value||_mgText("Not provided"));
}
function hasUpcomingCall(row){return !!row.managed_id&&row.booking_state==='confirmed'&&timestamp(row.appointment_at)>Date.now();}
function fact(label,value){return e('div',{class:'applications-fact'},e('dt',{},_mgText(label)),e('dd',{},value||_mgText("Not provided")));}
function action(label,name,fn,style='secondary'){
 const node=button(_mgText(label),fn,style);node.dataset.applicationAction=name;return node;
}

export async function renderApplications(ctx,page={},options={}){
 const enquiry=options.enquiry===true,plural=enquiry?'Enquiries':'Applications',singular=enquiry?'Enquiry':'Application',noun=singular.toLowerCase(),nouns=plural.toLowerCase(),contacted=enquiry?'replied':'contacted',apiPath='admin/'+nouns+'/',resultKey=enquiry?'enquiry':'application';
 const statuses={all:'All',new:'New',[contacted]:enquiry?'Replied':'Contacted',...(!enquiry?{declined:'Not invited'}:{}),archived:'Archived'},statusOf=row=>Object.hasOwn(statuses,row.review_status)&&row.review_status!=='all'?row.review_status:'new';
 ctx.workspaceState??={};
 const state=ctx.workspaceState[nouns]??={filter:'all',query:'',selected:null,drafts:Object.create(null),previousStatuses:Object.create(null)};
 state.drafts??=Object.create(null);state.previousStatuses??=Object.create(null);
 if(!own(statuses,state.filter))state.filter='all';
 const requestedId=page.id&&page.id!==state.routeId?page.id:null;
 if(requestedId)state.selected=requestedId;state.routeId=page.id||null;
 const root=e('section',{class:'applications-page','aria-label':_mgText(plural)}),heading=e('div',{class:'applications-heading'},e('div',{},e(options.embedded?'h2':'h1',{},_mgText(plural)),p(enquiry?_mgText("General questions sent through the contact form."):_mgText("Applications and introduction bookings, in one place."),'applications-description'))),total=e('span',{class:'applications-total'}),feedback=e('div',{class:'applications-feedback',role:'status','aria-live':'polite',hidden:true}),error=e('p',{class:'applications-error',role:'alert',hidden:true});
 if(options.embedded){heading.firstElementChild.remove();heading.classList.add('applications-heading-compact');}heading.append(total);
 const filters=e('div',{class:'applications-filters',role:'group','aria-label':_mgFormat("Filter {value1}", {value1: _mgText(nouns)})}),search=e('input',{id:'applications-search',type:'search',placeholder:_mgAdminText('Search name or email'),'aria-label':_mgFormat("Search {value1}", {value1: _mgText(nouns)}),autocomplete:'off'});
 search.value=state.query||'';
 const toolbar=e('div',{class:'applications-toolbar'},filters,e('label',{class:'applications-search'},e('span',{class:'applications-sr-only'},_mgFormat("Search {value1}", {value1: _mgText(nouns)})),search)),inbox=e('div',{class:'applications-inbox'}),queue=e('section',{class:'applications-queue','aria-label':_mgFormat("{value1} list", {value1: _mgText(singular)})}),queueHeading=e('div',{class:'applications-list-heading'}),list=e('div',{class:'applications-list'}),detail=e('article',{class:'applications-detail','aria-label':_mgFormat("{value1} review", {value1: _mgText(singular)})});
 queue.append(queueHeading,list);inbox.append(queue,detail);root.append(heading,toolbar,feedback,error,inbox);ctx.content.append(root);
 state.rows=(await ctx.api(apiPath+'list',{}))[nouns]||[];
 if(requestedId){const requested=state.rows.find(row=>row.id===requestedId);if(requested){state.filter=statusOf(requested)==='archived'?'archived':'all';state.query='';search.value='';state.mobileDetail=true;}}
 state.notice=null;let busy=false;

 let noticeTimer;function announce(message,undo=null){clearTimeout(noticeTimer);state.notice={message,undo};drawFeedback();noticeTimer=setTimeout(()=>{state.notice=null;if(feedback.isConnected)drawFeedback();},undo?15000:6000);noticeTimer.unref?.();}
 function drawFeedback(){
  feedback.replaceChildren();feedback.hidden=!state.notice;
  if(!state.notice)return;
  feedback.append(e('span',{},state.notice.message));
  if(state.notice.undo)feedback.append(action('Undo','undo',()=>run(async()=>{
   const undo=state.notice.undo;
   await update(undo.id,{status:undo.status});
   state.filter=undo.filter;state.selected=undo.id;state.mobileDetail=false;
   announce(singular+' restored.');await reload();
  }),'quiet'));
  feedback.append(action('Dismiss','dismiss-notice',()=>{state.notice=null;drawFeedback();},'quiet'));
  for(const control of feedback.querySelectorAll('button'))control.disabled=busy;
 }
 function fail(problem){error.textContent=problem.message||_mgFormat("The {value1} could not be updated. Please try again.", {value1: noun});error.hidden=false;}
 async function run(fn){
  if(busy)return;busy=true;error.hidden=true;
  for(const control of detail.querySelectorAll('button'))control.disabled=true;
  for(const control of feedback.querySelectorAll('button'))control.disabled=true;
  try{await fn();}catch(problem){fail(problem);}finally{busy=false;for(const control of detail.querySelectorAll('button'))control.disabled=false;for(const control of feedback.querySelectorAll('button'))control.disabled=false;}
 }
 async function reload(){
  try{await ctx.refresh?.({fresh:true,renderView:false});state.rows=(await ctx.api(apiPath+'list',{}))[nouns]||[];draw();}catch(problem){fail(problem);}
 }
 async function update(id,values){
  const result=await ctx.api(apiPath+'update',{id,...values});
  const row=state.rows.find(item=>item.id===id);
  if(result[resultKey]){if(row)Object.assign(row,result[resultKey]);}
  else if(row){if(values.status)row.review_status=values.status;if(own(values,'note'))row.note=values.note;}
  return result;
 }
 function visibleRows(){
  const query=(state.query||'').trim().toLowerCase();
  return state.rows.filter(row=>(state.filter==='all'?!['archived','declined'].includes(statusOf(row)):statusOf(row)===state.filter)&&(!query||[row.name,row.email,row.submitted?.name,row.submitted?.email].some(value=>text(value).toLowerCase().includes(query))));
 }
 function drawFilters(){
  filters.replaceChildren();for(const [id,label]of Object.entries(statuses)){
   const count=state.rows.filter(row=>id==='all'?!['archived','declined'].includes(statusOf(row)):statusOf(row)===id).length,node=button([_mgText(label),e('span',{class:'applications-filter-count'},count)],()=>{state.filter=id;state.mobileDetail=false;draw();},'quiet');
   node.classList.add('applications-filter');node.dataset.applicationFilter=id;node.setAttribute('aria-pressed',String(state.filter===id));filters.append(node);
  }
  const count=state.rows.filter(row=>!['archived','declined'].includes(statusOf(row))).length;total.textContent=_mgFormat("{value1} active {value2}", {value1: count, value2: _mgText(count===1?noun:nouns)});
 }
 function draw(){
  drawFilters();drawFeedback();list.replaceChildren();const visible=visibleRows();
  queueHeading.replaceChildren(e('span',{},state.filter==='all'?_mgFormat("All {value1}", {value1: _mgText(nouns)}):_mgText(statuses[state.filter])+' '+_mgText(nouns)),e('span',{},visible.length));
  if(!visible.length){
   const empty=e('div',{class:'applications-empty'},e('h2',{},state.query?_mgFormat("No matching {value1}", {value1: _mgText(nouns)}):state.filter==='archived'?_mgText("Nothing archived yet"):_mgFormat("No {value1}{value2}", {value1: state.filter==='all'?'':_mgText(statuses[state.filter]).toLowerCase()+' ', value2: _mgText(nouns)})),p(state.query?_mgText("Try a different name or email address."):state.filter==='archived'?_mgFormat("{value1} you archive will appear here.", {value1: _mgText(plural)}):enquiry?_mgText("New contact messages will appear here."):_mgText("New applications and introduction bookings will appear here.")));
   if(state.query)empty.append(button(_mgAdminText('Clear search'),()=>{state.query='';search.value='';draw();},'quiet'));list.append(empty);drawEmptyDetail();return;
  }
  if(!visible.some(row=>row.id===state.selected))state.selected=visible[0].id;
  for(const row of visible){
   const status=statusOf(row),preview=row.message||row.goals||row.obstacles||'',line=e('span',{class:'applications-name-line'},e('strong',{},row.name||(enquiry?_mgText("Unnamed sender"):_mgText("Unnamed applicant"))));
   const item=button([line,e('span',{class:'applications-method'},enquiry?_mgText("Contact form"):methodOf(row.contact_method,row.contact_other)),preview?e('span',{class:'applications-snippet'},preview):null,e('span',{class:'applications-list-end'},e('span',{class:'applications-status'},_mgText(statuses[status])),e('time',{},when(row.created_at)))],()=>{state.selected=row.id;state.mobileDetail=true;draw();if(window.matchMedia?.('(max-width: 700px)').matches)detail.querySelector('h2')?.focus();},'quiet');
   item.classList.add('applications-item');item.dataset.applicationId=row.id;item.setAttribute('aria-pressed',String(row.id===state.selected));list.append(item);
  }
  drawDetail(state.rows.find(row=>row.id===state.selected));
 }
 function drawEmptyDetail(){
  inbox.classList.remove('applications-show-detail');detail.replaceChildren(e('div',{class:'applications-empty applications-empty-detail'},e('h2',{},_mgFormat("Your {value1}, in one place", {value1: _mgText(nouns)})),p(enquiry?_mgText("Select an enquiry to read their message and follow up."):_mgText("Select an application to read their introduction and decide how to follow up."))));
 }
 function returnToList(){state.mobileDetail=false;inbox.classList.remove('applications-show-detail');list.querySelector('[aria-pressed=true]')?.focus();}
 function messageSection(label,value){
  return e('section',{class:'applications-answer'},e('h3',{},label),p(value,'applications-message'));
 }
 function submittedDifferences(row){
  const original=row.submitted;if(!original)return null;const facts=e('dl',{class:'applications-facts'});
  for(const [key,current,label,kind]of[['name',row.name,_mgText("Submitted name")],['email',row.email,_mgText("Submitted email"),'email'],['phone',row.whatsapp_phone,_mgText("Submitted WhatsApp number"),'whatsapp']])if(text(original[key])&&text(original[key])!==text(current))facts.append(fact(label,kind?contactLink(kind,original[key]):original[key]));
  if(original.contactMethod&&original.contactMethod!==row.contact_method)facts.append(fact(_mgText("Requested contact"),methodOf(original.contactMethod)));
  if(original.start&&timestamp(original.start)!==timestamp(row.appointment_at))facts.append(fact(_mgText("Originally requested time"),when(original.start)+' · Europe/Berlin'));
  if(!facts.childElementCount)return null;
  return e('section',{class:'applications-original'},e('h3',{},_mgAdminText('Original submitted details')),facts);
 }
 function drawDetail(row){
  detail.replaceChildren();if(!row)return drawEmptyDetail();const status=statusOf(row);
  inbox.classList.toggle('applications-show-detail',!!state.mobileDetail);
  const title=e('div',{class:'applications-identity'},action(_mgText(plural),'back',returnToList,'quiet applications-back'),e('div',{class:'applications-title-line'},e('h2',{tabindex:'-1'},row.name||(enquiry?_mgText("Unnamed sender"):_mgText("Unnamed applicant"))),e('span',{class:'applications-status'},_mgText(statuses[status]))),p(_mgFormat("Received {value1} · Europe/Berlin", {value1: when(row.created_at)}),'applications-received'));
  const remove=action('Delete','delete',()=>run(async()=>{
   if(!enquiry&&hasUpcomingCall(row)){announce(_mgText("Cancel the upcoming call before deleting this application."));return;}
   const content=e('div',{class:'applications-confirm'},p(_mgFormat("Delete the {value1} from {value2}? Their {value3} and its private notes will be removed.", {value1: noun, value2: row.name||_mgText("this sender"), value3: noun})),p(enquiry?_mgText("This does not send a message."):_mgText("This does not delete a client account or send a message.")));
   if(!await ctx.confirmPanel(_mgFormat("Delete {value1}?", {value1: noun}),content,_mgFormat("Delete {value1}", {value1: noun})))return;
   await ctx.api(apiPath+'delete',{id:row.id});
   state.rows=state.rows.filter(item=>item.id!==row.id);delete state.drafts[row.id];delete state.previousStatuses[row.id];state.mobileDetail=false;state.notice=null;
   announce(singular+' deleted.');draw();await reload();
  }),'danger');remove.classList.add('applications-delete');
  detail.append(e('header',{class:'applications-detail-heading'},title));
  const body=e('div',{class:'applications-detail-body'}),contacts=e('section',{class:'applications-contacts'},e('h3',{},_mgAdminText('Contact details')),e('dl',{class:'applications-facts'},fact(_mgText("Email address"),contactLink('email',row.email)),enquiry?null:fact(_mgText("WhatsApp number"),contactLink('whatsapp',row.whatsapp_phone)),enquiry?null:fact(_mgText("Preferred contact"),methodOf(row.contact_method,row.contact_other)),row.time_zone||row.submitted?.timeZone?fact(_mgText("Applicant’s time zone"),row.time_zone||row.submitted.timeZone):null,row.referral_name?fact(_mgText("Referred by"),row.referral_name):null));
  body.append(contacts);if(!enquiry&&row.contact_method==='whatsapp_messaging')body.append(e('section',{class:'applications-booking'},e('h3',{},_mgText('Message request received')),p(_mgText('Contact the applicant on WhatsApp. No appointment is booked.'))));if(enquiry){const matches=row.email?.trim()?(ctx.clients||[]).filter(client=>client.email?.trim().toLowerCase()===row.email?.trim().toLowerCase()):[];for(const client of matches)body.append(e('section',{class:'applications-client-stage'},p(_mgFormat('Possible matching client: {value1}',{value1:client.name}),'muted'),action(_mgText('Open client'),'possible-client',()=>ctx.go({view:'client',id:client.id}),'quiet')));}
  if(!enquiry&&!row.linked_client_status&&row.matching_client_id){const matching=ctx.clients.find(client=>client.id===row.matching_client_id);body.append(e('section',{class:'applications-client-stage'},e('h3',{},_mgText('Existing coaching client')),p(matching?.name||row.email,'muted'),action(_mgText('Open matching client'),'matching-client',()=>ctx.go({view:'client',id:row.matching_client_id}),'quiet')));}
  if(!enquiry&&row.linked_client_status){const stage=row.linked_client_status==='active'?_mgText("Active client"):row.linked_client_status==='left'?_mgText("Former client"):_mgText("In onboarding");body.append(e('section',{class:'applications-client-stage'},e('h3',{},stage),p(_mgAdminText('Linked when the contract invitation was sent.'),'muted'),action(_mgText("Open client"),'open-client',()=>ctx.go({view:'client',id:row.client_id}),'quiet')));}
  const answers=e('div',{class:'applications-answers'});
  for(const [label,value]of[[enquiry?'Message':_mgText("Anything you’d like me to know?"),row.message],[_mgText("Your introduction"),row.goals],[_mgText("What has got in the way?"),row.obstacles]])if(text(value))answers.append(messageSection(label,text(value)));
  if(!answers.childElementCount)answers.append(p(row.submission_available===false?_mgText("This older application did not retain its message."):_mgText("No introduction was provided."),'applications-missing-message'));
  body.append(answers);
  const original=submittedDifferences(row);if(original)body.append(original);
  if(row.contact_method!=='whatsapp_messaging'&&(row.appointment_at||row.booking_state||row.meeting_url)){
   const facts=e('dl',{class:'applications-facts'},row.appointment_at?fact(_mgText("Date and time"),when(row.appointment_at)+' · Europe/Berlin'):null,row.booking_state?fact(_mgText("Booking status"),statusText(row.booking_state)):null),href=meetingHref(row.meeting_url);
   if(row.meeting_url)facts.append(fact(_mgText("Call link"),href?e('a',{href,target:'_blank',rel:'noopener noreferrer',class:'applications-contact-link'},_mgAdminText('Open call link')):text(row.meeting_url)));
   const booking=e('section',{class:'applications-booking'},e('h3',{},_mgAdminText('Introduction booking')),facts);
   if(hasUpcomingCall(row))booking.append(action(_mgText("Cancel call"),'cancel-call',()=>run(()=>cancelApplicantCall({...ctx,refresh:reload,error:fail},row)),'quiet'));
   body.append(booking);
  }
  const note=e('textarea',{id:'applications-note',rows:3,maxlength:20000,'aria-label':_mgAdminText('Private note'),placeholder:_mgAdminText('Anything to remember before you get in touch…')});note.value=own(state.drafts,row.id)?state.drafts[row.id]:row.note||'';
  const noteStatus=p(note.value!==(row.note||'')?_mgText("Unsaved changes"):_mgText("Only you can see these notes."),'applications-note-status');
  note.addEventListener('input',()=>{state.drafts[row.id]=note.value;noteStatus.textContent=note.value!==(row.note||'')?_mgText("Unsaved changes"):_mgText("Only you can see these notes.");});
  const saveNote=action(_mgText("Save note"),'save-note',()=>run(async()=>{
   const value=note.value;state.drafts[row.id]=value;noteStatus.textContent=_mgText("Saving…");
   try{await update(row.id,{note:value});}catch(problem){noteStatus.textContent=_mgText("Unsaved changes");throw problem;}
   if(state.drafts[row.id]===value)delete state.drafts[row.id];announce(_mgText("Private note saved."));await reload();
  }));
  body.append(e('section',{class:'applications-notes'},e('div',{class:'applications-section-heading'},e('label',{for:'applications-note'},_mgAdminText('Private notes')),e('span',{},_mgAdminText('Only you'))),note,e('div',{class:'applications-note-actions'},noteStatus,saveNote)));
  detail.append(body);
  const archive=status==='archived'?action('Restore','restore',()=>run(async()=>{const previous=row.archived_from===contacted?contacted:'new';await update(row.id,{status:previous});state.mobileDetail=false;announce(singular+' restored.');await reload();}),'quiet'):action('Archive','archive',()=>run(async()=>{
   const before=statusOf(row),previousFilter=state.filter;state.previousStatuses[row.id]=before;
   await update(row.id,{status:'archived'});state.mobileDetail=false;
   announce(singular+' archived.',{id:row.id,status:before,filter:previousFilter});await reload();
  }),'quiet');
  const actions=e('footer',{class:'applications-detail-actions'},archive);
  if(status==='new')actions.append(action(enquiry?_mgText("Mark replied"):_mgText("Mark contacted"),contacted,()=>run(async()=>{await update(row.id,{status:contacted});announce(singular+(enquiry?_mgText(" marked replied."):_mgText(" marked contacted.")));await reload();if(!enquiry)await applicationDecision(ctx,{...row,review_status:'contacted',note:state.drafts[row.id]??row.note});}),''));
  else if(status===contacted)actions.append(e('span',{class:'applications-action-hint'},_mgText(statuses[contacted])));
  if(!enquiry&&!row.linked_client_status&&row.status!=='invited'&&status!=='declined'){actions.append(action('Invite to coaching','invite',()=>run(()=>inviteApplication(ctx,{...row,note:state.drafts[row.id]??row.note})),''),action('Do not invite','decline',()=>run(()=>declineApplication(ctx,{...row,note:state.drafts[row.id]??row.note})),'quiet'));}
  if(!enquiry&&status==='declined')actions.append(action('Reconsider','reconsider',()=>run(async()=>{await update(row.id,{status:'contacted'});await reload();}),'quiet'));
  detail.insertBefore(actions,body);const management=e('details',{class:'applications-management'},e('summary',{},_mgText('Manage application')),remove);detail.append(management);
  for(const control of detail.querySelectorAll('button'))control.disabled=busy;
 }
 search.addEventListener('input',()=>{state.query=search.value;state.mobileDetail=false;draw();});
 draw();
}
