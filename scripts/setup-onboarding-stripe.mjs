import Stripe from 'stripe';
import { writeFile } from 'node:fs/promises';
const key=process.env.STRIPE_SECRET_KEY;
if(!key)throw new Error('Set STRIPE_SECRET_KEY in this terminal first. Do not put the key in Git.');
if(!key.startsWith('sk_test_')&&!process.argv.includes('--live'))throw new Error('Use a Stripe test key first. Add --live only when you intend to configure live Stripe objects.');
const stripe=new Stripe(key),settings={mode:key.startsWith('sk_test_')?'test':'live'};
for(const definition of [
 {id:'mg_coaching_support_v1',name:'Individual coaching support',key:'STRIPE_MONTHLY_PRICE_ID',lookup:'mg_coaching_eur_monthly_v1',amount:20000,recurring:true},
 {id:'mg_coaching_support_v1',name:'Individual coaching support',key:'STRIPE_FIRST_MONTH_PRICE_ID',lookup:'mg_coaching_eur_first_support_v1',amount:15000,recurring:true},
 {id:'mg_initial_assessment_v1',name:'Initial assessment and individual starting plan',key:'STRIPE_ASSESSMENT_PRICE_ID',lookup:'mg_coaching_eur_assessment_v1',amount:5000,recurring:false}
]){
 let product;try{product=await stripe.products.retrieve(definition.id);}catch(error){if(error.statusCode!==404)throw error;product=await stripe.products.create({id:definition.id,name:definition.name});}
 let price=(await stripe.prices.list({lookup_keys:[definition.lookup],active:true,limit:10})).data[0];
 if(!price)price=await stripe.prices.create({product:product.id,currency:'eur',unit_amount:definition.amount,...(definition.recurring?{recurring:{interval:'month'}}:{}),lookup_key:definition.lookup},{idempotencyKey:'onboarding-price-'+definition.lookup});
 if(price.unit_amount!==definition.amount||price.currency!=='eur'||(definition.recurring&&price.recurring?.interval!=='month'))throw new Error('A saved Stripe price differs from the contract. Review it before proceeding.');
 settings[definition.key]=price.id;
}
await writeFile(new URL('../onboarding-stripe-settings.json',import.meta.url),JSON.stringify(settings,null,2)+'\n');
console.log('Stripe prices prepared. Add these values to Cloudflare Worker variables:');
for(const [name,value] of Object.entries(settings))if(name.startsWith('STRIPE_'))console.log(name+'='+value);
console.log('Create a webhook for /api/onboarding/stripe-webhook with checkout.session.completed, invoice.paid, invoice.payment_failed, invoice.payment_action_required, customer.subscription.created, customer.subscription.updated and customer.subscription.deleted. Set its signing secret as STRIPE_WEBHOOK_SECRET.');
