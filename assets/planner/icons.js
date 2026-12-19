const paths={
 gift:['M3 8h18v4H3zM5 12v9h14v-9M12 8v13','M12 8H8a3 3 0 1 1 3-3l1 3Zm0 0h4a3 3 0 1 0-3-3l-1 3Z'],
 guide:['M12 5c-3-2-6-2-9-1v16c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1Zm0 0v16'],
 bell:['M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4'],
 schedule:['M8 3v4M16 3v4M3 10h11','M20 11V6a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v12a1 1 0 0 0 1 1h7','M22 17a5 5 0 1 1-10 0 5 5 0 0 1 10 0M17 14v3l2 1'],
 menu:['M4 6h16M4 12h16M4 18h16'],
 'unlock-menu':['M4 8h16M4 16h10'],
 chevron:['m9 6 6 6-6 6'],
 'chevron-down':['m6 9 6 6 6-6'],
 back:['m15 6-6 6 6 6'],
 check:['m5 12 4 4L19 6'],
 plus:['M12 5v14M5 12h14'],
 document:['M8 3h7l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a3 3 0 0 1 3-3Z','M9 10h6M9 14h6'],
 download:['M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4'],
 person:['M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a8 8 0 0 1 16 0v2'],
 shield:['m12 3 8 3v6c0 5-8 9-8 9S4 17 4 12V6l8-3Z','m8 12 3 3 5-6'],
 card:['M3 5h18v14H3zM3 10h18M7 15h3'],
 appearance:['M20 14a8 8 0 0 1-10-10 8 8 0 1 0 10 10M17 3v4M15 5h4'],
 language:['M3 5h12M9 3v2M5 9c2 4 4 6 8 8M13 5c0 4-4 10-10 12M14 21l4-10 4 10M16 17h4'],
 chat:['M21 11a9 9 0 0 1-9 9H4l-2 2V11a9 9 0 0 1 19 0Z'],
 mail:['M3 5h18v14H3z','m3 6 9 7 9-7'],
 info:['M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 11v6M12 7h.01'],
 'sign-out':['M10 3H4v18h6M9 12h12m-4-4 4 4-4 4'],
 devices:['M4 3h10v18H4zM8 18h2M17 8h4v11h-4'],
 sliders:['M3 6h5m5 0h8M3 18h11m5 0h2M8 3v6M14 15v6'],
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
