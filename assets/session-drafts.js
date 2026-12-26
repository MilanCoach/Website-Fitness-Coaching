// Session memory only; never retain credentials or copy a draft to another client.
const drafts=new Map();
export const clearSessionDrafts=()=>drafts.clear();
export function formDraft(root,key){
 const inputs=()=>[...root.querySelectorAll('input,textarea,select')].filter(node=>!['password','hidden','file'].includes(node.type));
 const identity=()=>key+':'+JSON.stringify(inputs().map(node=>[node.name||node.getAttribute('aria-label')||node.closest('label')?.textContent?.trim(),node.type,node.defaultValue]));
 let id=null;
 function remember(){id??=identity();drafts.set(id,inputs().map(node=>({value:node.value,checked:node.checked})));}
 function restore(){id=identity();const saved=drafts.get(id);if(!saved)return;for(const [index,node]of inputs().entries()){const value=saved[index];if(!value)continue;node.value=value.value;if(['checkbox','radio'].includes(node.type))node.checked=value.checked;for(const event of ['input','change'])node.dispatchEvent(new node.ownerDocument.defaultView.Event(event,{bubbles:true}));}}
 function canClose(){if(![...root.querySelectorAll('input[type=file]')].some(node=>node.files?.length))return true;const language=root.ownerDocument.documentElement.lang.split('-')[0],message=({en:'These selected files cannot be kept when you close this form. Close it and lose the selection?',fr:'Ces fichiers sélectionnés ne peuvent pas être conservés à la fermeture du formulaire. Fermer et perdre la sélection ?',de:'Die ausgewählten Dateien können beim Schließen nicht erhalten bleiben. Schließen und die Auswahl verlieren?',sr:'Izabrane datoteke ne mogu da se sačuvaju pri zatvaranju obrasca. Zatvori i odbaci izbor?'})[language]||'Close this form and lose the selected files?';return root.ownerDocument.defaultView.confirm(message);}
 return {remember,restore,canClose,clear(){if(id)drafts.delete(id);}};
}
