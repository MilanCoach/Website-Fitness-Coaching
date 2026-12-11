(() => {
  'use strict';
  const token=new URLSearchParams(location.hash.slice(1)).get('token');
  const button=document.getElementById('verify-booking'),note=document.getElementById('verify-note'),heading=document.getElementById('verify-heading'),summary=document.getElementById('verify-summary');
  const messages={booking_verification_expired:'This confirmation link has expired. Check your email for a link to choose another time.',slot_unavailable:'This time is no longer available. Check your email to choose another time.',booking_uncertain:'The calendar has not confirmed the result yet. Please check your email or contact Milan before trying another time.',booking_exists:'You already have a booking. Use the rescheduling link in your booking email.',booking_in_progress:'Your booking is being processed. Please wait a moment before trying again.'};
  if(!/^[a-f0-9]{64}$/.test(token||'')){note.textContent='This confirmation link is invalid or has expired.';button.hidden=true;return;}
  async function request(path){
    const response=await fetch(path,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({token}),referrerPolicy:'no-referrer',signal:AbortSignal.timeout(60000)});
    const result=await response.json();
    if(!response.ok){const helper=await import('./planner/errors.js').catch(()=>null);const error=helper?helper.makeApiError(result,{action:'booking/verify',messages,status:response.status}):new Error(messages[result.code]||'Your booking could not be confirmed. Please try again.');error.code=result.code;throw error;}
    return result;
  }
  function showConfirmed(result){
    heading.textContent='Booking confirmed';
    if(result.summary)window.CoachBookingSummary.render(summary,result.summary);
    note.textContent=(result.contactMethod==='whatsapp_audio'?'Milan will call you on WhatsApp. ':'')+'Your confirmation email with the booking details will follow shortly.';
    button.hidden=true;
    if(window.CoachCalendarExport&&result.start){
      const link=document.getElementById('verified-calendar'),file=window.CoachCalendarExport.createFile({bookingUid:result.bookingUid,start:result.start,contactMethod:result.contactMethod});
      link.href=URL.createObjectURL(new Blob([file],{type:'text/calendar;charset=utf-8'}));link.hidden=false;
      window.addEventListener('pagehide',()=>URL.revokeObjectURL(link.href),{once:true});
    }
    history.replaceState(null,'','/call/verify');
  }
  button.addEventListener('click',async()=>{
    if(button.disabled)return;
    button.disabled=true;note.textContent='Confirming your booking…';
    try{showConfirmed(await request('/api/booking/verify'));}
    catch(error){note.textContent=error.message;button.disabled=false;}
  });
  // Preview never creates an appointment, even when an email scanner opens it.
  button.disabled=true;
  request('/api/booking/preview').then(result=>{
    if(result.confirmed){showConfirmed(result);return;}
    window.CoachBookingSummary.render(summary,result.summary);button.disabled=false;
  }).catch(error=>{
    note.textContent=error.message;
    button.hidden=['booking_verification_expired','booking_uncertain'].includes(error.code);
    button.disabled=false;
  });
})();
