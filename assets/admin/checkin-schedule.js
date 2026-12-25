import {adminText as _mgText, adminFormat as _mgFormat} from './text.js';
import {deliveryOptions,selectedChannel} from './manual-whatsapp.js';
import {MAX_CHECKIN_DAYS} from '../check-in/schedule.js';
export async function configureCheckinSchedule(ctx,client){
 const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'}),next=client.checkin_next_date&&client.checkin_next_date>=today?client.checkin_next_date:today,result=await ctx.dialog(_mgText("Recurring check-in schedule"),_mgText("Each invitation covers the full interval ending the day before it is sent."),[
  {name:'enabled',label:_mgText("Send recurring check-in invitations"),type:'checkbox',required:false,value:client.checkin_schedule_enabled===1},
  {name:'intervalDays',label:_mgText("Send every (days)"),type:'number',min:1,max:MAX_CHECKIN_DAYS,step:1,value:client.checkin_interval_days||7,placeholder:_mgText("7 or 14")},
  {name:'nextDate',label:_mgText("Next invitation"),type:'date',min:today,value:next},
  {name:'time',label:_mgText("Send at (client local time)"),type:'time',value:client.checkin_time||'09:00'},
  {name:'timeZone',label:_mgText("Client time zone"),value:client.checkin_timezone||'Europe/Berlin'},
  {name:'channel',label:_mgText("Send by"),type:'select',value:selectedChannel(ctx,client.checkin_delivery_channel||client.preferred_channel),options:deliveryOptions(ctx)}
 ],_mgText("Save schedule"));if(result)await ctx.mutate('admin/checkins/schedule',{clientId:client.id,...result,intervalDays:Number(result.intervalDays)},result.enabled?_mgText("Recurring check-in schedule saved."):_mgText("Recurring check-in schedule stopped.")).catch(()=>{});
}
