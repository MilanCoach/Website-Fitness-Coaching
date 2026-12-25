import {adminText as _mgText, adminFormat as _mgFormat} from './text.js';
import {adminText as _mgAdminText} from './text.js';
import {el as e,button,paragraph as p} from '../coaching/ui.js';

export async function previewDocument(ctx,row) {
 const dialog=e('dialog',{class:'document-preview-dialog admin-dialog'}),content=e('div',{class:'document-preview-content'},p(_mgAdminText('Opening document…'),'muted')),close=button(_mgAdminText('Close'),()=>dialog.close(),'secondary');
 dialog.setAttribute('aria-label',_mgFormat("Review {value1}", {value1: row.kind==='contract'?'contract':'questionnaire'}));dialog.append(e('div',{class:'workspace-section-heading'},e('h2',{},row.kind==='contract'?_mgText("Contract"):_mgText("Questionnaire")),close),content);document.body.append(dialog);
 let objectURL;dialog.addEventListener('close',()=>{if(objectURL)URL.revokeObjectURL(objectURL);dialog.remove();},{once:true});dialog.showModal();
 try {
  const manifest=await ctx.api('admin/manifest',{id:row.id}),entry=manifest.files.findLast(file=>file.id==='contract-final')||manifest.files.find(file=>file.id==='document');
  if(!entry)throw new Error(_mgText("This document is unavailable."));
  const response=await fetch('/api/onboarding/admin/file',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:row.id,file:entry.id,inline:true})});
  if(!response.ok)throw new Error(_mgText("The document could not be opened. Check your session and try again."));
  const blob=await response.blob();if(!dialog.isConnected||!dialog.open)return;
  objectURL=URL.createObjectURL(new Blob([blob],{type:'application/pdf'}));
  content.replaceChildren(e('iframe',{src:objectURL,title:entry.name,class:'document-preview-frame'}),e('div',{class:'heading-actions'},button(_mgAdminText('Mark reviewed'),async()=>{try{await ctx.mutate('admin/document-reviewed',{id:row.id},_mgText("Document marked as reviewed."));dialog.close();}catch{}},''),button(_mgAdminText('Download'),()=>ctx.download(row),'secondary'),e('a',{href:objectURL,target:'_blank',rel:'noopener',class:'button secondary'},_mgAdminText('Open in a new tab'))));
 }catch(error){if(dialog.open)content.replaceChildren(p(error.message,'notice error'));}
}
