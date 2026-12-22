import {normalizeLanguage} from '../i18n/core.js';
import {nutritionTranslations} from '../planner/nutrition/locale.js';
import {checkinRows} from '../check-in/locale.js';
import {trainingTranslationRows} from '../training/locale.js';
import {appTranslationRows} from '../planner/app-locale.js';
import {plannerTranslationRows} from '../planner/locale.js';
import {guideTranslationRows} from '../planner/guide-locale.js';
import {pwaRows} from '../pwa/locale.js';

// Used only at authored, literal UI call sites in the older public demo bundle.
// Names, notes, food data, inputs and runtime strings never pass through it.
export const demoSourceRows=[...nutritionTranslations,...checkinRows,...trainingTranslationRows,...appTranslationRows,...plannerTranslationRows,...guideTranslationRows,...pwaRows];
const dictionary=new Map();
for(const row of demoSourceRows)if(!dictionary.has(row[0]))dictionary.set(row[0],row);
export function demoText(source,language=globalThis.document?.documentElement?.lang||'en') {
 const index=['en','de','fr','sr'].indexOf(normalizeLanguage(language));
 return dictionary.get(source)?.[index]??source;
}

export function demoFormat(source,values={},language) {
 return demoText(source,language).replace(/\{(\w+)\}/g,(match,key)=>Object.hasOwn(values,key)?String(values[key]):match);
}
