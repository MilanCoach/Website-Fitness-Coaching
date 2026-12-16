(()=>{
 const KEY='mg_referral_90d:'+location.origin,DAY=86400000,normalise=v=>String(v||'').toUpperCase().replace(/^MG[-\s]*/,'').replace(/[-\s]/g,''),read=()=>{try{const value=JSON.parse(localStorage.getItem(KEY));if(value?.capturedAt>Date.now()-90*DAY&&value.capturedAt<=Date.now())return value;localStorage.removeItem(KEY);}catch{}return null;};
 async function capture(value,{explicit=false}={}){const code=normalise(value);if(!/^[A-Z2-9]{12}$/.test(code))return null;const current=read();if(current&&!explicit)return current;const response=await fetch('/api/onboarding/referral-check',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code}),cache:'no-store'});if(!response.ok)return current;const result=await response.json();if(!result.valid)return current;const saved={code,capturedAt:Date.now(),explicit};try{localStorage.setItem(KEY,JSON.stringify(saved));}catch{}return saved;}
 const ready=new URLSearchParams(location.search).has('ref')?capture(new URLSearchParams(location.search).get('ref')).catch(()=>read()):Promise.resolve(read());
 window.MGReferral={read,capture,ready};
})();
