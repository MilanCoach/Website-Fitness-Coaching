export const CONTENT_VERSION = '2026-12-16-stripe-only-1';
export const LANGUAGES = [{code:'en',name:'English',ready:true},{code:'fr',name:'Français',ready:false},{code:'de',name:'Deutsch',ready:false},{code:'sr',name:'Srpski',ready:false}];

export const SEPA_COUNTRIES = new Set('AD AL AT BE BG CH CY CZ DE DK EE ES FI FR GB GI GR HR HU IE IS IT LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS SE SI SK SM VA AX BL GF GP MF MQ PM RE YT GG JE IM'.split(' '));
export const MAX_FILES=10, MAX_FILE_BYTES=10*1024*1024;
export const FILE_TYPES={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',heic:'image/heic',webp:'image/webp',txt:'text/plain',csv:'text/csv'};
export const CLIENT_FIELDS=[
 {id:'name',label:'Full Name',auto:'name',required:true,hint:'Use the name that should appear on your contract.'},
 {id:'birthDate',label:'Date of birth',type:'date',auto:'bday',required:true,hint:'Coaching is available from age 16. Clients under 18 need separate guardian approval.'},
 {id:'street',label:'Street and house number',auto:'address-line1',required:true,hint:'Your full residential street address.'},
 {id:'postcode',label:'Postcode',auto:'postal-code',required:true,hint:'Use the postcode for your address.'},
 {id:'city',label:'City',auto:'address-level2',required:true,hint:'Your town or city of residence.'},
 {id:'country',label:'Country of residence',type:'country',auto:'country',required:true,hint:'Enter the country where you live.'},
 {id:'email',label:'Email',type:'email',auto:'email',required:true,hint:'Use the email address that received this invitation.'},
 {id:'phone',label:'Telephone',type:'tel',auto:'tel',required:true,hint:'Include your country code, for example +49.'},
 {id:'whatsappPhone',label:'WhatsApp number',type:'tel',auto:'tel',separateWhatsApp:true},
 {id:'coachingLanguage',label:'Coaching language',type:'radio',options:LANGUAGES.map(language=>({value:language.code,label:language.name}))},
 {id:'guardianName',label:'Guardian full name',guardian:true,hint:'The person with legal authority to approve your participation.'},
 {id:'guardianEmail',label:'Guardian email',type:'email',guardian:true,hint:'A separate approval link will be sent here after your submission.'}
];
export function birthDateBounds(now=Date.now()){
 const today=new Date(new Date(now).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'})+'T12:00:00Z');
 const date=years=>{const year=today.getUTCFullYear()-years,month=today.getUTCMonth(),day=Math.min(today.getUTCDate(),new Date(Date.UTC(year,month+1,0)).getUTCDate());return new Date(Date.UTC(year,month,day)).toISOString().slice(0,10);};
 return {min:date(100),max:date(16)};
}
export const CONSENTS=[
 {id:'accept',required:true,label:'I have read and accept the coaching contract and confidentiality terms. I understand the price is €200 per month and coaching continues until cancelled.'},
 {id:'privacy',required:true,label:'I have received the privacy notice and withdrawal information.'},
 {id:'earlyStart',label:'I expressly request that coaching services, including the initial assessment and plan, begin on the agreed start date before the 14-day withdrawal period has expired.'},
 {id:'whatsapp',label:'I request coaching messages at my supplied WhatsApp number. WhatsApp is the sole coaching channel; I may ask for contact to stop at any time.'},
 {id:'whatsappHealth',label:'I explicitly consent to relevant health information being processed through the WhatsApp recipients described in the privacy notice for my coaching.'},
 {id:'health',label:'I explicitly consent to Milan Grubor Coaching processing relevant health information and health-revealing coaching records for assessment, planning, adaptations and progress review as described in the privacy notice.'},
 {id:'media',label:'I explicitly consent to Milan Grubor Coaching processing and storing media I choose to provide for my coaching, including any health information revealed, to assess my needs and provide coaching and feedback. No advertising or publication is authorised.'}
];
export const CLAUSE_HINTS={
 '2.2':'The 72 hours start only when all three conditions are met: your agreed start date has arrived, your first payment has been received, and all necessary onboarding information is complete. For example, if the last item arrives on Tuesday at 12:00, the deadline is Friday at 12:00.',
 '4.1':'If coaching starts on 10 April, your paid month runs from 10 April to 9 May. It renews automatically until cancelled. For a start on the 31st, month-end is used in shorter months.',
 '4.2':'The €50 assessment and starting plan are included in your first €200 payment. They are not an additional onboarding charge.',
 '5.1':'Coaching is paid monthly and continues automatically until cancelled. There is no fixed annual commitment.',
 '5.2':'If coaching starts on 10 April and ordinary cancellation is received on 20 April, coaching ends on 9 May. This differs from the initial 14-day withdrawal right.',
 '6.1':'Calendar half-months mean the 1st–15th or the 16th–month-end. For example, an agreed pause from 1–15 June gives a €100 reduction at the current monthly price.',
 '6.6':'At €200 per month, one agreed calendar half-month pause reduces fees by €100; both halves reduce them by €200. Credits already applied are taken into account in any refund.',
 '6.7':'Your usual payment dates stay the same during a pause. For example, payments normally due on the 10th remain due on the 10th; the agreed pause credit is applied separately.',
 '6.8':'Suppose your paid month ends on 9 June and your agreed pause covers 1–15 June. If you cancel on 25 May and confirm you will not resume, the contract ends on 1 June. If that notice arrives on 5 June, it ends immediately on 5 June. The entire remaining period to the ordinary cancellation date must be paused.',
 'Confidential communications':'You can leave a lawful review, seek confidential professional advice, and use communications where needed to exercise your rights. Publishing private chats or screenshots can require permission.',
 'Effects of withdrawal':'Ordinary cancellation ends ongoing coaching under section 5. Withdrawal is your initial 14-day right. If you expressly request an early start, lawful compensation is based on services actually supplied and is capped at €50. It is not automatically a €50 charge. Starting services alone does not extinguish your withdrawal right.'
};
const field=(id,label,type='textarea',extra={})=>({id,label,type,...extra});
export const QUESTIONNAIRE_SECTIONS=[
 {id:'training',title:'Training',hint:'Tell me what you want to achieve and what you currently do.',fields:[
 field('goals','What are your fitness goals? What has been a problem so far?'),
 field('experience','Training experience','radio',{options:['Under 1 year','1–2 years','3–4 years','5+ years']}),
 field('consistency','Training consistency','radio',{options:['1','2','3','4','5'],scale:{low:'Inconsistent',high:'Consistent'},hint:'5 means doing every planned workout, following your planned meals and completing activity as planned. Choose a lower number if you follow these less consistently.'}),
 field('routine','What is your current training routine and exercise selection?','textarea',{subtext:'You can alternatively upload your training plan at the end.'}),
 field('likesCurrentPlan','I like the exercises from my current plan','checkbox'),
 field('exercisePreferences','Any exercises you particularly like or dislike?')
 ]},
 {id:'availability',title:'Training availability',fields:[
 field('gym','Your gym','text',{hint:'Give the name and location of your gym, or its website. This helps me choose exercises using equipment available to you.'}),
 field('availableDays','Available days','checks',{options:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],weekdays:true,hint:'Select when you can train, not how many workouts you want to do.'}),
 field('unlimitedDays','No limitation','checkbox'),
 field('sessions','Preferred sessions per week','stepper',{min:1,max:6,step:1,options:[1,2,3,4,5,6],unlimited:'noSessionPreference',unlimitedLabel:'No preference'}),
 field('noSessionPreference','No preference for sessions per week','checkbox'),
 field('sessionMinutes','Time available per session','stepper',{min:15,max:999,step:15,options:[30,45,60,75,90,105,120],unit:'minutes',unlimited:'unlimitedTime',unlimitedLabel:'No time limitation'}),
 field('unlimitedTime','No time limitation','checkbox'),
 field('activity','What does a typical day look like activity-wise? Any extra exercise?')
 ]},
 {id:'nutrition',title:'Nutrition',fields:[
 field('diet','Dietary pattern','radio',{options:['Unrestricted','Vegetarian','Vegan','Other']}),field('otherDiet','Other dietary pattern','text',{showIf:'diet',showValue:'Other'}),
 field('mealPlan','Type of meal plan you’d like','checks',{options:['Macro and calorie targets','Defined meals','Meals with swappable ingredients','Meal prep','Not sure yet'],vertical:true,hint:'Select all meal-plan styles that appeal to you.'}),
 field('eating','What is your current diet like?','textarea',{hint:'Tell me what a usual day of eating looks like, including snacks, drinks, meals, etc.'}),
 field('includeFoods','Any foods you’d like included?'),field('avoidFoods','Any foods you’d rather avoid?'),
 field('foodBudget','Monthly food budget (amount and currency)','text'),
 field('equipment','Kitchen equipment available','checks',{options:['Blender','Air fryer','Oven','Stove']})
 ]},
 {id:'health',title:'Health information',fields:[
 field('heightCm','Height','measurement',{min:50,max:260,step:0.1,measurement:'height'}),field('weightKg','Current weight','measurement',{min:15,max:500,step:0.1,measurement:'weight'}),
 field('sex','Sex','radio',{options:['M','F']}),field('calories','Current calories (kcal/day, if known)','number',{min:0,max:20000}),
 field('weightTrend','Current weight trend','radio',{options:['Gaining weight','Losing weight','Stable']}),
 field('conditionsYes','Any medical conditions, current symptoms, injuries, pain or other limitations that could affect your training or nutrition?','radio',{options:['Yes','No']}),
 field('conditions','If yes, which, and what should I know?','textarea',{showIf:'conditionsYes'}),
 field('allergiesYes','Any food allergies or intolerances?','radio',{options:['Yes','No']}),field('allergies','If yes, please specify','textarea',{showIf:'allergiesYes'}),
 field('medicationsYes','Any medication relevant to training or nutrition?','radio',{options:['Yes','No']}),field('medications','If yes, please specify','textarea',{showIf:'medicationsYes'}),
 field('anythingElse','Anything else I should know?')
 ]}
];
export const ageOn=(birthDate,date)=>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(birthDate||'')) return NaN;
 const birth=new Date(birthDate+'T12:00:00Z');
 if(!Number.isFinite(+birth)||birth.toISOString().slice(0,10)!==birthDate)return NaN;
 const today=new Date(new Date(date).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'})+'T12:00:00Z');let age=today.getUTCFullYear()-birth.getUTCFullYear();
 if(today.getUTCMonth()<birth.getUTCMonth()||(today.getUTCMonth()===birth.getUTCMonth()&&today.getUTCDate()<birth.getUTCDate()))age--;
 return age;
};

export function monthlyPeriod(start,offset=0){
 const [y,m,d]=start.split('-').map(Number);
 const at=n=>{const x=new Date(Date.UTC(y,m-1+n,1));x.setUTCDate(Math.min(d,new Date(Date.UTC(x.getUTCFullYear(),x.getUTCMonth()+1,0)).getUTCDate()));return x;};
 return {start:at(offset).toISOString().slice(0,10),end:new Date(+at(offset+1)-864e5).toISOString().slice(0,10)};
}
