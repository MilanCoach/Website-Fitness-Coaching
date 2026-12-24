import {isPhone} from '../assets/pwa/phone.js';
export {isPhone};
export function phoneRequest(request){return isPhone(request.headers.get('User-Agent')||'',{mobile:request.headers.get('Sec-CH-UA-Mobile')==='?1'});}
