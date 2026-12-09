(() => {
  const token=new URLSearchParams(location.hash.slice(1)).get('token'),button=document.getElementById('verify-booking'),note=document.getElementById('verify-note'),heading=document.getElementById('verify-heading');
  if(!/^[a-f0-9]{64}$/.test(token||'')){note.textContent='This confirmation link is invalid or has expired.';button.hidden=true;return;}
  button.addEventListener('click',async()=>{
    if(button.disabled)return;button.disabled=true;note.textContent='Confirming your booking…';
    try{
      const response=await fetch('/api/booking/verify',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({token}),referrerPolicy:'no-referrer'}),result=await response.json();
      if(!response.ok){const messages={booking_verification_expired:'This confirmation link has expired. Check your email for a link to choose another time.',slot_unavailable:'This time is no longer available. Check your email to choose another time.',booking_uncertain:'The calendar has not confirmed the result yet. Please check your email or contact Milan before trying another time.',booking_exists:'You already have a call booked. Use the rescheduling link in your booking email.',booking_in_progress:'Your booking is being processed. Please wait a moment before trying again.'};throw new Error(messages[result.code]||'Your booking could not be confirmed. Please try again.');}
      heading.textContent='Booking confirmed';const time=new Intl.DateTimeFormat('en-GB',{dateStyle:'full',timeStyle:'short',timeZone:result.timeZone}).format(new Date(result.start));note.textContent=time+' ('+result.timeZone.replaceAll('_',' ')+'). '+(result.contactMethod==='whatsapp_audio'?'Milan will call you on WhatsApp. ':'')+'Your confirmation email with the call details will follow shortly.';button.hidden=true;
      if(window.CoachCalendarExport){const link=document.getElementById('verified-calendar'),file=window.CoachCalendarExport.createFile({bookingUid:result.bookingUid,start:result.start,contactMethod:result.contactMethod});link.href=URL.createObjectURL(new Blob([file],{type:'text/calendar;charset=utf-8'}));link.hidden=false;window.addEventListener('pagehide',()=>URL.revokeObjectURL(link.href),{once:true});}
      history.replaceState(null,'','/call/verify');
    }catch(error){note.textContent=error.message;button.disabled=false;}
  });
})();
