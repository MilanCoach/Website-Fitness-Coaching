export const CONTENT_VERSION = '2026-12-19-provider-approval-30-day';
export const LANGUAGES = [{code:'en',name:'English',ready:true},{code:'fr',name:'Français',ready:false},{code:'de',name:'Deutsch',ready:false},{code:'sr',name:'Srpski',ready:false}];

export const SEPA_COUNTRIES = new Set('AD AL AT BE BG CH CY CZ DE DK EE ES FI FR GB GI GR HR HU IE IS IT LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS SE SI SK SM VA AX BL GF GP MF MQ PM RE YT GG JE IM'.split(' '));
export const MAX_FILES=10, MAX_FILE_BYTES=10*1024*1024;
export const FILE_TYPES={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',heic:'image/heic',webp:'image/webp',txt:'text/plain',csv:'text/csv',pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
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
  {
    "id": "accept",
    "required": true,
    "label": "I have read the proposed coaching contract and confidentiality terms and offer to enter into them. If Milan accepts by email, I agree to pay €180 every 30 days from the agreed coaching start date, with coaching continuing until cancelled."
  },
  {
    "id": "privacy",
    "required": true,
    "label": "I have received the privacy notice and withdrawal information."
  },
  {
    "id": "earlyStart",
    "label": "If my offer is accepted, I expressly request that coaching services, including questionnaire review, the initial assessment and plan preparation, begin on the agreed start date before the 14-day withdrawal period has expired.",
    "required": false
  },
  {
    "id": "whatsapp",
    "label": "I request coaching messages and coordination at my supplied WhatsApp number. Health information through WhatsApp requires my separate choice below. I may ask for messages to stop at any time.",
    "required": true
  },
  {
    "id": "whatsappHealth",
    "label": "I explicitly consent to relevant health information being processed for my coaching through the WhatsApp recipients described in the privacy notice. I can withdraw this consent at any time. If I decline or withdraw it, we use the app for health information instead.",
    "required": false
  },
  {
    "id": "health",
    "label": "I explicitly consent to Milan Grubor Coaching processing relevant health information and health-revealing coaching records for assessment, planning, adaptations and progress review as described in the privacy notice.",
    "required": true
  },
  {
    "id": "media",
    "label": "I explicitly consent to Milan Grubor Coaching processing and storing media I choose to provide for my coaching, including any health information revealed, to assess my needs and provide coaching and feedback. No advertising or publication is authorised.",
    "required": false
  }
];
export const CLAUSE_HINTS={
  "2.2": "Reviewing your answers, assessing your needs and preparing the plan are already coaching work, so your paid cycle starts on the agreed date. The 72-hour delivery deadline runs from the last of these three events: that date arrives, your first payment is received, and the necessary onboarding information is complete. If the last item arrives on Tuesday at 12:00, the deadline is Friday at 12:00.",
  "4.1": "Each paid cycle is 30 days long. For example, a cycle starting on 10 January ends on 8 February; the next starts on 9 February. Your payment date follows that cycle.",
  "4.2": "Your first €180 payment is €50 onboarding plus €130 coaching. The €50 is already included. Every later 30-day cycle costs €180 for ongoing coaching.",
  "5.1": "Your first paid period is 30 days. Coaching then continues until cancelled; you are not committing to a fixed annual term.",
  "5.2": "If your paid cycle starts on 10 January and you cancel on 20 January, it normally ends on 8 February. The legal limit in this clause can provide an earlier end. Your initial 14-day withdrawal right is separate.",
  "6.1": "Your annual allowance is 30 days, taken together or as two 15-day blocks. A 15-day block can start on any agreed date; it is not tied to calendar half-months.",
  "6.6": "At your €180 cycle price, a 15-day pause reduces fees by €90, and a 30-day pause by €180. Credits already applied are included when settling a refund.",
  "6.7": "An agreed pause does not restart the 30-day payment clock. If the next payment is due on 9 February, that date remains scheduled; the pause adjustment is applied separately.",
  "6.8": "If your remaining time until the ordinary cancellation date is entirely covered by an agreed pause and you confirm that coaching will not resume, the earlier-ending rule applies. Your notice and the agreed pause dates determine the date.",
  "Confidential communications": "You can leave a lawful review, seek confidential professional advice, and use communications where needed to exercise your rights. Publishing private chats or screenshots can require permission.",
  "Effects of withdrawal": "Ordinary cancellation ends ongoing coaching under section 5. Withdrawal is your initial 14-day right. If you expressly request an early start, lawful compensation is based on services actually supplied and is capped at €50. It is not automatically a €50 charge. Starting services alone does not extinguish your withdrawal right.",
  "2.1": "You place the order first; I then have up to seven calendar days to accept it by email. You can withdraw your offer free before that email reaches you. No acceptance within seven days means the offer expires without charge. The order receipt and your downloaded offer copy do not mean I have accepted. Coaching and billing start on the agreed date after acceptance; there is no backdating.",
  "Professional liability insurance": "GVO is the insurer. EFM Ensure! is the insurance contact / intermediary. Worldwide cover remains subject to the policy’s insured activities, limits and exclusions; it does not guarantee that every activity or claim is covered. Your statutory rights and my legal liability are not reduced by the insurance terms.",
  "Access and storage": "Your questionnaire is kept behind app authentication. The accepted contract is also emailed as a PDF attachment; invoices are emailed only if you choose. My local MacBook copies and older versions follow the same retention rules as the corresponding records.",
  "WhatsApp Business": "General coaching messages can use WhatsApp. Sharing health information there is a separate, voluntary choice. If you leave that choice off, we use the app for health information. A consent does not waive your privacy rights or remove the provider’s security duties."
};
const field=(id,label,type='textarea',extra={})=>({id,label,type,...extra});
export const QUESTIONNAIRE_SECTIONS=[
  {
    "id": "starting",
    "title": "Your starting point",
    "fields": [
      {
        "id": "goals",
        "label": "What are your goals, and what’s been getting in the way?",
        "type": "textarea",
        "required": true
      },
      {
        "id": "experience",
        "label": "How long have you been training?",
        "type": "radio",
        "required": true,
        "options": [
          "under1",
          "1to2",
          "3to4",
          "5plus"
        ]
      },
      {
        "id": "age",
        "label": "Age",
        "type": "derived"
      },
      {
        "id": "sex",
        "label": "Sex",
        "type": "radio",
        "required": true,
        "options": [
          "M",
          "F"
        ]
      },
      {
        "id": "heightCm",
        "label": "Height",
        "type": "number",
        "required": true,
        "min": 120,
        "max": 240,
        "health": true
      },
      {
        "id": "weightKg",
        "label": "Current weight",
        "type": "number",
        "required": true,
        "min": 30,
        "max": 350,
        "health": true
      }
    ]
  },
  {
    "id": "health",
    "title": "Health & restrictions",
    "fields": [
      {
        "id": "discussHealth",
        "label": "I’d rather discuss this with you.",
        "type": "checkbox"
      },
      {
        "id": "conditionsYes",
        "label": "Any injury or condition that I should plan around?",
        "type": "radio",
        "required": true,
        "options": [
          "no",
          "yes"
        ]
      },
      {
        "id": "conditions",
        "label": "What should I know?",
        "type": "textarea",
        "showIf": "conditionsYes",
        "showValue": "yes",
        "required": true
      },
      {
        "id": "allergiesYes",
        "label": "Any food allergies or intolerances?",
        "type": "radio",
        "required": true,
        "options": [
          "no",
          "yes"
        ]
      },
      {
        "id": "allergies",
        "label": "Which ones?",
        "type": "textarea",
        "showIf": "allergiesYes",
        "showValue": "yes",
        "required": true
      },
      {
        "id": "medicationsYes",
        "label": "Any medication that might affect training or nutrition?",
        "type": "radio",
        "required": true,
        "options": [
          "no",
          "yes"
        ]
      },
      {
        "id": "medications",
        "label": "What should I know?",
        "type": "textarea",
        "showIf": "medicationsYes",
        "showValue": "yes",
        "required": true
      }
    ]
  },
  {
    "id": "training",
    "title": "Training & your week",
    "fields": [
      {
        "id": "trainingLocation",
        "label": "Where will you train?",
        "type": "checks",
        "required": true,
        "options": [
          "gym",
          "home",
          "other"
        ]
      },
      {
        "id": "gym",
        "label": "Gym name or website",
        "type": "text"
      },
      {
        "id": "elsewhere",
        "label": "Where else?",
        "type": "text"
      },
      {
        "id": "trainingEquipment",
        "label": "What equipment can you use?",
        "type": "textarea"
      },
      {
        "id": "sessions",
        "label": "Sessions per week",
        "type": "stepper",
        "required": true,
        "min": 1,
        "max": 6,
        "step": 1
      },
      {
        "id": "noSessionPreference",
        "label": "No preference",
        "type": "checkbox"
      },
      {
        "id": "sessionMinutes",
        "label": "Time per session",
        "type": "stepper",
        "required": true,
        "min": 15,
        "max": 999,
        "step": 1
      },
      {
        "id": "unlimitedTime",
        "label": "No time limit",
        "type": "checkbox"
      },
      {
        "id": "availabilityRestrictions",
        "label": "Any availability restrictions?",
        "type": "textarea"
      },
      {
        "id": "routine",
        "label": "What does your current training look like?",
        "type": "textarea"
      },
      {
        "id": "exercisePreferences",
        "label": "Any exercises you particularly like or dislike?",
        "type": "textarea"
      },
      {
        "id": "activity",
        "label": "What does a normal day look like for you? Any sport or cardio?",
        "type": "textarea"
      }
    ]
  },
  {
    "id": "nutrition",
    "title": "Food & everyday life",
    "fields": [
      {
        "id": "diet",
        "label": "Do you follow a particular diet?",
        "type": "radio",
        "options": [
          "none",
          "vegetarian",
          "vegan",
          "other"
        ]
      },
      {
        "id": "otherDiet",
        "label": "What should I plan around?",
        "type": "text",
        "showIf": "diet",
        "showValue": "other"
      },
      {
        "id": "mealPlan",
        "label": "What kind of meal plan would you like?",
        "type": "checks",
        "options": [
          "targets",
          "meals",
          "swaps",
          "prep",
          "unsure"
        ]
      },
      {
        "id": "includeFoods",
        "label": "Any foods you’d like included?",
        "type": "textarea"
      },
      {
        "id": "avoidFoods",
        "label": "Any foods you’d rather avoid?",
        "type": "textarea"
      },
      {
        "id": "eating",
        "label": "What do you usually eat?",
        "type": "textarea"
      },
      {
        "id": "equipment",
        "label": "What kitchen equipment can you use?",
        "type": "checks",
        "options": [
          "stove",
          "oven",
          "microwave",
          "airfryer",
          "blender"
        ]
      },
      {
        "id": "calories",
        "label": "Current calories, if you know them",
        "type": "number",
        "min": 500,
        "max": 10000
      },
      {
        "id": "foodBudget",
        "label": "About how much do you spend on food each month?",
        "type": "text"
      },
      {
        "id": "weightTrend",
        "label": "Has your weight changed over the last few weeks?",
        "type": "radio",
        "options": [
          "up",
          "down",
          "stable",
          "unsure"
        ],
        "health": true
      }
    ]
  },
  {
    "id": "finish",
    "title": "Anything else, then review.",
    "fields": [
      {
        "id": "anythingElse",
        "label": "Anything else you’d like me to know?",
        "type": "textarea"
      }
    ]
  }
];
export const ageOn=(birthDate,date)=>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(birthDate||'')) return NaN;
 const birth=new Date(birthDate+'T12:00:00Z');
 if(!Number.isFinite(+birth)||birth.toISOString().slice(0,10)!==birthDate)return NaN;
 const today=new Date(new Date(date).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'})+'T12:00:00Z');let age=today.getUTCFullYear()-birth.getUTCFullYear();
 if(today.getUTCMonth()<birth.getUTCMonth()||(today.getUTCMonth()===birth.getUTCMonth()&&today.getUTCDate()<birth.getUTCDate()))age--;
 return age;
};

export function monthlyPeriod(start,offset=0,offer={}){
 if(offer.billingCycleDays===30){const from=new Date(Date.parse(start)+offset*30*864e5).toISOString().slice(0,10),end=new Date(Date.parse(from)+29*864e5).toISOString().slice(0,10);return {start:from,end};}
 const [y,m,d]=start.split('-').map(Number);
 const at=n=>{const x=new Date(Date.UTC(y,m-1+n,1));x.setUTCDate(Math.min(d,new Date(Date.UTC(x.getUTCFullYear(),x.getUTCMonth()+1,0)).getUTCDate()));return x;};
 return {start:at(offset).toISOString().slice(0,10),end:new Date(+at(offset+1)-864e5).toISOString().slice(0,10)};
}
