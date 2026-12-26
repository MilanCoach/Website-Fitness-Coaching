export function templateDifferences(before,after){
 const changes=[];
 for(const [index,exercise] of (after.exercises||[]).entries()){
  const old=(before.exercises||[]).find(row=>row.id===exercise.id)||(before.exercises||[])[index];
  if(!old){changes.push({exercise:exercise.name,kind:'added'});continue;}
  for(const [setIndex,set]of exercise.setRows.entries()){
   const previous=old.setRows.find(row=>row.id===set.id)||old.setRows[setIndex];
   if(!previous){changes.push({exercise:exercise.name,set:setIndex+1,kind:'added'});continue;}
   for(const key of ['weightKg','assistanceKg','reps','seconds','distanceM','type'])if((previous[key]??null)!==(set[key]??null))changes.push({exercise:exercise.name,set:setIndex+1,key,before:previous[key]??'—',after:set[key]??'—'});
  }
  const settings=value=>Object.fromEntries(Object.entries(value).filter(([key])=>!['setRows','id'].includes(key)));if(JSON.stringify(settings(old))!==JSON.stringify(settings(exercise)))changes.push({exercise:exercise.name,kind:'settings'});
  if(old.setRows.length>exercise.setRows.length)changes.push({exercise:exercise.name,kind:'removed-sets',count:old.setRows.length-exercise.setRows.length});
 }
 for(const exercise of before.exercises||[])if(!(after.exercises||[]).some(row=>row.id===exercise.id))changes.push({exercise:exercise.name,kind:'removed'});
 if(before.name!==after.name)changes.push({key:'name',before:before.name,after:after.name});
 if(JSON.stringify(before.notes)!==JSON.stringify(after.notes))changes.push({kind:'notes'});
 if(before.restSeconds!==after.restSeconds||JSON.stringify(before.cardio)!==JSON.stringify(after.cardio))changes.push({kind:'settings'});
 return changes;
}
