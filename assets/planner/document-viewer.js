import {nutritionText as _mgText, nutritionMessage as _mgFormat} from './nutrition/locale.js';
import {e,p,button,safe,downloadBlob} from './ui.js';
import {documentLabel} from './document-model.js';

export async function openClientDocument(file,{load,language='en'}={}){
 const d=key=>documentLabel(language,key),dialog=e('dialog',{class:'client-document-dialog','aria-label':file.name,'data-no-tab-swipe':true}),pages=e('div',{class:'client-document-pages'},p('…','home-secondary'));
 let blob,pdf,loading,observer,closed=false;
 const close=()=>dialog.close(),download=button('↓',safe(async()=>{if(blob)downloadBlob(blob,file.name);}),'quiet');download.setAttribute('aria-label',_mgFormat("Download {value1}", {value1: file.name}));download.disabled=true;
 dialog.append(e('header',{class:'client-document-heading'},e('strong',{},file.name),download,button(d('close'),close,'quiet')),pages);
 const dispose=()=>{closed=true;observer?.disconnect();loading?.destroy();pdf?.destroy();dialog.remove();};dialog.addEventListener('close',dispose,{once:true});document.body.append(dialog);dialog.showModal();
 try{
  blob=await load(file);if(closed)return;download.disabled=false;
  if(file.mime!=='application/pdf'){downloadBlob(blob,file.name);dialog.close();return;}
  const lib=await import('./nutrition/vendor/pdf.mjs');lib.GlobalWorkerOptions.workerSrc='/assets/planner/nutrition/vendor/pdf.worker.mjs';
  loading=lib.getDocument({data:new Uint8Array(await blob.arrayBuffer()),isEvalSupported:false,useWasm:false,cMapUrl:'/assets/planner/nutrition/vendor/cmaps/',cMapPacked:true,standardFontDataUrl:'/assets/planner/nutrition/vendor/standard_fonts/'});pdf=await loading.promise;if(closed)return;
  pages.replaceChildren();const rendered=new Set(),pending=new Set(),canvases=[];
  async function render(index){if(closed||rendered.has(index)||pending.has(index))return;pending.add(index);try{const page=await pdf.getPage(index+1);if(closed)return;const original=page.getViewport({scale:1}),width=Math.max(240,pages.clientWidth-24),scale=width/original.width,ratio=Math.min(window.devicePixelRatio||1,2),view=page.getViewport({scale:scale*ratio}),canvas=canvases[index];canvas.width=Math.ceil(view.width);canvas.height=Math.ceil(view.height);canvas.style.width=width+'px';canvas.style.height=original.height*scale+'px';await page.render({canvasContext:canvas.getContext('2d'),viewport:view}).promise;rendered.add(index);}finally{pending.delete(index);}}
  const first=await pdf.getPage(1),size=first.getViewport({scale:1}),width=Math.max(240,pages.clientWidth-24);
  for(let i=0;i<pdf.numPages;i++){const canvas=e('canvas',{'aria-label':file.name+' · '+(i+1),'data-page':i});canvas.style.width=width+'px';canvas.style.height=width*size.height/size.width+'px';canvases.push(canvas);pages.append(canvas);}
  await render(0);if(closed)return;
  observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting)void render(Number(entry.target.dataset.page)).catch(()=>{});},{root:pages,rootMargin:'200px'});for(const canvas of canvases)observer.observe(canvas);
 }catch(error){if(closed)return;pages.replaceChildren(p(error.message,'notice error'));throw error;}
}
