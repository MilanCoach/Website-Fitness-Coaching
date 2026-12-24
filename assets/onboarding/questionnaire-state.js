export const isYes=value=>typeof value==='string'?value.trim().toLowerCase()==='yes':value===true;
export function normaliseQuestionnaireAnswers(input={}){
 const answers={...input};
 for(const [choice,details]of [['conditionsYes','conditions'],['allergiesYes','allergies'],['medicationsYes','medications']]){
  if(answers.discussHealth===true){answers[choice]='';answers[details]='';}
  else if(!isYes(answers[choice]))answers[details]='';
 }
 const selected=(value,choice)=>Array.isArray(value)?value.some(value=>String(value).toLowerCase()===choice):String(value).toLowerCase()===choice;
 if(!selected(answers.diet,'other'))answers.otherDiet='';
 if(Array.isArray(answers.trainingLocation)){
  if(!answers.trainingLocation.includes('gym'))answers.gym='';
  if(!answers.trainingLocation.includes('other'))answers.elsewhere='';
  if(!answers.trainingLocation.some(place=>place==='home'||place==='other'))answers.trainingEquipment='';
 }
 if(answers.noSessionPreference===true)answers.sessions='';
 if(answers.unlimitedTime===true)answers.sessionMinutes='';
 return answers;
}
