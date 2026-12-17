import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import {plannerBrowserFixture} from './planner-browser-fixture.mjs';

const f=await plannerBrowserFixture(),output=new URL('../../reminders-qa-v2/',import.meta.url).pathname;
await mkdir(output,{recursive:true});const stamp=Date.now();f.setNow(stamp);
f.env.ONBOARDING_DB.sqlite.prepare("UPDATE coaching_clients SET status='active',whatsapp_phone='+447700900123' WHERE id IN (?,?)").run(f.clientId,f.otherId);
const api=async(action,input={})=>{const result=await f.api('admin/plans/'+action,input,true);assert.equal(result.status,200,JSON.stringify(result));return result.body;};
let data=await api('reminders');assert.equal(data.rules.length,12);
const original=data.rules.find(r=>r.client_id===f.clientId&&r.template_id==='contact');
const recurring=await api('reminder-rule-save',{id:original.id,clientId:f.clientId,title:original.title,note:original.note,revision:original.revision,config:{...original.config,startAt:stamp-1000}});
await api('reminder-rule-save',{clientId:f.clientId,title:'Did the lunch change help?',note:'We replaced the cooked lunch with a quicker option for office days.',revision:0,config:{trigger:'date',startAt:stamp-3600000,intervalDays:0,time:'09:00'}});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const context=await browser.newContext({viewport:{width:1512,height:1000}}),page=await context.newPage(),errors=[];
page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));
const navigation=()=>page.getByRole('navigation',{name:'Management navigation'});
try{
 const login=await context.request.post(f.origin+'/api/onboarding/admin/login',{headers:{Origin:f.origin},data:{password:f.env.ONBOARDING_ADMIN_PASSWORD}});assert.equal(login.status(),200);
 await page.goto(f.origin+'/admin#view=reminders');await page.getByRole('heading',{name:'Reminders',exact:true}).waitFor();await page.getByText('1 person to reach out to',{exact:true}).waitFor();
 const first=page.locator('.reminder-card').filter({has:page.getByRole('heading',{name:'Check contact preferences',exact:true})});
 assert.equal(await first.locator('a').getAttribute('href'),'https://web.whatsapp.com/send?phone=447700900123');assert.equal((await api('reminders')).items.find(i=>i.rule_id===recurring.id).status,'pending');
 await page.screenshot({path:output+'reminders.png'});
 await first.getByRole('button',{name:'Done',exact:true}).click();await page.getByRole('button',{name:'Completed (1)',exact:true}).click();await page.getByRole('button',{name:'Undo',exact:true}).click();await page.getByRole('button',{name:'To do (2)',exact:true}).click();
 await first.getByRole('button',{name:'Snooze',exact:true}).click();await page.locator('dialog[open]').getByRole('button',{name:'Save',exact:true}).click();await page.locator('dialog[open]').waitFor({state:'detached'});
 await page.goto(f.origin+'/admin#view=client&id='+f.otherId+'&tab=reminders');await page.getByRole('heading',{name:'Reminders',exact:true}).waitFor();
 assert.equal(await page.locator('.reminder-settings-row').count(),6);await page.screenshot({path:output+'client-settings.png'});
 await page.getByRole('button',{name:'Edit Check contact preferences',exact:true}).click();
 assert.equal(await page.locator('dialog[open] details').getAttribute('open'),null);assert.equal(await page.getByLabel('Context for me',{exact:true}).isVisible(),false);
 assert.ok(await page.locator('dialog[open]').evaluate(n=>n.getBoundingClientRect().height<650),'Main editor remains compact');
 await page.screenshot({path:output+'compact-editor.png'});
 await page.getByLabel('Repeat',{exact:true}).selectOption('custom');await page.getByLabel('Every · days',{exact:true}).fill('11');
 await page.getByText('More options',{exact:true}).click();await page.getByLabel('Ends',{exact:true}).selectOption('count');await page.getByLabel('Number of reminders',{exact:true}).fill('2');
 await page.locator('dialog[open]').getByRole('button',{name:'Save',exact:true}).click();await page.locator('dialog[open]').waitFor({state:'detached'});
 data=await api('reminders');const other=data.rules.find(r=>r.client_id===f.otherId&&r.template_id==='contact');assert.equal(other.config.intervalDays,11);assert.equal(other.config.maxOccurrences,2);assert.equal(data.rules.find(r=>r.id===recurring.id).config.intervalDays,21);
 await page.getByRole('switch',{name:'Enable Check contact preferences',exact:true}).uncheck();await page.getByText(/^Paused/).waitFor();assert.equal((await api('reminders')).rules.find(r=>r.id===other.id).enabled,false);
 await navigation().getByRole('button',{name:'Reminders',exact:true}).click();await page.getByRole('button',{name:'Templates',exact:true}).click();await page.screenshot({path:output+'template-settings.png'});
 assert.equal(await page.getByRole('switch').count(),12);await page.getByRole('button',{name:'Edit template Check contact preferences',exact:true}).click();await page.getByLabel('Repeat',{exact:true}).selectOption('28');await page.locator('dialog[open]').getByRole('button',{name:'Save',exact:true}).click();await page.locator('dialog[open]').waitFor({state:'detached'});
 data=await api('reminders');assert.equal(data.templates.find(t=>t.id==='contact').config.intervalDays,28);assert.equal(data.rules.find(r=>r.id===other.id).config.intervalDays,11);assert.equal(data.rules.find(r=>r.id===other.id).enabled,false);
 await navigation().getByRole('button',{name:'Work desk',exact:true}).click();await page.locator('.segment').getByRole('button',{name:/^Reminders /}).click();assert.ok(await page.locator('.queue-list .reminder-actions a').count()>0);await page.screenshot({path:output+'work-desk.png'});
 await page.goto(f.origin+'/admin#view=client&id='+f.otherId+'&tab=reminders');await page.getByRole('heading',{name:'Reminders',exact:true}).waitFor();
 for(const width of [1280,760,390]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'No page overflow at '+width);}
 await page.screenshot({path:output+'mobile-settings.png'});
 assert.deepEqual(errors,[]);console.log('Reminders v2 UI passed: automatic standard set, compact per-client settings, collapsed options, individual overrides, template independence, Done/Undo, snooze, WhatsApp and responsive layouts.');
}catch(error){await page.screenshot({path:output+'failure.png',fullPage:true}).catch(()=>{});console.error(await page.locator('body').innerText());console.error('Page errors:',errors);throw error;}
finally{await context.close();await browser.close();await f.close();}
