const c=require('../lib/common'),items=require('../lib/catalog');
const validPrice=(p,i)=>p.active&&p.currency==='usd'&&p.unit_amount===i.price&&(i.monthly?p.type==='recurring'&&p.recurring?.interval==='month'&&p.recurring?.interval_count===1:p.type==='one_time');
const getPrice=async i=>{const id=c.E[i.env];if(!id)return null;const p=await c.stripe('/prices/'+encodeURIComponent(id));return validPrice(p,i)?p:null};
const google=u=>u.provider==='google'&&/^google_[a-zA-Z0-9_-]{1,100}$/.test(u.id);
const discord=u=>!u.provider&&/^\d{15,22}$/.test(u.id);
const identityKey=u=>google(u)?'account_id':'discord_id';
const customers=async u=>{
 if(!google(u)&&!discord(u))throw Error('Invalid account');
 const key=identityKey(u);
 const q=new URLSearchParams({query:"metadata['"+key+"']:'"+u.id+"' AND metadata['studio']:'nexora'",limit:'100'});
 const r=await c.stripe('/customers/search?'+q);
 return r.data.filter(x=>!x.deleted&&x.metadata?.[key]===u.id&&x.metadata?.studio==='nexora');
};
const customer=async u=>{
 const found=await customers(u);
 if(found.length)return found[0].id;
 const p=new URLSearchParams({name:u.name,['metadata['+identityKey(u)+']']:u.id,'metadata[studio]':'nexora'});
 return (await c.stripe('/customers',p,'nexora-customer-v1-'+u.id)).id;
};
const safeLive=()=>c.E.STRIPE_SECRET_KEY?.startsWith('sk_test_')||c.E.STRIPE_SECRET_KEY?.startsWith('rk_test_')||c.E.ENABLE_LIVE_PAYMENTS==='true';
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 const action=req.query.action;
 try{
 if(action==='catalog'&&req.method==='GET'){
 const list=await Promise.all(items.map(async i=>{try{const p=await getPrice(i);return {...i,available:!!p,amount:i.price}}catch{return {...i,available:false,amount:i.price}}}));
 return res.json(list);
 }
 const u=c.session(req);if(!u)return c.fail(res,401,'Sign in with Google or Discord first');
 if(req.method==='POST'&&req.headers.origin!==c.origin())return c.fail(res,403,'Invalid origin');
 if(action==='account'&&req.method==='GET'){
 let verified=null;if(discord(u))try{verified=(await c.member(u.id)).roles.includes(c.E.DISCORD_CLIENT_ROLE_ID)}catch{}
 let billing=[],billingAvailable=true;
 try{for(const cust of await customers(u)){
 const q=new URLSearchParams({customer:cust.id,status:'all',limit:'100'});
 const r=await c.stripe('/subscriptions?'+q);
 billing.push({customer:cust.id,subscriptions:r.data.map(s=>({id:s.id,status:s.status,cancelAtPeriodEnd:s.cancel_at_period_end,items:s.items.data.map(x=>({name:items.find(i=>c.E[i.env]===x.price.id)?.name||'Monthly service',amount:x.price.unit_amount,quantity:x.quantity}))}))});
 }}catch{billingAvailable=false}
 return res.json({name:u.name,provider:google(u)?'google':'discord',verified,billing,billingAvailable});
 }
 if(action==='portal'&&req.method==='POST'){
 const id=req.body?.customer;
 if(typeof id!=='string'||!(await customers(u)).some(x=>x.id===id))return c.fail(res,403,'Billing account not found');
 const p=new URLSearchParams({customer:id,return_url:c.origin()+'/account'});
 if(c.E.STRIPE_PORTAL_CONFIGURATION)p.set('configuration',c.E.STRIPE_PORTAL_CONFIGURATION);
 const s=await c.stripe('/billing_portal/sessions',p);return res.json({url:s.url});
 }
 if(action==='checkout'&&req.method==='POST'){
 if(!safeLive())return c.fail(res,503,'Live checkout is not enabled');
 if(!google(u)&&!discord(u))return c.fail(res,403,'Invalid account');
 if(discord(u)){if(!c.E.DISCORD_CLIENT_ROLE_ID)return c.fail(res,503,'Client role not configured');try{await c.member(u.id)}catch{return c.fail(res,409,'Join the Nexora Discord server before purchasing.')}}
 const ids=req.body?.items,err=items.validate(ids);
 if(err)return c.fail(res,400,err);
 const selected=ids.map(id=>items.find(i=>i.id===id)),monthly=selected.some(i=>i.monthly);
 const p=new URLSearchParams({mode:monthly?'subscription':'payment',success_url:c.origin()+'/success?session_id={CHECKOUT_SESSION_ID}',cancel_url:c.origin()+'/cart',client_reference_id:u.id,['metadata['+identityKey(u)+']']:u.id,'metadata[studio]':'nexora','payment_method_types[0]':'card','automatic_tax[enabled]':'false'});
 for(let n=0;n<selected.length;n++){const pr=await getPrice(selected[n]);if(!pr)return c.fail(res,409,'Product unavailable');p.set('line_items['+n+'][price]',pr.id);p.set('line_items['+n+'][quantity]','1')}
 p.set('customer',await customer(u));
 if(monthly){p.set('subscription_data[metadata]['+identityKey(u)+']',u.id);p.set('subscription_data[metadata][studio]','nexora')}
 const s=await c.stripe('/checkout/sessions',p);return res.json({url:s.url});
 }
 if(action==='confirm'&&req.method==='POST'){
 const id=req.body?.id;if(typeof id!=='string'||!/^cs_(test|live)_[A-Za-z0-9]+$/.test(id))return c.fail(res,400,'Invalid session');
 const s=await c.stripe('/checkout/sessions/'+encodeURIComponent(id));
 if(s.metadata?.studio!=='nexora'||s.metadata[identityKey(u)]!==u.id||s.client_reference_id!==u.id)return c.fail(res,403,'Not your order');
 if(s.payment_status!=='paid'||s.status!=='complete'||s.amount_total<=0)return res.json({paid:false});
 let verified=false;if(s.livemode&&discord(u)){try{await c.grant(u.id);verified=true}catch{}}
 return res.json({paid:true,verified,test:!s.livemode,amount:s.amount_total,currency:s.currency,subscription:s.mode==='subscription',provider:google(u)?'google':'discord'});
 }
 return c.fail(res,404,'Not found');
 }catch{return c.fail(res,503,'Service temporarily unavailable')}
};
