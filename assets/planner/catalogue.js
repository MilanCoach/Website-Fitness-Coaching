import {getLanguage,normalizeLanguage} from '../i18n/core.js';
import {nutritionText} from './nutrition/locale.js';
let catalogue;
export const fold=value=>String(value??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
export async function loadCatalogue(){catalogue??=fetch('/assets/planner/ciqual-2025.json',{cache:'force-cache'}).then(response=>{if(!response.ok)throw new Error(nutritionText('The food catalogue could not be loaded.'));return response.json();}).catch(error=>{catalogue=undefined;throw error;});return catalogue;}
// Match ordinary English plurals without changing the source food names.
const singular=word=>word.length>4&&word.endsWith('ies')?word.slice(0,-3)+'y':word.length>3&&word.endsWith('s')&&!word.endsWith('ss')?word.slice(0,-1):word;
export function searchFoods(foods,query,language=getLanguage(),limit=35){language=normalizeLanguage(language);const words=fold(query).trim().split(/[^\p{L}\p{N}]+/u).filter(Boolean);if(!words.length)return foods.filter(food=>food.id.startsWith('custom:')).slice(0,limit);return foods.map(food=>{const name=fold(food.names?.[language]||food.name),tokens=fold([food.name,...Object.values(food.names||{})].join(' ')).split(/[^\p{L}\p{N}]+/u).filter(Boolean);return {food,name,tokens};}).filter(row=>words.every(word=>row.tokens.some(token=>token.startsWith(word)||singular(token)===singular(word)))).sort((a,b)=>Number(b.name===fold(query))-Number(a.name===fold(query))||Number(b.name.startsWith(words[0]))-Number(a.name.startsWith(words[0]))||a.name.length-b.name.length).slice(0,limit).map(row=>row.food);}
