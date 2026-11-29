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
const CASHIER_ROLE='1575711781945475183';
const cashier=async u=>{if(!discord(u))return false;try{return (await c.member(u.id)).roles.includes(CASHIER_ROLE)}catch{return false}};
const quoteRows=rows=>{
 if(!Array.isArray(rows)||!rows.length||rows.length>items.length)return null;
 const seen=new Set(),out=[];
 for(const row of rows){if(!row||typeof row.id!=='string'||seen.has(row.id)||!Number.isInteger(row.quantity)||row.quantity<1||row.quantity>20)return null;const i=items.find(x=>x.id===row.id);if(!i)return null;seen.add(row.id);out.push({id:i.id,quantity:row.quantity,price:i.price})}
 if((out.find(r=>r.id==='bot_hosting')?.quantity||0)<(out.find(r=>r.id==='bot')?.quantity||0))return null;
 return out;
};
const quoteFrom=token=>{if(typeof token!=='string'||token.length>6000)return null;const q=c.unseal(token);if(q?.kind!=='cashier_quote')return null;const rows=quoteRows(q.rows);if(!rows||rows.some((r,n)=>r.price!==q.rows[n].price))return null;return {...q,rows}};
const totals=rows=>{let once=0,monthly=0;for(const r of rows){const i=items.find(x=>x.id===r.id);if(i.monthly)monthly+=r.price*r.quantity;else once+=r.price*r.quantity}return {once,monthly,total:once+monthly}};
const safeLive=()=>c.E.STRIPE_SECRET_KEY?.startsWith('sk_test_')||c.E.STRIPE_SECRET_KEY?.startsWith('rk_test_')||c.E.ENABLE_LIVE_PAYMENTS==='true';
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 const action=req.query.action;
 try{
 if(action==='session'&&req.method==='GET'){const u=await c.authorizedSession(req);return res.json({signedIn:!!u,provider:u?(google(u)?'google':'discord'):null});}
 if(action==='catalog'&&req.method==='GET'){
 const list=await Promise.all(items.map(async i=>{try{const p=await getPrice(i);return {...i,available:!!p,amount:i.price}}catch{return {...i,available:false,amount:i.price}}}));
 return res.json(list);
 }
 if(action==='quote'&&req.method==='GET'){
 const q=quoteFrom(req.query.token);if(!q)return c.fail(res,400,'This quote is invalid, expired or prices changed. Ask the studio for a new link.');
 return res.json({rows:q.rows.map(r=>({...r,name:items.find(i=>i.id===r.id).name,monthly:items.find(i=>i.id===r.id).monthly})),...totals(q.rows),expires:q.exp});
 }
 const u=await c.authorizedSession(req);if(!u)return c.fail(res,401,'Sign in with Google or Discord first');
 if(req.method==='POST'&&req.headers.origin!==c.origin())return c.fail(res,403,'Invalid origin');
 if(action==='cashier'&&req.method==='GET'){if(!await cashier(u))return c.fail(res,403,'Cashier role required. Sign in with your authorized Discord account.');return res.json({authorized:true})}
 if(action==='cashier'&&req.method==='POST'){
 if(!await cashier(u))return c.fail(res,403,'Cashier role required');
 const rows=quoteRows(req.body?.rows);if(!rows)return c.fail(res,400,'Invalid order. Select quantities from 1 to 20 and one monthly bot hosting plan for each new bot.');
 for(const r of rows){if(!await getPrice(items.find(i=>i.id===r.id)))return c.fail(res,409,'A selected product is unavailable');}
 const exp=Date.now()+7*86400000,token=c.seal({kind:'cashier_quote',rows,exp,cashier:u.id});
 return res.json({url:c.origin()+'/quote?token='+encodeURIComponent(token),...totals(rows),expires:exp});
 }
 if(action==='account'&&req.method==='GET'){
 let verified=null,linkedDiscord=null,linkAvailable=false;if(discord(u))try{verified=(await c.member(u.id)).roles.includes(c.CLIENT_ROLE_ID)}catch{}if(google(u)&&c.E.NEXORA_DISCORD_LINK_ENABLED==='true')try{const links=require('../lib/discord-links');linkAvailable=links.enabled();linkedDiscord=await links.get(u.id);if(linkedDiscord)verified=(await c.member(linkedDiscord)).roles.includes(c.CLIENT_ROLE_ID)}catch{}
 let billing=[],billingAvailable=true;
 try{for(const cust of await customers(u)){
 const q=new URLSearchParams({customer:cust.id,status:'all',limit:'100'});
 const r=await c.stripe('/subscriptions?'+q);
 billing.push({customer:cust.id,subscriptions:r.data.map(s=>({id:s.id,status:s.status,cancelAtPeriodEnd:s.cancel_at_period_end,items:s.items.data.map(x=>({name:items.find(i=>c.E[i.env]===x.price.id)?.name||'Monthly service',amount:x.price.unit_amount,quantity:x.quantity}))}))});
 }}catch{billingAvailable=false}
 let renewals=[];if(require('../lib/renewals').enabled())try{await require('../lib/renewals').remember(u,/^([sr]k)_test_/.test(c.E.STRIPE_SECRET_KEY||''));renewals=await require('@neondatabase/serverless').neon(c.E.NEXORA_STAFF_DATABASE_URL).query("SELECT subscription_id,deadline,state,amount_cents FROM nx_renewals WHERE owner_id=$1 AND test=$2 AND state IN ('grace','overdue') ORDER BY deadline LIMIT 100",[u.id,/^([sr]k)_test_/.test(c.E.STRIPE_SECRET_KEY||'')]);}catch{}return res.json({renewals,name:u.name,provider:google(u)?'google':'discord',verified,linkedDiscord:!!linkedDiscord,linkAvailable,billing,billingAvailable,cashier:await cashier(u)});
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
 if(discord(u)){if(!c.CLIENT_ROLE_ID)return c.fail(res,503,'Client role not configured');try{await c.member(u.id)}catch{return c.fail(res,409,'Join the Nexora Discord server before purchasing.')}}
 let rows,q=null;
 if(req.body?.quote!==undefined){q=quoteFrom(req.body.quote);if(!q)return c.fail(res,400,'Quote is invalid or expired');rows=q.rows;}
 else{const ids=req.body?.items,err=items.validate(ids);if(err)return c.fail(res,400,err);rows=ids.map(id=>({id,quantity:1}));}
 const selected=rows.map(r=>items.find(i=>i.id===r.id)),monthly=selected.some(i=>i.monthly);
 const p=new URLSearchParams({mode:monthly?'subscription':'payment',success_url:c.origin()+'/success?session_id={CHECKOUT_SESSION_ID}',cancel_url:c.origin()+'/cart',client_reference_id:u.id,['metadata['+identityKey(u)+']']:u.id,'metadata[studio]':'nexora','automatic_tax[enabled]':'false'});
 for(let n=0;n<selected.length;n++){const pr=await getPrice(selected[n]);if(!pr)return c.fail(res,409,'Product unavailable');p.set('line_items['+n+'][price]',pr.id);p.set('line_items['+n+'][quantity]',String(rows[n].quantity))}
 p.set('customer',await customer(u));if(q){p.set('metadata[cashier_id]',q.cashier);p.set('metadata[order_source]','cashier_quote');}
 if(monthly){p.set('payment_method_types[0]','card');await require('../lib/renewals').remember(u,/^([sr]k)_test_/.test(c.E.STRIPE_SECRET_KEY||''));p.set('subscription_data[metadata]['+identityKey(u)+']',u.id);p.set('subscription_data[metadata][studio]','nexora')}
 const s=await c.stripe('/checkout/sessions',p);return res.json({url:s.url});
 }
 if(action==='confirm'&&req.method==='POST'){
 const id=req.body?.id;if(typeof id!=='string'||!/^cs_(test|live)_[A-Za-z0-9]+$/.test(id))return c.fail(res,400,'Invalid session');
 const s=await c.stripe('/checkout/sessions/'+encodeURIComponent(id));
 if(s.metadata?.studio!=='nexora'||s.metadata[identityKey(u)]!==u.id||s.client_reference_id!==u.id)return c.fail(res,403,'Not your order');
 if(s.payment_status!=='paid'||s.status!=='complete'||s.amount_total<=0)return res.json({paid:false});
 let verified=false;if(s.livemode&&discord(u)){try{await c.grant(u.id);verified=true}catch{}}else if(s.livemode&&google(u)&&c.E.NEXORA_DISCORD_LINK_ENABLED==='true'){try{verified=await require('../lib/discord-links').grantForPayment(s)}catch{}}
 return res.json({paid:true,verified,test:!s.livemode,amount:s.amount_total,currency:s.currency,subscription:s.mode==='subscription',provider:google(u)?'google':'discord'});
 }
 return c.fail(res,404,'Not found');
 }catch(e){console.error('Nexora shop failure',{action:typeof action==='string'?action.slice(0,40):'unknown',stripeStatus:e.stripeStatus||null,stripeCode:e.stripeCode||null,stripeRequestId:e.stripeRequestId||null});return c.fail(res,503,action==='checkout'?'Checkout could not start. Please retry or contact Nexora support.':'Service temporarily unavailable')}
};
