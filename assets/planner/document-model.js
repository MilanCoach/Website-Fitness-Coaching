import {normalizeLanguage} from '../i18n/core.js';
import {nutrition,selectedIngredient} from './model.js';
import {appLocale} from './app-locale.js';

const words={
 trainingPlans:['Training plans','Trainingspläne','Programmes d’entraînement','Planovi treninga'],
 mealPlans:['Meal plans','Ernährungspläne','Plans alimentaires','Planovi ishrane'],
 currentPlans:['Current plans','Aktuelle Pläne','Programmes actuels','Aktuelni planovi'],
 current:['Current','Aktuell','Actuel','Aktuelni'],version:['Version','Version','Version','Verzija'],
 versions:['saved versions','gespeicherte Versionen','versions enregistrées','sačuvane verzije'],
 training:['Training','Training','Entraînement','Trening'],meals:['Meals','Mahlzeiten','Repas','Obroci'],
 initialMenu:['Initial menu','Erster Speiseplan','Menu initial','Početni jelovnik'],
 ingredientChanges:['Ingredient changes','Zutatenänderungen','Changements d’ingrédients','Izmene sastojaka'],
 portions:['Portion adjustments','Portionsanpassungen','Ajustements des portions','Izmene porcija'],
 menuUpdated:['Menu updated','Speiseplan aktualisiert','Menu mis à jour','Jelovnik ažuriran'],
 initialTraining:['Initial programme','Erster Trainingsplan','Programme initial','Početni program'],
 progression:['Updated progression','Progression aktualisiert','Progression mise à jour','Ažurirana progresija'],
 routines:['workouts','Workouts','séances','treninga'],
 sessions:['sessions per week','Einheiten pro Woche','séances par semaine','treninga nedeljno'],
 files:['files','Dateien','fichiers','datoteka'],open:['Open','Öffnen','Ouvrir','Otvori'],close:['Close','Schließen','Fermer','Zatvori']
};
export const documentLabel=(language,key)=>words[key]?.[Math.max(0,['en','de','fr','sr'].indexOf(normalizeLanguage(language)))]||key;

// Compare menu composition separately from quantities. Stable food identities also
// cover ingredient substitutions and the addition/removal of whole menus.
function composition(plan){
 const days=plan.dayTemplates?.length?plan.dayTemplates:[{id:'default',meals:plan.meals||[]}];
 const ingredient=row=>{const actual=selectedIngredient(row);return [actual.food?.id||actual.food?.name||'',...(row.swaps||[]).map(swap=>swap.food?.id||swap.food?.name||'').sort()];};
 return JSON.stringify(days.map(day=>[day.id,(day.meals||[]).map(meal=>[meal.id,(meal.ingredients||[]).map(ingredient).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)))]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
}
function portions(plan){
 const sort=rows=>rows.sort((a,b)=>String(a[0]).localeCompare(String(b[0]))),quantity=row=>[row.id,row.quantity,row.unit];
 return JSON.stringify(sort((plan.dayTemplates?.length?plan.dayTemplates:[{...plan,id:'default'}]).map(day=>[day.id,sort((day.meals||[]).map(meal=>[meal.id,meal.servings,sort((meal.ingredients||[]).map(row=>[...quantity(selectedIngredient(row)),sort((row.swaps||[]).map(quantity))]))]))])));
}
export function planDocumentMetadata(version,previous){
 const plan=version.plan||{},old=previous?.plan;
 if(version.kind==='training'){
  return {change:old?'progression':'initialTraining',routines:(plan.routines||[]).length};
 }
 const total=nutrition(plan.meals||[]).kcal;
 const calories=Number.isFinite(plan.targets?.kcal)?plan.targets.kcal:!total.partial&&Number.isFinite(total.value)&&plan.meals?.length?Math.round(total.value):null;
 return {change:!old?'initialMenu':composition(plan)!==composition(old)?'ingredientChanges':portions(plan)!==portions(old)||plan.targets?.kcal!==old.targets?.kcal?'portions':'menuUpdated',calories};
}
export function planDocumentSummary(version,language='en'){
 const metadata=version.summary||{},t=key=>documentLabel(language,key),parts=[];
 if(version.kind==='training'){if(Number.isFinite(metadata.sessions))parts.push(metadata.sessions+' '+t('sessions'));else if(metadata.routines)parts.push(metadata.routines+' '+t('routines'));}
 parts.push(t(metadata.change||'menuUpdated'));
 if(version.kind!=='training'&&Number.isFinite(metadata.calories))parts.push(new Intl.NumberFormat(appLocale(language)).format(metadata.calories)+' kcal');
 return parts.join(' · ');
}
