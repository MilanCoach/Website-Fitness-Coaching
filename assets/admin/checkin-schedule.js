import {deliveryOptions,selectedChannel} from './manual-whatsapp.js';
import {MAX_CHECKIN_DAYS} from '../check-in/schedule.js';
export async function configureCheckinSchedule(ctx,client){
 const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'}),next=client.checkin_next_date&&client.checkin_next_date>=today?client.checkin_next_date:today,result=await ctx.dialog('Recurring check-in schedule','Each invitation covers the full interval ending the day before it is sent.',[
  {name:'enabled',label:'Send recurring check-in invitations',type:'checkbox',required:false,value:client.checkin_schedule_enabled===1},
  {name:'intervalDays',label:'Send every (days)',type:'number',min:1,max:MAX_CHECKIN_DAYS,step:1,value:client.checkin_interval_days||7,placeholder:'7 or 14'},
  {name:'nextDate',label:'Next invitation',type:'date',min:today,value:next},
  {name:'time',label:'Send at (client local time)',type:'time',value:client.checkin_time||'09:00'},
  {name:'timeZone',label:'Client time zone',value:client.checkin_timezone||'Europe/Berlin'},
  {name:'channel',label:'Send by',type:'select',value:selectedChannel(ctx,client.checkin_delivery_channel||client.preferred_channel),options:deliveryOptions(ctx)}
 ],'Save schedule');if(result)await ctx.mutate('admin/checkins/schedule',{clientId:client.id,...result,intervalDays:Number(result.intervalDays)},result.enabled?'Recurring check-in schedule saved.':'Recurring check-in schedule stopped.').catch(()=>{});
}
