// DOM state supplements controller state when a view has to be rebuilt.
export function captureView(root){
 const fields=[...root.querySelectorAll('input[type=search],select')].filter(node=>!node.closest('[data-planner-editing=true]'));
 return {scroll:root.scrollTop,fields:fields.map(node=>({key:node.name||node.id||node.getAttribute('aria-label')||node.closest('label')?.textContent?.trim(),type:node.type,value:node.value,checked:node.checked})),details:[...root.querySelectorAll('details')].map(node=>node.open)};
}
export function restoreView(root,state,{fields=true}={}){
 if(!state)return;
 if(fields){const available=[...root.querySelectorAll('input[type=search],select')].filter(node=>!node.closest('[data-planner-editing=true]'));
  for(const [index,saved]of state.fields.entries()){
   const node=available.find(node=>(node.name||node.id||node.getAttribute('aria-label')||node.closest('label')?.textContent?.trim())===saved.key&&node.type===saved.type)||(!saved.key?available[index]:null);
   if(!node)continue;
   if(['checkbox','radio'].includes(node.type)){if(node.checked===saved.checked)continue;node.checked=saved.checked;}else{if(node.value===saved.value)continue;node.value=saved.value;}
   node.dispatchEvent(new node.ownerDocument.defaultView.Event(node.tagName==='SELECT'||['checkbox','radio'].includes(node.type)?'change':'input',{bubbles:true}));
  }
 }
 for(const [index,node]of [...root.querySelectorAll('details')].entries())if(index<state.details.length)node.open=state.details[index];
 root.scrollTop=state.scroll;
}
