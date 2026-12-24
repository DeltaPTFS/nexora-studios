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
const cashier=async u=>{if(!discord(u))return false;try{return (await c.memberForSession(u)).roles.includes(CASHIER_ROLE)}catch{return false}};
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
 if(action==='panel_access'&&req.method==='GET'){const u=await c.authorizedSession(req);if(!u||!discord(u))return res.json({signedIn:!!u,staff:false,leadership:false,founder:false});const s=require('../lib/staff'),o=require('../lib/owner');let m;try{m=await c.memberForSession(u)}catch(e){if(e.discordStatus===404)return res.json({signedIn:true,provider:'discord',staff:false,leadership:false,founder:false});return res.status(503).json({signedIn:true,provider:'discord',error:'Discord role verification is temporarily unavailable. Reconnect Discord or retry.'})}const roles=Array.isArray(m.roles)?m.roles:[];const founder=roles.includes(o.FOUNDER_ROLE);const staff=s.staffRoles(roles);return res.json({signedIn:true,provider:'discord',staff,leadership:s.reviewRoles(roles),founder,staffEnabled:s.enabled(),ownerEnabled:o.enabled()});}
 if(action==='session'&&req.method==='GET'){const u=await c.authorizedSession(req),links=require('../lib/discord-links');const a=u?await require('../lib/unified-account').resolve(u):null;return res.json({signedIn:!!u,provider:u?(google(u)?'google':'discord'):null,discordLinked:!!a?.linked,linkAvailable:links.enabled(),emailAvailable:!!(a&&require('../lib/projects').verifiedEmail(a.customer))});}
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
 const unified=await require('../lib/unified-account').resolve(u),client=unified.customer;const allCustomers=async()=>{const lists=await Promise.all(unified.ids.map(id=>customers(id===client.id?client:{id,provider:id.startsWith('google_')?'google':undefined,name:u.name})));return [...new Map(lists.flat().map(x=>[x.id,x])).values()]}; if(action==='account'&&req.method==='GET'){
 let verified=null,linkedDiscord=null,roleStatus='not_applicable',founder=false,staffAccess=false,cashierAccess=false;
 if(discord(u)){try{const m=await c.memberForSession(u);const roles=Array.isArray(m.roles)?m.roles:[];roleStatus='verified';verified=roles.includes(c.CLIENT_ROLE_ID);founder=roles.includes(require('../lib/owner').FOUNDER_ROLE);staffAccess=require('../lib/staff').staffRoles(roles);cashierAccess=roles.includes(CASHIER_ROLE)}catch(e){roleStatus=e.discordStatus===404?'member_or_guild_not_found':e.discordStatus===401?'bot_token_rejected':e.discordStatus===403?'bot_access_denied':e.discordStatus===0?'bot_not_configured':'lookup_failed'}}
 if(google(u)&&require('../lib/discord-links').enabled())try{linkedDiscord=await require('../lib/discord-links').get(u.id);if(linkedDiscord)verified=(await c.member(linkedDiscord)).roles.includes(c.CLIENT_ROLE_ID)}catch{}
 let billing=[],billingAvailable=true;
 try{for(const cust of await allCustomers()){
 const q=new URLSearchParams({customer:cust.id,status:'all',limit:'100','expand[0]':'data.default_payment_method','expand[1]':'data.default_source'});
 const r=await c.stripe('/subscriptions?'+q);
 let cards=[],cardAvailable=true;
 const methods=new Map();
 const add=(v)=>{if(!v||typeof v!=='object'||typeof v.id!=='string')return null;const card=v.type==='card'?v.card:v.object==='card'?v:v.type==='card'&&v.card?v.card:null;if(!card||!/^\d{4}$/.test(card.last4||'')||!card.brand)return null;const owner=typeof v.customer==='string'?v.customer:v.customer?.id;if(owner!==cust.id)return null;const safe={brand:String(card.brand).slice(0,40),last4:card.last4};methods.set(v.id,safe);return safe};
 const methodId=v=>typeof v==='string'?v:v?.id;
 try{const list=await c.stripe('/payment_methods?'+new URLSearchParams({customer:cust.id,type:'card',limit:'100'}));for(const v of list.data||[])add(v);if(list.has_more)cardAvailable=false}catch{cardAvailable=false}
 let customerDefault=cust.invoice_settings?.default_payment_method||cust.default_source;
 if(customerDefault&&!methods.has(methodId(customerDefault))){try{const full=await c.stripe('/customers/'+encodeURIComponent(cust.id)+'?expand%5B0%5D=invoice_settings.default_payment_method&expand%5B1%5D=default_source');customerDefault=full.invoice_settings?.default_payment_method||full.default_source;add(customerDefault)}catch{cardAvailable=false}}
 const names=new Map();
 const subscriptions=await Promise.all(r.data.map(async sub=>{
 const chosen=sub.default_payment_method||sub.default_source||customerDefault;const card=add(chosen)||methods.get(methodId(chosen))||null;
 const lines=await Promise.all(sub.items.data.map(async x=>{const price=x.price||{},known=items.find(i=>c.E[i.env]===price.id);let name=known?.name||price.nickname||'';if(!name&&typeof price.product==='string'&&/^prod_[a-zA-Z0-9]+$/.test(price.product)){if(!names.has(price.product))names.set(price.product,c.stripe('/products/'+encodeURIComponent(price.product)).then(p=>p.name||'Monthly service').catch(()=> 'Monthly service'));name=await names.get(price.product)}else if(!name&&price.product?.name)name=price.product.name;name=name||'Monthly service';const key=(known?.id||name).toLowerCase();const icon=key.includes('maintenance')?'wrench':key.includes('bot')?'bot':key.includes('website')||key.includes('web_')?'globe':key.includes('application')||key.includes('app_')?'smartphone':key.includes('hosting')?'server':'package';return {name,icon,amount:Number.isSafeInteger(price.unit_amount)?price.unit_amount:null,quantity:x.quantity||1,interval:price.recurring?.interval||'month',intervalCount:price.recurring?.interval_count||1}}));
 return {id:sub.id,status:sub.status,cancelAtPeriodEnd:sub.cancel_at_period_end,card,items:lines};}));
 cards=Array.from(methods.values());
 billing.push({customer:cust.id,subscriptions,cards,cardAvailable});
 }}catch{billingAvailable=false}
 let renewals=[];if(require('../lib/renewals').enabled())try{await require('../lib/renewals').remember(client,/^([sr]k)_test_/.test(c.E.STRIPE_SECRET_KEY||''));renewals=await require('@neondatabase/serverless').neon(c.E.NEXORA_STAFF_DATABASE_URL).query("SELECT subscription_id,deadline,state,amount_cents FROM nx_renewals WHERE owner_id=ANY($1::text[]) AND test=$2 AND state IN ('grace','overdue') ORDER BY deadline LIMIT 100",[unified.ids,/^([sr]k)_test_/.test(c.E.STRIPE_SECRET_KEY||'')]);}catch{}return res.json({renewals,name:client.name,discordName:unified.linked&&discord(u)?u.name:null,linked:unified.linked,emailAvailable:!!require('../lib/projects').verifiedEmail(client),linkAvailable:require('../lib/discord-links').enabled(),provider:google(u)?'google':'discord',verified,roleStatus,founder,staffAccess,billing,billingAvailable,cashier:cashierAccess,ownerEnabled:require('../lib/owner').enabled(),staffEnabled:require('../lib/staff').enabled()});
 }
 if(action==='portal'&&req.method==='POST'){
 const id=req.body?.customer;
 if(typeof id!=='string'||!(await allCustomers()).some(x=>x.id===id))return c.fail(res,403,'Billing account not found');
 const p=new URLSearchParams({customer:id,return_url:c.origin()+'/account'});
 if(c.E.STRIPE_PORTAL_CONFIGURATION)p.set('configuration',c.E.STRIPE_PORTAL_CONFIGURATION);
 const s=await c.stripe('/billing_portal/sessions',p);return res.json({url:s.url});
 }
 if(action==='checkout'&&req.method==='POST'){
 if(!safeLive())return c.fail(res,503,'Live checkout is not enabled');
 if(!require('../lib/projects').verifiedEmail(client))return c.fail(res,403,'Verified Google sign-in required to place an order');
 let rows,q=null;
 if(req.body?.quote!==undefined){q=quoteFrom(req.body.quote);if(!q)return c.fail(res,400,'Quote is invalid or expired');rows=q.rows;}
 else{return c.fail(res,409,'Place your order in the Orders workspace so staff can review your brief.');}
 const selected=rows.map(r=>items.find(i=>i.id===r.id)),monthly=selected.some(i=>i.monthly);
 const p=new URLSearchParams({mode:monthly?'subscription':'payment',success_url:c.origin()+'/success?session_id={CHECKOUT_SESSION_ID}',cancel_url:c.origin()+'/cart',client_reference_id:client.id,['metadata['+identityKey(client)+']']:client.id,'metadata[studio]':'nexora','automatic_tax[enabled]':'false'});
 for(let n=0;n<selected.length;n++){const pr=await getPrice(selected[n]);if(!pr)return c.fail(res,409,'Product unavailable');p.set('line_items['+n+'][price]',pr.id);p.set('line_items['+n+'][quantity]',String(rows[n].quantity))}
 p.set('customer',await customer(client));if(google(client)&&typeof client.name==='string')p.set('metadata[google_account_name]',client.name.slice(0,150));p.set('metadata[verified_email]',require('../lib/projects').verifiedEmail(client));const linked=await require('../lib/order-notices').snapshot(client.id);if(linked)p.set('metadata[notification_discord_id]',linked);if(q){p.set('metadata[cashier_id]',q.cashier);p.set('metadata[order_source]','cashier_quote');}
 await require('../lib/renewals').remember(client,/^([sr]k)_test_/.test(c.E.STRIPE_SECRET_KEY||''));
 // Use Dashboard-managed dynamic payment methods; payment_method_types was removed in Stripe 2026-09-30.endive.
 if(monthly){p.set('subscription_data[metadata]['+identityKey(client)+']',client.id);p.set('subscription_data[metadata][studio]','nexora')}
 const s=await c.stripe('/checkout/sessions',p);return res.json({url:s.url});
 }
 if(action==='confirm'&&req.method==='POST'){
 const id=req.body?.id;if(typeof id!=='string'||!/^cs_(test|live)_[A-Za-z0-9]+$/.test(id))return c.fail(res,400,'Invalid session');
 const s=await c.stripe('/checkout/sessions/'+encodeURIComponent(id));
 const owner=s.client_reference_id,identity=owner?.startsWith('google_')?'account_id':'discord_id';if(s.metadata?.studio!=='nexora'||!unified.ids.includes(owner)||s.metadata[identity]!==owner)return c.fail(res,403,'Not your order');
 if(s.payment_status!=='paid'||s.status!=='complete'||s.amount_total<=0)return res.json({paid:false});
 let verified=false;if(s.livemode&&identity==='discord_id'){try{await c.grant(owner);verified=true}catch{}}else if(s.livemode&&identity==='account_id'&&c.E.NEXORA_DISCORD_LINK_ENABLED==='true'){try{verified=await require('../lib/discord-links').grantForPayment(s)}catch{}}
 return res.json({paid:true,verified,test:!s.livemode,amount:s.amount_total,currency:s.currency,subscription:s.mode==='subscription',provider:identity==='account_id'?'google':'discord'});
 }
 return c.fail(res,404,'Not found');
 }catch(e){console.error('Nexora shop failure',{action:typeof action==='string'?action.slice(0,40):'unknown',stripeStatus:e.stripeStatus||null,stripeCode:e.stripeCode||null,stripeRequestId:e.stripeRequestId||null});return c.fail(res,503,action==='checkout'?'Checkout could not start. Please retry or contact Nexora support.':'Service temporarily unavailable')}
};

