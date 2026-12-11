const paths={
 home:['m3 10 9-7 9 7','M5 9v12h5v-7h4v7h5V9'],
 nutrition:['M7 3v6m-3-6v6a3 3 0 0 0 6 0V3M7 12v9','M19 3c-3 2-4 5-4 9h4m0-9v18'],
 training:['m4 8 12 8M2 9l4-7m12 20 4-7M5 12l4-7m6 14 4-7'],
 checkins:['M9 5H5v16h14V5h-4','M9 3h6v4H9z','m8 14 3 3 5-6'],
 settings:['m9 3-.6 2.2-2 .9-2.1-.6-2 3.5 1.5 1.6v2.3L2.3 14.5l2 3.5 2.1-.6 2 .9.6 2.2h4l.6-2.2 2-.9 2.1.6 2-3.5-1.5-1.6v-2.3l1.5-1.6-2-3.5-2.1.6-2-.9L13 3z','M14.5 11.8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0'],
 whatsapp:['M21 11.7A9 9 0 0 1 7.3 19.4L3 21l1.5-4.4A9 9 0 1 1 21 11.7Z','M8 7.5c-.6 0-1 .6-1 1.4 0 2.4 4.1 6.5 6.7 6.5.8 0 1.5-.6 1.7-1.2l-2.6-1.4-.8 1c-1.4-.7-2.6-1.9-3.3-3.3l.9-.9-1.2-2.1Z']
};
export function icon(name){
 const node=document.createElementNS('http://www.w3.org/2000/svg','svg');
 for(const [key,value]of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))node.setAttribute(key,value);
 for(const d of paths[name]||[]){const path=document.createElementNS(node.namespaceURI,'path');path.setAttribute('d',d);node.append(path);}return node;
}
