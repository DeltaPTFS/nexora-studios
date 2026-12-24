'use strict';
const crypto=require('node:crypto'),c=require('../lib/common'),s=require('../lib/staff'),o=require('../lib/owner');
const snow=x=>typeof x==='string'&&/^\d{15,22}$/.test(x),uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
const text=(x,min,max)=>typeof x==='string'&&x.trim().length>=min&&x.trim().length<=max?x.trim():null;
const idOf=x=>typeof x==='string'?x:x?.id;
const categories=['general','technical','billing','orders','partnerships','careers'];
const departmentRoles=Object.freeze({general:'1575712283819245618',careers:'1575712283819245618',technical:'1575711781945475183',billing:'1575710149950177341',partnerships:'1575710149950177341',orders:'1575710149950177341'});
function accessibleCategories(roles){return roles.includes(o.FOUNDER_ROLE)||roles.includes('1575709174904389794')?categories.slice():categories.filter(cat=>roles.includes(departmentRoles[cat]));}
const orderSQL="SELECT 'project' AS kind,id::text AS order_id,checkout_id,project_name AS order_name,(quote->>'total')::int AS original_cents,owner_id,test FROM nx_projects WHERE paid_at IS NOT NULL AND checkout_id IS NOT NULL UNION ALL SELECT 'store',checkout_id,checkout_id,COALESCE('Shop order · #'||receipt_number,'Shop order'),amount_cents,owner_id,test FROM nx_store_receipts WHERE currency='usd'";
const refundFields="id,kind,order_id,order_name,original_cents,requested_cents,approved_cents,reason,status,decision_note,created_at,updated_at,refunded_at";
const deny=(res,status,message)=>c.fail(res,status,message);
async function verifyRefund(row,refundID){
 if(!/^re_[A-Za-z0-9]+$/.test(refundID))throw Error('Invalid refund ID');
 const mode=/^[sr]k_test_/.test(c.E.STRIPE_SECRET_KEY||'');if(mode!==row.test)throw Error('Stripe mode mismatch');
 const [session,refund]=await Promise.all([c.stripe('/checkout/sessions/'+encodeURIComponent(row.checkout_id)),c.stripe('/refunds/'+encodeURIComponent(refundID))]);
 if(session.metadata?.studio!=='nexora'||session.client_reference_id!==row.owner_id||session.livemode!==!row.test||session.status!=='complete'||session.payment_status!=='paid'||session.currency!=='usd'||session.amount_total!==row.original_cents)throw Error('Original payment does not match');
 if(refund.status!=='succeeded'||refund.currency!=='usd'||refund.amount!==row.approved_cents||(typeof refund.livemode==='boolean'&&refund.livemode!==!row.test))throw Error('Refund must be successful and match the approved amount');
 const intent=idOf(refund.payment_intent),charge=idOf(refund.charge);
 let match=!!intent&&intent===idOf(session.payment_intent);
 if(!match&&session.mode==='subscription'&&idOf(session.invoice)){
  const invoiceID=idOf(session.invoice);const invoice=await c.stripe('/invoices/'+encodeURIComponent(invoiceID));
  if(invoice.status!=='paid'||idOf(invoice.customer)!==idOf(session.customer))throw Error('Invoice mismatch');
  match=!!intent&&intent===idOf(invoice.payment_intent)||!!charge&&charge===idOf(invoice.charge);
  if(!match){const result=await c.stripe('/invoice_payments?'+new URLSearchParams({invoice:invoiceID,limit:'100'}));match=Array.isArray(result.data)&&result.data.some(x=>x.status==='paid'&&x.currency==='usd'&&idOf(x.invoice)===invoiceID&&((!!intent&&idOf(x.payment?.payment_intent)===intent)||(!!charge&&idOf(x.payment?.charge)===charge)));}
 }
 if(!match)throw Error('Refund belongs to a different payment');
 return refund;
}
async function refund(req,res,q){
 const u=await c.authorizedSession(req);if(!u)return deny(res,401,'Sign in first');
 const test=s.mode(),founder=await o.founder(u),b=req.body||{},ids=(await require('../lib/unified-account').resolve(u)).ids;
 if(req.method==='GET'){
  const orders=await q.query('SELECT kind,order_id,order_name,original_cents FROM ('+orderSQL+') p WHERE owner_id=ANY($1::text[]) AND test=$2 AND original_cents>0 ORDER BY order_name LIMIT 100',[ids,test]);
  const own=await q.query('SELECT '+refundFields+' FROM nx_refund_requests WHERE owner_id=ANY($1::text[]) AND test=$2 ORDER BY created_at DESC LIMIT 100',[ids,test]);
  const queue=founder?await q.query('SELECT '+refundFields+',checkout_id FROM nx_refund_requests WHERE test=$1 ORDER BY created_at DESC LIMIT 100',[test]):[];
  return res.json({orders,own,queue,founder,test});
 }
 if(req.method!=='POST'||req.headers.origin!==c.origin())return deny(res,403,'Invalid origin or method');
 if(b.action==='request'){
  const reason=text(b.reason,20,2000);if(!reason||!['project','store'].includes(b.kind)||typeof b.orderId!=='string'||b.orderId.length>120||!Number.isSafeInteger(b.amount)||b.amount<=0)return deny(res,400,'Enter a valid order, refund amount and reason (20–2000 characters).');
  const [order]=await q.query('SELECT * FROM ('+orderSQL+') p WHERE kind=$1 AND order_id=$2 AND owner_id=ANY($3::text[]) AND test=$4',[b.kind,b.orderId,ids,test]);if(!order||b.amount>order.original_cents)return deny(res,400,'Order unavailable or amount exceeds the initial payment');
  const [r]=await q.query("INSERT INTO nx_refund_requests(id,owner_id,kind,order_id,checkout_id,test,order_name,original_cents,requested_cents,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING RETURNING id",[crypto.randomUUID(),order.owner_id,order.kind,order.order_id,order.checkout_id,test,order.order_name||'Shop order',order.original_cents,b.amount,reason]);if(!r)return deny(res,409,'An active or completed refund already exists for this payment. Contact support for further adjustments.');
  await require('../lib/discord-audit').send('order','Refund requested',{'Refund reference':r.id,'Requested amount':require('../lib/discord-audit').money(b.amount)},{test,key:'refund-request:'+r.id,roles:[o.FOUNDER_ROLE]});return res.json({ok:true});
 }
 if(!uuid(b.id))return deny(res,400,'Invalid refund reference');
 if(b.action==='cancel'){const rows=await q.query("UPDATE nx_refund_requests SET status='cancelled',updated_at=now() WHERE id=$1 AND owner_id=ANY($2::text[]) AND test=$3 AND status='requested' RETURNING id",[b.id,ids,test]);return rows.length?res.json({ok:true}):deny(res,409,'Only pending requests can be cancelled');}
 if(!founder)return deny(res,403,'Founder authorization required');
 const [row]=await q.query('SELECT * FROM nx_refund_requests WHERE id=$1 AND test=$2 AND NOT (owner_id=ANY($3::text[]))',[b.id,test,ids]);if(!row)return deny(res,404,'Refund not found or self-review prohibited');
 if(['approve','decline'].includes(b.action)){
  const note=text(b.note,10,2000),amount=b.action==='approve'?b.amount:null;
  if(!note||(b.action==='approve'&&(!Number.isSafeInteger(amount)||amount<=0||amount>row.requested_cents)))return deny(res,400,'Provide a decision explanation and a valid approved amount.');
  const changed=await q.query("UPDATE nx_refund_requests SET status=$2,approved_cents=$3,decision_note=$4,reviewer=$5,updated_at=now() WHERE id=$1 AND status='requested' AND test=$6 RETURNING id",[row.id,b.action==='approve'?'approved':'declined',amount,note,u.id,test]);if(!changed.length)return deny(res,409,'Request already reviewed');
  return res.json({ok:true});
 }
 if(b.action==='confirm_refund'){
  if(row.status!=='approved')return deny(res,409,'Refund is not awaiting Stripe confirmation');
  if(typeof b.refundId!=='string'||!/^re_[A-Za-z0-9]{6,100}$/.test(b.refundId))return deny(res,400,'Enter the Stripe refund ID (re_…)');
  try{await verifyRefund(row,b.refundId)}catch(e){return deny(res,409,e.stripeStatus?'Stripe could not verify that refund. Check the ID and account mode.':e.message)}
  const changed=await q.query("UPDATE nx_refund_requests SET status='refunded',stripe_refund_id=$2,refunded_at=now(),updated_at=now() WHERE id=$1 AND status='approved' AND test=$3 AND NOT EXISTS(SELECT 1 FROM nx_refund_requests WHERE stripe_refund_id=$2) RETURNING id",[row.id,b.refundId,test]);if(!changed.length)return deny(res,409,'Refund already recorded');return res.json({ok:true});
 }
 return deny(res,400,'Unknown action');
}
async function bridge(req,res,q){
 const secret=String(c.E.NEXORA_BOT_BRIDGE_SECRET||''),stamp=String(req.headers['x-nexora-time']||''),sig=String(req.headers['x-nexora-signature']||''),b=req.body||{};
 if(req.method!=='POST'||secret.length<32||!/^\d{13}$/.test(stamp)||Math.abs(Date.now()-Number(stamp))>30000||!/^\w{64}$/.test(sig)||!snow(b.actor)||!snow(b.messageId))return deny(res,403,'Forbidden');
 const raw=JSON.stringify(b);if(raw.length>10000)return deny(res,413,'Too large');const expected=crypto.createHmac('sha256',secret).update('POST\n/support\n'+stamp+'\n'+raw).digest('hex');if(!/^[a-f0-9]{64}$/.test(sig)||!crypto.timingSafeEqual(Buffer.from(sig,'hex'),Buffer.from(expected,'hex')))return deny(res,403,'Forbidden');
 if(!await o.check({id:b.actor,issuedAt:Date.now()},false))return deny(res,403,'Account not permitted');
 let member;try{member=await c.member(b.actor)}catch(e){if(e.discordStatus===404)return deny(res,403,'Join the official Nexora server first');throw e}if(member?.user?.id!==b.actor||!Array.isArray(member.roles))return deny(res,403,'Join the official Nexora server first');
 const allowedCategories=accessibleCategories(member.roles),staff=allowedCategories.length>0,founder=member.roles.includes(o.FOUNDER_ROLE);
 if(b.action==='open'){
  if(b.category==='orders')return deny(res,400,'Development orders must be submitted through the Orders page.');
  const body=text(b.body,20,1500);if(!categories.includes(b.category)||!body)return deny(res,400,'Choose a category and describe your issue (20–1500 characters).');
  const rows=await q.query("WITH opened AS (INSERT INTO nx_support_tickets(id,discord_id,category,opened_message_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id), saved AS (INSERT INTO nx_support_messages(id,ticket_id,actor,direction,body) SELECT $4,id,$2,'customer',$5 FROM opened RETURNING id) SELECT id FROM opened",[crypto.randomUUID(),b.actor,b.category,b.messageId,body]);
  if(!rows.length)return deny(res,409,'You already have an open ticket. Send a message to continue it.');
  return res.json({ok:true,id:rows[0].id});
 }
 if(b.action==='status'||b.action==='message'||b.action==='close_mine'){
  const [t]=await q.query("SELECT id,status,category,assignee FROM nx_support_tickets WHERE discord_id=$1 AND status IN ('open','claimed')",[b.actor]);if(!t)return deny(res,404,'No open ticket. Send ticket for instructions.');
  if(b.action==='status'){const messages=await q.query("SELECT direction,body,created_at FROM nx_support_messages WHERE ticket_id=$1 ORDER BY created_at DESC LIMIT 5",[t.id]);return res.json({ticket:{id:t.id,status:t.status,category:t.category},messages:messages.reverse()});}
  if(b.action==='close_mine'){await q.query("UPDATE nx_support_tickets SET status='closed',closed_at=now(),updated_at=now() WHERE id=$1 AND discord_id=$2 AND status IN ('open','claimed')",[t.id,b.actor]);return res.json({ok:true,id:t.id});}
  const body=text(b.body,1,1500);if(!body)return deny(res,400,'Send a text message of 1–1500 characters.');
  const [saved]=await q.query("WITH msg AS (INSERT INTO nx_support_messages(id,ticket_id,actor,direction,body) SELECT $1,id,$2,'customer',$3 FROM nx_support_tickets WHERE id=$4 AND discord_id=$2 AND status IN ('open','claimed') ON CONFLICT DO NOTHING RETURNING ticket_id) UPDATE nx_support_tickets SET updated_at=now() FROM msg WHERE id=msg.ticket_id RETURNING id,assignee",[b.messageId,b.actor,body,t.id]);return res.json({ok:true,id:t.id,assignee:saved?.assignee||null,category:t.category,saved:!!saved});
 }
 if(!staff)return deny(res,403,'Support staff authorization required');
 if(b.action==='queue'){const tickets=await q.query("SELECT id,category,status,created_at,updated_at FROM nx_support_tickets WHERE category=ANY($3::text[]) AND (status='open' OR (status='claimed' AND (assignee=$1 OR $2::boolean))) ORDER BY updated_at DESC LIMIT 20",[b.actor,founder,allowedCategories]);return res.json({tickets});}
 if(!uuid(b.id))return deny(res,400,'Invalid ticket ID');
 if(b.category!==undefined){if(!allowedCategories.includes(b.category))return deny(res,403,'Support department authorization required');const [r]=await q.query('SELECT category FROM nx_support_tickets WHERE id=$1',[b.id]);if(!r||r.category!==b.category)return deny(res,403,'Ticket department mismatch');}
 if(b.action==='claim'){const [r]=await q.query("UPDATE nx_support_tickets SET status='claimed',assignee=$2,updated_at=now() WHERE id=$1 AND status='open' AND discord_id<>$2 AND category=ANY($3::text[]) RETURNING id,discord_id,category",[b.id,b.actor,allowedCategories]);if(!r)return deny(res,409,'Ticket already claimed, closed, or is your own');return res.json({ok:true,id:r.id,recipient:r.discord_id,category:r.category});}
 const [t]=await q.query("SELECT id,discord_id,category,status,assignee FROM nx_support_tickets WHERE id=$1 AND assignee=$2 AND discord_id<>$2 AND status='claimed' AND category=ANY($3::text[])",[b.id,b.actor,allowedCategories]);if(!t)return deny(res,403,'Claim this ticket before accessing its messages');
 if(b.action==='read'){const messages=await q.query("SELECT direction,body,created_at,delivered_at FROM nx_support_messages WHERE ticket_id=$1 ORDER BY created_at DESC LIMIT 10",[t.id]);return res.json({ticket:t,messages:messages.reverse()});}
 if(b.action==='reply'){
  const body=text(b.body,1,1500);if(!body)return deny(res,400,'Enter a message of 1–1500 characters.');
  const [msg]=await q.query("WITH saved AS (INSERT INTO nx_support_messages(id,ticket_id,actor,direction,body) SELECT $1,id,$2,'staff',$3 FROM nx_support_tickets WHERE id=$4 AND assignee=$2 AND status='claimed' ON CONFLICT DO NOTHING RETURNING ticket_id) UPDATE nx_support_tickets SET updated_at=now() FROM saved WHERE id=saved.ticket_id RETURNING discord_id",[b.messageId,b.actor,body,t.id]);if(!msg)return deny(res,409,'Message already stored or ticket closed');
  return res.json({ok:true,recipient:msg.discord_id,id:t.id,category:t.category,body,messageId:b.messageId});
 }
 if(b.action==='delivered'){if(!snow(b.deliveryId))return deny(res,400,'Invalid message ID');await q.query("UPDATE nx_support_messages SET delivered_at=now() WHERE id=$1 AND ticket_id=$2 AND actor=$3 AND direction='staff'",[b.deliveryId,t.id,b.actor]);return res.json({ok:true});}
 if(b.action==='close'){const reason=b.reason===undefined?null:text(b.reason,1,1500);if(b.reason!==undefined&&!reason)return deny(res,400,'Enter a valid closure reason');const [r]=await q.query("WITH closed AS (UPDATE nx_support_tickets SET status='closed',closed_at=now(),updated_at=now() WHERE id=$1 AND status='claimed' AND assignee=$2 RETURNING id,discord_id), saved AS (INSERT INTO nx_support_messages(id,ticket_id,actor,direction,body) SELECT $3,id,$2,'staff',$4 FROM closed WHERE $4::text IS NOT NULL ON CONFLICT DO NOTHING RETURNING id) SELECT discord_id FROM closed",[t.id,b.actor,b.messageId,reason]);return r?res.json({ok:true,recipient:r.discord_id,id:t.id}):deny(res,409,'Ticket already closed');}
 return deny(res,400,'Unknown ticket operation');
}
module.exports=async(req,res)=>{res.setHeader('Cache-Control','no-store');try{if(!s.enabled()||!o.enabled()||!c.E.NEXORA_STAFF_DATABASE_URL)return deny(res,503,'Support workspace is not configured');const q=s.db();return req.query?.bridge==='ticket'?await bridge(req,res,q):await refund(req,res,q)}catch(e){if(e.code==='42P01')return deny(res,503,'Support database setup is pending. Please contact Nexora.');console.error('Support operation failed',e.code||e.name);return deny(res,503,'Support service temporarily unavailable. Please try again.')}};


