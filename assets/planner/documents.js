import {e,p,button,safe} from './ui.js';
import {icon} from './icons.js';
import {appText,appLocale} from './app-locale.js';
import {nestedHeading} from './app-controls.js';
export async function documentsPage(content,{language='en',api,download,back}){
 const t=key=>appText(language,key),locale=appLocale(language);nestedHeading(content,{title:t('documents'),trail:[t('settings'),t('documents')],back,onTrail:back});
 const groups={};for(const [key,title]of [['contractual','contractual'],['invoices','invoices'],['other','otherDocuments']]){const rows=e('div',{class:'app-document-rows'}),empty=p(t('noDocuments'),'home-secondary');groups[key]={rows,empty};rows.append(empty);content.append(e('section',{class:'app-document-group'},e('h2',{},t(title)),rows));}
 const add=(group,title,metadata,onDownload,href)=>{const {rows,empty}=groups[group];empty.remove();let action;
  if(onDownload){action=e('button',{type:'button',class:'app-document-download','aria-label':t('download')+' '+title,onclick:safe(onDownload)},icon('download'));}
  else if(href){action=e('a',{href,target:'_blank',rel:'noopener noreferrer',class:'app-document-download','aria-label':t('download')+' '+title},icon('download'));}
  rows.append(e('div',{class:'app-document-row'},icon('document'),e('div',{class:'app-document-info'},e('strong',{},title),p(metadata,'home-secondary')),action));
 };
 let cursor=null;const more=button(t('loadMore'),safe(load),'quiet');content.append(more);
 async function load(){more.disabled=true;try{const result=await api('documents',cursor?{cursor}:{});if(!content.isConnected)return;
  for(const row of result.documents){const kind={contract:'contract',guardian:'guardian',questionnaire:'questionnaire',checkin:'checkin'}[row.kind],group=['contract','guardian'].includes(row.kind)?'contractual':'other',title=t(kind||'documents'),date=new Intl.DateTimeFormat(locale,{dateStyle:'long'}).format(new Date(row.createdAt));
   if(row.archived)add(group,title,t('archived'));
   for(const [index,file]of row.files.entries()){const type=file.mime==='application/pdf'?'PDF':file.name.split('.').at(-1)?.toUpperCase()||'',name=index===0&&kind?title:file.name;add(group,name,[type,date].filter(Boolean).join(' · '),()=>download(row.id,file));}
  }
  for(const invoice of result.invoices||[]){const title=new Intl.DateTimeFormat(locale,{month:'long',year:'numeric'}).format(new Date(invoice.periodStart||invoice.createdAt)),amount=Number.isFinite(invoice.total)?new Intl.NumberFormat(locale,{style:'currency',currency:invoice.currency||'eur'}).format(invoice.total/100):'';add('invoices',title,[invoice.url?'PDF':'',amount,invoice.number].filter(Boolean).join(' · '),null,invoice.url);}
  cursor=result.nextCursor;more.hidden=!cursor;
 }finally{more.disabled=false;}}
 await load();
}
