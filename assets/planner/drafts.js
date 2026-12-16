import {clone} from './model.js';
const prefix='mg_planner_draft_v1:';
export function draftStore(storage=globalThis.localStorage){
 const key=(clientId,kind)=>prefix+clientId+':'+kind;
 return {
  backup(clientId,kind){const value=storage.getItem(key(clientId,kind));if(value){const historyKey=key(clientId,kind)+':history',history=JSON.parse(storage.getItem(historyKey)||'[]');history.unshift(JSON.parse(value));storage.setItem(historyKey,JSON.stringify(history.slice(0,10)));}},
  history(clientId,kind){try{return JSON.parse(storage.getItem(key(clientId,kind)+':history')||'[]');}catch{return [];}},
  load(clientId,kind){try{const value=JSON.parse(storage.getItem(key(clientId,kind)));return value?.plan?.kind===kind?value:null;}catch{return null;}},
  save(clientId,kind,plan,baseVersionId=null){const value={plan:clone(plan),baseVersionId,savedAt:Date.now()};storage.setItem(key(clientId,kind),JSON.stringify(value));return value;},
  remove(clientId,kind){storage.removeItem(key(clientId,kind));}
 };
}
