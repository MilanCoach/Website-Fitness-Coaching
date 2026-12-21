(() => {
  'use strict';
  function displayTimeZone(preferred) {
    const detected=Intl.DateTimeFormat().resolvedOptions().timeZone;
    for(const zone of [detected,preferred,'UTC']) {
      try { if(zone){new Intl.DateTimeFormat('en',{timeZone:zone});return zone;} } catch {}
    }
    return 'UTC';
  }
  function values(booking) {
    const timeZone=displayTimeZone(booking.timeZone),scheduled=!!booking.start;
    const method=booking.contactMethod||'video';
    const language=window.MGPublicI18n?.language || 'en', translate=value=>window.MGPublicI18n?.text(value) || value;
    const contact=method==='whatsapp_messaging'?translate('WhatsApp messaging'):`${booking.durationMinutes||25}${({en:' minutes via ',de:' Minuten über ',fr:' minutes sur ',sr:' minuta preko '})[language] || ' minutes via '}${method==='whatsapp_audio'?translate('WhatsApp audio'):'Zoom'}`;
    return {scheduled,timeZone,contact,time:scheduled?new Intl.DateTimeFormat(window.MGPublicI18n?.locale || 'en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone}).format(new Date(booking.start)):''};
  }
  const summaries=new Map();
  function render(host,booking) {
    summaries.set(host,booking);
    const info=values(booking),rows=[['Contact',info.contact]];
    if(info.scheduled)rows.push(['Date and time',info.time],['Time zone',info.timeZone.replaceAll('_',' ')]);
    if(booking.name)rows.push(['Name',booking.name]);
    if(booking.email)rows.push(['Email',booking.email]);
    if(booking.phone)rows.push(['WhatsApp number',booking.phone]);
    host.replaceChildren(...rows.map(([label,value])=>{
      const row=document.createElement('div'),term=document.createElement('dt'),description=document.createElement('dd');
      term.textContent=label;description.textContent=value;description.setAttribute('translate','no');row.append(term,description);return row;
    }));
    host.hidden=false;
  }
  const refreshLanguage=()=>{for(const [host,booking] of summaries){if(host.isConnected)render(host,booking);else summaries.delete(host);}};
  window.addEventListener('mg:languagechange',refreshLanguage);
  window.addEventListener('mg:publiclanguage-ready',refreshLanguage);
  window.CoachBookingSummary=Object.freeze({displayTimeZone,values,render});
})();
