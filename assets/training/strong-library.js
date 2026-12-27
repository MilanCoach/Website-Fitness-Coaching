import {e,p,selectField} from '../planner/ui.js';
import {copy,exerciseName} from './model.js';
import {searchExercises,exerciseMetadata,MUSCLE_GROUPS,CATEGORIES} from './catalogue.js';
import {tr} from './locale.js';
import {designText} from './design-copy.js';

export function strongExercisePicker({language='en',exerciseLanguage=language,custom=[],approved=[],onCustom,onDetails,multiple=false,createExercise,tools}){
 const {sheet,action}=tools,t=key=>tr(language,key),muscleLabel=key=>t(key==='back'?'backMuscles':key);
 return sheet(t('exercise'),(body,close)=>{
  const dialog=body.closest('dialog');dialog.classList.add('training-exercise-picker','training-strong');
  const head=dialog.querySelector('.planner-dialog-head'),selected=new Map();let muscleGroup='',category='',descending=false;
  if(onCustom){const create=action('+',async()=>{const value=await createExercise(search.value);if(!value)return;if(!multiple)close(value);else{selected.set(value.id,value);render();}});create.classList.add('training-picker-new');create.setAttribute('aria-label',t('newExercise'));create.title=t('newExercise');head.prepend(create);}
  const add=action(designText('addShort',language),()=>close([...selected.values()].map(copy)),{primary:true});add.disabled=true;if(multiple){add.classList.add('training-picker-add');head.append(add);}
  const search=e('input',{type:'search',placeholder:t('search'),'aria-label':t('search')}),list=e('div',{class:'training-search-results'}),sort=action('↕',()=>{descending=!descending;render();},{icon:true});sort.setAttribute('aria-label',t('up')+' / '+t('down'));
  const filters=e('div',{class:'training-exercise-filters'},selectField(t('muscleGroup'),muscleGroup,[['',designText('muscles',language)],...MUSCLE_GROUPS.map(key=>[key,muscleLabel(key)])],value=>{muscleGroup=value;render();}),selectField(t('category'),category,[['',designText('categories',language)],...CATEGORIES.map(key=>[key,t(key)])],value=>{category=value;render();}),sort);
  body.append(search,filters,list);
  function render(){list.replaceChildren();let matches=searchExercises(custom,search.value,{muscleGroup,category,language:exerciseLanguage});if(!search.value&&!muscleGroup&&!category&&approved.length)matches=[...approved,...matches.filter(row=>!approved.some(item=>item.id===row.id))];if(descending)matches=[...matches].reverse();
   for(const exercise of matches){const name=exerciseName(exercise,exerciseLanguage),meta=exerciseMetadata(exercise),row=e('div',{class:'training-search-row'+(selected.has(exercise.id)?' selected':'')}),pick=e('button',{type:'button',class:'training-search-result','aria-pressed':String(selected.has(exercise.id)),onclick:()=>{if(!multiple){close(copy(exercise));return;}if(selected.has(exercise.id))selected.delete(exercise.id);else selected.set(exercise.id,exercise);render();}},e('span',{class:'training-exercise-initial','aria-hidden':'true'},name[0]?.toLocaleUpperCase(exerciseLanguage)||'?'),e('span',{},e('strong',{},name),e('small',{},meta.muscleGroups.map(muscleLabel).join(' · ')||t(exercise.type))));row.append(pick);
    if(selected.has(exercise.id))row.append(e('span',{class:'strong-library-check','aria-hidden':'true'},'✓'));else if(onDetails){const info=action('?',async()=>{await onDetails(exercise);render();},{icon:true});info.setAttribute('aria-label',name+' · '+t('statistics'));row.append(info);}list.append(row);
   }
   if(!matches.length)list.append(p(t('noResults'),'muted'));add.textContent=designText('addShort',language)+(selected.size?' ('+selected.size+')':'');add.disabled=!selected.size;
  }
  search.oninput=render;render();search.focus({preventScroll:true});
 },language);
}
