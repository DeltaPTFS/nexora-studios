const crypto=require('node:crypto'),c=require('../lib/common'),s=require('../lib/staff'),p=require('../lib/projects'),cat=require('../project-catalog');
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const fields='id,order_number,project_name,requirements,quote,status,test,created_at,updated_at';
async function reviewer(u){try{const a=await s.access(u);return !!a?.review}catch{return false}}
async function notifier(u){return await reviewer(u)||await require('../lib/owner').founder(u)}
async function stripeCustomer(u){
 const key=u.provider==='google'?'account_id':'discord_id';
 const query=new URLSearchParams({query:"metadata['"+key+"']:'"+u.id+"' AND metadata['studio']:'nexora'",limit:'100'});
 const r=await c.stripe('/customers/search?'+query);const existing=r.data.find(x=>!x.deleted&&x.metadata?.[key]===u.id&&x.metadata?.studio==='nexora');
 if(existing)return existing.id;
 const form=new URLSearchParams({name:u.name,['metadata['+key+']']:u.id,'metadata[studio]':'nexora'});
 return (await c.stripe('/customers',form,'nexora-customer-v1-'+u.id)).id;
}

// Approval creates the customer-specific Stripe session; payment remains a separate customer action.
async function prepareCheckout(q,row){
 if(!await require('../lib/operations').allowed('checkout',q)){const e=Error('New checkout sessions are paused by studio operations.');e.operationPaused=true;throw e;}
 if(!row.test||!/^([sr]k)_test_/.test(c.E.STRIPE_SECRET_KEY||''))throw Error('Sandbox Stripe key required');
 const previous=row.checkout_id,quote=row.quote,monthly=quote.monthly>0,isGoogle=row.owner_id.startsWith('google_'),key=isGoogle?'account_id':'discord_id';
 const lines=[[quote.service,quote.dev,false],['Managed hosting',quote.host,true],['Maintenance',quote.maintenance,true]].filter(x=>x[1]>0);
 if(!lines.length||lines.some(x=>!Number.isSafeInteger(x[1])||x[1]<1)||lines.reduce((n,x)=>n+x[1],0)!==quote.total||lines.filter(x=>x[2]).reduce((n,x)=>n+x[1],0)!==quote.monthly)throw Error('Stored quote totals do not match');
 const valid=session=>session&&session.livemode===false&&session.client_reference_id===row.owner_id&&session.metadata?.studio==='nexora'&&session.metadata?.project_id===row.id&&session.metadata?.[key]===row.owner_id&&session.currency==='usd'&&session.amount_total===quote.total&&session.mode===(monthly?'subscription':'payment');
 const save=async session=>{
  if(!valid(session)||session.status!=='open'||!session.url)throw Error('Invalid Stripe checkout');
  const changed=await q.query("UPDATE nx_projects SET status='checkout_pending',checkout_started=now(),checkout_id=$2,checkout_url=$3,updated_at=now() WHERE id=$1 AND status IN ('approved','checkout_pending') AND checkout_id IS NOT DISTINCT FROM $4::text RETURNING id",[row.id,session.id,session.url,previous||null]);
  if(!changed.length){const [current]=await q.query('SELECT checkout_id,status FROM nx_projects WHERE id=$1',[row.id]);if(current?.checkout_id!==session.id||current.status!=='checkout_pending')return null;}
  return session;
 };
 let stage='existing checkout';
 try{
 if(previous){
  const old=await c.stripe('/checkout/sessions/'+encodeURIComponent(previous));
  if(!valid(old))throw Error('Checkout ownership or amount mismatch');
  if(old.status==='open'&&old.url)return save(old);
  if(old.status!=='expired')return null;
 }
 stage='customer lookup';
 const owner={id:row.owner_id,provider:isGoogle?'google':undefined,name:row.customer_name||row.project_name,email:row.email};
 const customerId=await stripeCustomer(owner);
 // A previous checkout call may have succeeded at Stripe before our database saved its ID.
 // Recover it rather than issuing a second payable link.
 stage='checkout recovery';
 let after=null;
 for(let page=0;page<10;page++){
  const params=new URLSearchParams({customer:customerId,limit:'100'});if(after)params.set('starting_after',after);
  const list=await c.stripe('/checkout/sessions?'+params);
  if(!Array.isArray(list.data))throw Error('Stripe session list unavailable');
  const matching=list.data.filter(x=>x.metadata?.project_id===row.id&&x.status!=='expired');
  if(matching.some(x=>!valid(x)))throw Error('Existing checkout does not match approved quote');
  const paid=matching.find(x=>x.status==='complete');
  if(paid){if(paid.payment_status==='paid'&&previous===paid.id)await p.paidCheckout(paid);return null;}
  const open=matching.find(x=>x.status==='open'&&x.url);if(open)return save(open);
  if(!list.has_more)break;
  after=list.data.at(-1)?.id;if(!after||page===9)throw Error('Checkout recovery requires manual review');
 }
 stage='checkout creation';
 const form=new URLSearchParams({mode:monthly?'subscription':'payment',success_url:c.origin()+'/success?session_id={CHECKOUT_SESSION_ID}',cancel_url:c.origin()+'/projects',client_reference_id:row.owner_id,'metadata[studio]':'nexora','metadata[project_id]':row.id,['metadata['+key+']']:row.owner_id,customer:customerId});
 // Stripe 2026-09-30.endive removed payment_method_types; use Dashboard-managed dynamic methods.
 // Google name is retrieved from the project database in order logs. Keep checkout parameters stable across retries.
 if(monthly){await require('../lib/renewals').remember(owner,row.test);form.set('subscription_data[metadata][studio]','nexora');form.set('subscription_data[metadata][project_id]',row.id);form.set('subscription_data[metadata]['+key+']',row.owner_id)}
 lines.forEach(([name,amount,recurring],i)=>{const k='line_items['+i+']';form.set(k+'[quantity]','1');form.set(k+'[price_data][currency]','usd');form.set(k+'[price_data][unit_amount]',String(amount));form.set(k+'[price_data][product_data][name]',name);if(recurring)form.set(k+'[price_data][recurring][interval]','month')});
 const session=await c.stripe('/checkout/sessions',form,'nx-auto-checkout-v3-'+row.id+'-'+(previous||'initial'));
 return await save(session);
 }catch(e){e.checkoutStage=stage;throw e;}
}

module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');try{
 if(!['GET','POST'].includes(req.method))return c.fail(res,405,'Method not allowed');
 const u=await c.authorizedSession(req);if(!u)return c.fail(res,401,'Sign in first');
 if(!(u.provider==='google'&&/^google_[a-zA-Z0-9_-]{1,100}$/.test(u.id))&&!(!u.provider&&/^\d{15,22}$/.test(u.id)))return c.fail(res,403,'Invalid account');
 if(!p.enabled())return c.fail(res,503,'Project ordering is not configured: '+[!s.enabled()?'NEXORA_STAFF_ENABLED':null,String(c.E.NEXORA_PROJECTS_ENABLED||'').trim().toLowerCase()!=='true'?'NEXORA_PROJECTS_ENABLED':null].filter(Boolean).join(', ')+' must be true in Production.');
 if(!c.E.NEXORA_STAFF_DATABASE_URL)return c.fail(res,503,'Project database connection is missing. Contact Nexora support.');
 if(req.method==='POST'&&req.headers.origin!==c.origin())return c.fail(res,403,'Invalid origin');
 const q=s.db(),test=s.mode(),b=req.body||{};await p.recoverEmail(q,u,test);
 if(req.method==='GET'){
 const own=await q.query('SELECT '+fields+' FROM nx_projects WHERE owner_id=$1 AND test=$2 ORDER BY created_at DESC LIMIT 100',[u.id,test]);const founder=await require('../lib/owner').founder(u),review=founder||await reviewer(u),notify=review;
 const queue=notify?await q.query("SELECT "+fields+",email,checkout_id,notification_discord_id,owner_id FROM nx_projects WHERE test=$1 AND status IN ('requested','approved','checkout_pending','paid','in_progress','ready','declined') ORDER BY created_at DESC LIMIT 100",[test]):[];
 const completed=own.length?await q.query("SELECT order_id,completed_at,message FROM nx_order_completions WHERE kind='project' AND test=$1 AND order_id=ANY($2::text[])",[test,own.map(x=>x.id)]):[];for(const row of own)row.completion=completed.find(x=>x.order_id===row.id)||null;
 const ids=[...new Set([...own,...queue].map(x=>x.id))];if(ids.length){const mail=await q.query('SELECT project_id,event,sent_at,attempts,last_error FROM nx_project_mail WHERE project_id=ANY($1::uuid[]) ORDER BY created_at',[ids]);for(const row of [...own,...queue])row.emailLog=mail.filter(x=>x.project_id===row.id);}
 if(notify&&queue.length){if(founder){const assignments=await q.query('SELECT id,project_id,service,status,assignee,collaborators FROM nx_staff_orders WHERE project_id=ANY($1::uuid[]) AND test=$2',[queue.map(x=>x.id),test]);for(const row of queue)row.assignments=assignments.filter(x=>x.project_id===row.id);}await require('../lib/order-notices').decorateRows(q,'project',queue);for(const row of queue){delete row.email;delete row.checkout_id;delete row.owner_id;}const logs=await q.query('SELECT project_id,sent_at,attempts,last_error FROM nx_order_log_outbox WHERE project_id=ANY($1::uuid[])',[queue.map(x=>x.id)]);for(const row of queue)row.orderLog=logs.find(x=>x.project_id===row.id)||null;}return res.json({own,queue,review,notify,founder,test,discordLinked:u.provider==='google'&&!!await require('../lib/discord-links').get(u.id),discordLinkEnabled:require('../lib/discord-links').enabled(),emailAvailable:!!p.verifiedEmail(u),provider:u.provider==='google'?'google':'discord',testEmailConfigured:!!c.E.NEXORA_TEST_EMAIL});
 }
 if(b.action==='retry_my_email'&&uuid(b.id)){const [own]=await q.query('SELECT id FROM nx_projects WHERE id=$1 AND owner_id=$2 AND test=$3',[b.id,u.id,test]);if(!own)return c.fail(res,404,'Project not found');const accepted=await p.flush(q,b.id);return res.json({ok:true,warning:accepted?'Email accepted by Resend.':'No email accepted. Check notification status.'});}
 if(!uuid(b.id))return c.fail(res,400,'Invalid project ID');
 if(b.action==='send_notice'){if(!await notifier(u))return c.fail(res,403,'Founder or Executive Leadership required');try{const result=await require('../lib/order-notices').send(q,{kind:'project',id:b.id,event:b.event,channels:b.channels,message:b.message,emailFormat:b.emailFormat,actor:u.id,mode:test});return res.json({ok:true,warning:result.map(x=>x.channel+': '+x.detail).join(' · ')})}catch(e){if(e.noticeStatus)return c.fail(res,e.noticeStatus,e.message);throw e}}
 if(b.action==='regenerate_number'){
 if(!p.verifiedEmail(u))return c.fail(res,403,'Verified Google sign-in required');
 const number='NX-'+crypto.randomBytes(16).toString('hex').toUpperCase();const changed=await q.query("WITH changed AS (UPDATE nx_projects SET order_number=$4,order_number_changed_at=now() WHERE id=$1 AND owner_id=$2 AND test=$3 AND (order_number_changed_at IS NULL OR order_number_changed_at<now()-interval '1 minute') RETURNING id), queued AS (INSERT INTO nx_project_mail(project_id,event) SELECT id,$5 FROM changed ON CONFLICT DO NOTHING) SELECT id FROM changed",[b.id,u.id,test,number,'number_changed:'+number]);if(!changed.length)return c.fail(res,409,'Project unavailable or number recently changed. Wait one minute.');await p.flush(q,b.id);return res.json({ok:true,warning:'New private order number generated. The previous number is retired.'});
 }
 if(b.action==='create'){
 if(!await require('../lib/operations').allowed('project_requests',q))return c.fail(res,503,'New project requests are temporarily paused. Existing orders remain accessible.');
 if(!p.verifiedEmail(u))return c.fail(res,403,'Verified Google sign-in required to place an order');
 let quote;try{quote=cat.calculate(b.config)}catch(e){return c.fail(res,400,e.message)}
 const name=(typeof b.name==='string'?b.name.trim():'')||quote.service,requirements=(typeof b.requirements==='string'?b.requirements.trim():'')||'No additional requests; use selected features.';
 if(name.length>120||requirements.length>3000||b.consent!==true)return c.fail(res,400,'Check project field lengths and accept terms');
 const email=u.provider==='google'&&typeof u.email==='string'&&u.email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email)?u.email:null;
 const discordId=await require('../lib/order-notices').snapshot(u.id);
 const rows=await q.query("WITH inserted AS (INSERT INTO nx_projects(id,owner_id,email,project_name,requirements,config,quote,department,test,customer_name,notification_discord_id) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11) ON CONFLICT DO NOTHING RETURNING id,email,test), logged AS (INSERT INTO nx_order_log_outbox(project_id) SELECT id FROM inserted ON CONFLICT DO NOTHING), queued AS (INSERT INTO nx_project_mail(project_id,event) SELECT id,'requested' FROM inserted WHERE test OR email IS NOT NULL ON CONFLICT DO NOTHING) SELECT id FROM inserted",[b.id,u.id,email,name,requirements,JSON.stringify(b.config),JSON.stringify(quote),quote.department,test,typeof u.name==='string'?u.name.trim().slice(0,150)||null:null,discordId]);
 if(!rows.length){const existing=await q.query('SELECT id FROM nx_projects WHERE id=$1 AND owner_id=$2 AND test=$3 AND config=$4::jsonb AND project_name=$5 AND requirements=$6',[b.id,u.id,test,JSON.stringify(b.config),name,requirements]);if(!existing.length)return c.fail(res,409,'Project reference already used with different details. Reopen builder to start a new request.');}
 await require('../lib/order-logs').flush(q,b.id);await p.flush(q,b.id);return res.json({id:b.id,status:'requested'});
 }
 if(['approve','decline','retry_email','retry_checkout','retry_order_log'].includes(b.action)){
 if(!await notifier(u))return c.fail(res,403,'Founder or Executive Leadership required');
 const [project]=await q.query('SELECT owner_id,status FROM nx_projects WHERE id=$1 AND test=$2',[b.id,test]);if(!project)return c.fail(res,404,'Project not found');if(project.owner_id===u.id&&!['retry_order_log','retry_email'].includes(b.action))return c.fail(res,403,'Cannot review your own project');
 if(b.action==='retry_order_log'){const sent=await require('../lib/order-logs').flush(q,b.id);return res.json({ok:true,warning:sent?'Order log delivered.':'Order log already sent, being retried, or still pending. Check delivery status.'});}
 if(b.action==='retry_email'){const accepted=await p.flush(q,b.id);return res.json({ok:true,warning:accepted?'Email accepted by Resend. Check the configured inbox.':'No email accepted on this attempt. See email status.'});}
 if(b.action==='retry_checkout'){const [row]=await q.query('SELECT * FROM nx_projects WHERE id=$1 AND test=$2',[b.id,test]);if(!['approved','checkout_pending'].includes(row.status))return c.fail(res,409,'Quote not awaiting payment');const session=await prepareCheckout(q,row);if(!session)return c.fail(res,409,'Payment already submitted');await p.flush(q,b.id);return res.json({ok:true,checkoutReady:true});}
 if(b.action==='approve'&&b.checked!==true)return c.fail(res,400,'Confirm scope and pricing review');
 const next=b.action==='approve'?'approved':'declined';
 const rows=await q.query("WITH changed AS (UPDATE nx_projects SET status=$3,reviewer=$2,updated_at=now() WHERE id=$1 AND status='requested' AND test=$4 RETURNING id,email,test), queued AS (INSERT INTO nx_project_mail(project_id,event) SELECT id,$3 FROM changed WHERE test OR email IS NOT NULL ON CONFLICT DO NOTHING) SELECT id FROM changed",[b.id,u.id,next,test]);
 if(!rows.length)return c.fail(res,409,'Request already reviewed');let checkoutReady=false;if(next==='approved'){try{const [row]=await q.query('SELECT * FROM nx_projects WHERE id=$1 AND test=$2',[b.id,test]);checkoutReady=!!await prepareCheckout(q,row)}catch(e){console.error('Approved quote checkout pending',{code:e.stripeCode||e.name,param:e.stripeParam||null,stage:e.checkoutStage||null,requestId:e.stripeRequestId||null})}}await require('../lib/discord-audit').send('order',next==='approved'?'Quote approved':'Quote declined',{'Project reference':b.id,...await require('../lib/discord-audit').projectCustomer(q,b.id),'Reviewed by':u.id},{test,key:next+':'+b.id});await p.flush(q,b.id);return res.json({ok:true,checkoutReady,warning:next==='approved'&&!checkoutReady?'Quote approved, but Stripe checkout could not be prepared. Use Retry checkout.':null});
 }
 if(b.action==='checkout'){
 if(!p.verifiedEmail(u))return c.fail(res,403,'Verified Google sign-in required to place an order');
 if(b.consent!==true)return c.fail(res,400,'Accept the terms and recurring charges');
 const [row]=await q.query('SELECT * FROM nx_projects WHERE id=$1 AND owner_id=$2 AND test=$3',[b.id,u.id,test]);if(!row||!['approved','checkout_pending'].includes(row.status))return c.fail(res,409,'Quote is not available for checkout');
 const session=await prepareCheckout(q,row);if(!session)return c.fail(res,409,'Payment already submitted. Wait for confirmation or contact support.');return res.json({url:session.url});
 }
 return c.fail(res,400,'Unknown project action');
 }catch(e){console.error('Project operation failed',{code:e.stripeCode||e.code||e.name,param:e.stripeParam||null,stage:e.checkoutStage||null,requestId:e.stripeRequestId||null});return c.fail(res,503,e.operationPaused?e.message:e.stripeStatus?'Stripe checkout unavailable during '+(e.checkoutStage||'payment setup')+' (HTTP '+e.stripeStatus+', '+e.stripeCode+(e.stripeParam?', parameter: '+e.stripeParam:'')+').'+(/^req_[A-Za-z0-9]+$/.test(e.stripeRequestId||'')?' Request reference: '+e.stripeRequestId+'.':'')+' Retry or check Stripe request logs.':'Project service temporarily unavailable. Please retry or contact support.');}
};