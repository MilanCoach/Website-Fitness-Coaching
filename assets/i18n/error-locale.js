import {getLanguage,normalizeLanguage} from './core.js';
import {errorRows} from './error-copy.js';

const messages=new Map(errorRows.map(row=>[row[0],row]));
export function errorText(text,language=getLanguage()){
 if(typeof text!=='string')return text;
 const index=['en','de','fr','sr'].indexOf(normalizeLanguage(language));
 if(messages.has(text))return messages.get(text)[index];
 const reference=/^(.*) \(reference: ([a-z][a-z0-9_]{0,80})\)$/u.exec(text);
 if(reference&&messages.has(reference[1]))return messages.get(reference[1])[index]+' ('+['reference','Referenz','référence','referenca'][index]+': '+reference[2]+')';
 return text;
}
