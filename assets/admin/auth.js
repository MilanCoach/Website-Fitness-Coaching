export async function openAdminSession(api,{loggedOutAt=0,now=()=>Date.now(),pause=milliseconds=>new Promise(resolve=>setTimeout(resolve,milliseconds))}={}){
 for(let attempt=0;;attempt++){
  try{await api('admin/login',{});return await api('admin/status');}
  catch(error){if(error.code!=='unauthorised'||!loggedOutAt||now()-loggedOutAt>=35000||attempt>=17)throw error;await pause(2000);}
 }
}
