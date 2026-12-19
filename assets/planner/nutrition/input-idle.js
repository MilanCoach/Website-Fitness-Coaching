// Persist each valid edit immediately; refresh any deferred display after a pause.
export const QUANTITY_IDLE_MS=3000;
export function onQuantityIdle(input,commit,{delay=QUANTITY_IDLE_MS}={}){
 let timer=null;
 const cancel=()=>{clearTimeout(timer);timer=null;};
 const apply=()=>{cancel();if(input.isConnected&&input.checkValidity())commit();};
 const changed=()=>{cancel();if(input.checkValidity())timer=setTimeout(apply,delay);};
 input.addEventListener('input',changed);input.addEventListener('blur',apply);
 return ()=>{cancel();input.removeEventListener('input',changed);input.removeEventListener('blur',apply);};
}
