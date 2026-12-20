import {e,p,button,safe} from './ui.js';
import {icon} from './icons.js';
import {appText,appLocale} from './app-locale.js';
import {nestedHeading} from './app-controls.js';
import {documentLabel,planDocumentSummary} from './document-model.js';
import {notificationLabel} from '../coaching/notification-model.js';

export async function documentsPage(content,{language='en',api,open,download,back,initialGroup=null,onGroupChange=()=>{}}){
 const t=key=>appText(language,key),d=key=>documentLabel(language,key),locale=appLocale(language),date=value=>new Intl.DateTimeFormat(locale,{day:'numeric',month:'short',year:'numeric'}).format(new Date(value));
 let category=initialGroup,cursor=null,documents=[],versions=[],invoices=[],loading=false;
 const heading=e('div'),body=e('div');content.append(heading,body);content.classList.add('app-documents');
 const names={training:d('trainingPlans'),nutrition:d('mealPlans'),contractual:t('contractual'),invoices:t('invoices'),other:t('otherDocuments')};
 const planFile=version=>({action:'file',id:version.id,file:'document',name:version.kind+'-v'+version.sequence+'.pdf',mime:'application/pdf',planKind:version.kind});
 const invoiceFile=invoice=>({action:'document-file',id:invoice.id,kind:'invoice',name:'Invoice-'+(invoice.number||invoice.id)+'.pdf',mime:'application/pdf'});
 const submittedFile=(row,file)=>({action:'document-file',id:row.id,file:file.id,name:file.name,mime:file.mime});
 const rowsFor=key=>key==='invoices'?invoices:['training','nutrition'].includes(key)?versions.filter(row=>row.kind===key):documents.filter(row=>(['contract','guardian','questionnaire'].includes(row.kind)?'contractual':'other')===key);
 const show=key=>{category=key;onGroupChange(key);draw();document.querySelector('#portal')?.scrollTo?.({top:0});};
 const downloadButton=file=>e('button',{type:'button',class:'app-document-download','aria-label':t('download')+' '+file.name,onclick:safe(()=>download(file))},icon('download'));
 function fileRow(title,metadata,file){return e('div',{class:'app-document-row'},e('button',{type:'button',class:'app-document-open',onclick:safe(()=>open(file))},icon('document'),e('span',{class:'app-document-info'},e('strong',{},title),e('small',{},metadata))),downloadButton(file));}
 function planTimeline(key){
  const rows=rowsFor(key),timeline=e('div',{class:'document-timeline'});body.append(p((rows[0]?.title||names[key])+' · '+rows.length+' '+d('versions'),'document-intro'),timeline);
  for(const [index,version]of rows.entries()){
   const file=planFile(version),rank=Math.min(index,3),header=e('span',{class:'document-version-heading'},e('strong',{},d('version')+' '+version.sequence),index===0?e('span',{class:'document-current-label'},d('current')):null);
   timeline.append(e('article',{class:'document-timeline-item','data-timeline-rank':rank},e('time',{dateTime:new Date(version.publishedAt).toISOString()},date(version.publishedAt)),e('div',{class:'document-version-row'},e('button',{type:'button',class:'app-document-open',onclick:safe(()=>open(file))},e('span',{class:'app-document-info'},header,e('small',{},planDocumentSummary(version,language)))),downloadButton(file))));
  }
 }
 function draw(){
  if(!content.isConnected)return;heading.replaceChildren();body.replaceChildren();
  nestedHeading(heading,{title:category?names[category]:t('documents'),trail:category?[t('documents'),names[category]]:[],back:category?()=>show(null):back,onTrail:()=>show(null)});
  if(!category){
   const grid=e('div',{class:'document-category-grid'});body.append(grid);
   for(const key of ['training','nutrition','contractual','invoices','other']){
    const rows=rowsFor(key);if(key==='other'&&!rows.length)continue;
    const plans=['training','nutrition'].includes(key),count=plans?rows.length:rows.reduce((sum,row)=>sum+(key==='invoices'?1:row.files.length||1),0);
    const detail=plans?count+' '+d('versions')+(rows[0]?' · '+d('current')+' V'+rows[0].sequence:''):count+(cursor&&['contractual','other'].includes(key)?'+':'')+' '+d('files');
    grid.append(e('button',{type:'button',class:'document-category-card',onclick:()=>show(key)},icon(key==='training'?'training':key==='nutrition'?'nutrition':'document'),e('span',{},e('strong',{},names[key]),e('small',{},detail))));
   }
   if(versions.length){body.append(e('h2',{class:'document-section-title'},d('currentPlans')));for(const key of ['training','nutrition']){
    const version=rowsFor(key)[0];if(!version)continue;
    // One text run and lining numerals keep V3/V4 on the same baseline.
    body.append(e('button',{type:'button',class:'document-current-plan',onclick:safe(()=>open(planFile(version)))},e('span',{},e('strong',{},version.title),e('small',{class:'document-plan-meta'},[d(key==='training'?'training':'meals'),'V'+version.sequence,date(version.publishedAt)].join(' · '))),icon('chevron')));
   }}
  }else if(['training','nutrition'].includes(category))planTimeline(category);
  else if(category==='invoices'){
   for(const invoice of invoices){const amount=Number.isFinite(invoice.total)?new Intl.NumberFormat(locale,{style:'currency',currency:invoice.currency||'eur'}).format(invoice.total/100):'',status=notificationLabel(language,invoice.status==='paid'?'paid':invoice.status==='void'?'void':invoice.status==='uncollectible'?'uncollectible':'paymentPending');body.append(invoice.url?fileRow(notificationLabel(language,'invoice')+' '+(invoice.number||invoice.id),[date(invoice.createdAt),amount,status].filter(Boolean).join(' · '),invoiceFile(invoice)):e('div',{class:'app-document-row'},p((invoice.number||invoice.id)+' · '+t('archived'),'home-secondary')));}
  }else for(const row of rowsFor(category)){
   const title=t(({contract:'contract',guardian:'guardian',questionnaire:'questionnaire',checkin:'checkin'})[row.kind]||'documents');
   if(row.archived)body.append(e('div',{class:'app-document-row'},p(title+' · '+t('archived'),'home-secondary')));
   for(const [index,file]of row.files.entries())body.append(fileRow(index===0?title:file.name,[file.mime==='application/pdf'?'PDF':file.name.split('.').at(-1)?.toUpperCase(),date(row.createdAt)].filter(Boolean).join(' · '),submittedFile(row,file)));
  }
  if(category&&!rowsFor(category).length)body.append(p(t('noDocuments'),'home-secondary'));
  if(cursor&&(!category||['contractual','other'].includes(category)))body.append(button(t('loadMore'),safe(load),'quiet'));
 }
 async function load(){if(loading)return;loading=true;try{const result=await api('documents',cursor?{cursor}:{});documents.push(...result.documents);if(result.versions?.length)versions=result.versions;if(result.invoices?.length)invoices=result.invoices;cursor=result.nextCursor;draw();}finally{loading=false;}}
 await load();
}
