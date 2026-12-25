import {adminText as _mgText, adminFormat as _mgFormat} from './text.js';
import {e,p,button,downloadBlob,safe} from '../planner/ui.js';
import {audioPlayer} from '../planner/nutrition/audio.js';
import {createAttachmentViewer} from '../planner/nutrition/viewer.js';
export function reviewMedia(host,review,clientId){
 const media=review.multimedia||{},players=[],blobs=new Map();if(!(media.voices?.length||media.files?.length))return;
 const getBlob=async file=>{if(blobs.has(file.id))return blobs.get(file.id);const response=await fetch('/api/onboarding/admin/plans/nutrition-media',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({clientId,id:file.id})});if(!response.ok)throw new Error(_mgText("Attachment unavailable"));const blob=await response.blob();blobs.set(file.id,blob);return blob;},viewer=createAttachmentViewer({getBlob});
 const root=e('section',{class:'nutrition-app nut-coach-review'});host.append(root);
 if(media.voices?.length){root.append(e('h3',{},_mgText("Voice messages")));for(const file of media.voices){const holder=e('div');root.append(holder);void getBlob(file).then(blob=>{if(!root.isConnected)return;const player=audioPlayer({blob,coach:true,name:file.name,duration:file.duration,wave:file.metadata?.wave||[],onDownload:()=>downloadBlob(blob,file.originalName||file.name)});players.push(player);holder.append(player.node);}).catch(()=>{});}}
 if(media.files?.length){root.append(e('h3',{},_mgText("Files")));for(const file of media.files)root.append(e('div',{class:'saved-plan-row'},button(file.name,safe(()=>viewer.open(file)),'quiet'),file.description?p(file.description,'planner-prose'):null,button(_mgText("Download"),safe(async()=>downloadBlob(await getBlob(file),file.originalName||file.name)),'quiet')));}
 const observer=new MutationObserver(()=>{if(!root.isConnected){observer.disconnect();players.forEach(player=>player.dispose());viewer.dispose();blobs.clear();}});observer.observe(document.body,{subtree:true,childList:true});
}
