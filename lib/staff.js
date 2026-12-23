const c=require('./common'), catalog=require('./catalog');
const {neon}=require('@neondatabase/serverless');
const enabled=()=>String(c.E.NEXORA_STAFF_ENABLED||'').trim().toLowerCase()==='true';
const mode=()=>String(c.E.NEXORA_STAFF_TEST_MODE||'').trim().toLowerCase()!=='false';
const db=()=>{if(!enabled()||!c.E.NEXORA_STAFF_DATABASE_URL)throw Error('Staff workspace not configured');return neon(c.E.NEXORA_STAFF_DATABASE_URL)};
// Exact Nexora Discord roles supplied by the studio. An explicitly set environment variable overrides a default; an empty value denies access.
const ROLE_DEFAULTS=Object.freeze({
  "NEXORA_STAFF_ROLE_IDS": "1575712283819245618,1575710149950177341,1575711037360181268,1576397899976155167,1576398733669830759,1575711115571232778,1575709174904389794,1575708753695613083,1575708923900592138,1575709043534594148,1575709351753285753,1575709479792541697,1575709644947722312,1575710380167266346,1575711452600475760,1575711781945475183,1575712125756645487,1575712199085920357",
  "NEXORA_CLAIM_BOT_ROLE_IDS": "1575711037360181268",
  "NEXORA_CLAIM_APP_ROLE_IDS": "1575711037360181268",
  "NEXORA_CLAIM_WEB_ROLE_IDS": "1576397899976155167",
  "NEXORA_CLAIM_DESIGN_ROLE_IDS": "1576398733669830759",
  "NEXORA_CLAIM_HOSTING_ROLE_IDS": "1575712283819245618",
  "NEXORA_CLAIM_MAINTENANCE_ROLE_IDS": "1575711115571232778",
  "NEXORA_REVIEW_ROLE_IDS": "1575709174904389794"
});
const ids=k=>String(c.E[k]??ROLE_DEFAULTS[k]??'').split(',').map(x=>x.trim()).filter(x=>/^\d{15,22}$/.test(x));
const has=(roles,key)=>ids(key).some(id=>roles.includes(id));
const categories=['bot','web','app','design','hosting','maintenance'];
const claimRoles=k=>categories.includes(k)?ids('NEXORA_CLAIM_'+k.toUpperCase()+'_ROLE_IDS'):[];
const category=i=>i.kind==='hosting'?'hosting':i.kind==='maintenance'?'maintenance':i.id==='web_advanced'?'web':i.id;
const founderRole='1575708568110501958';
const staffRoles=roles=>Array.isArray(roles)&&(roles.includes(founderRole)||has(roles,'NEXORA_STAFF_ROLE_IDS')||has(roles,'NEXORA_REVIEW_ROLE_IDS'));
const reviewRoles=roles=>Array.isArray(roles)&&(roles.includes(founderRole)||has(roles,'NEXORA_REVIEW_ROLE_IDS'));
async function access(u){
 if(!enabled()||!u||u.provider||!/^\d{15,22}$/.test(u.id))return null;
 const member=await c.memberForSession(u);const roles=member?.roles||[];
 if(!staffRoles(roles))return null;
 return {id:u.id,name:u.name,claims:categories.filter(k=>roles.includes(founderRole)||has(roles,'NEXORA_CLAIM_'+k.toUpperCase()+'_ROLE_IDS')),review:reviewRoles(roles),founder:roles.includes(founderRole)};
}
function commission(i,paid){return i.kind==='hosting'?0:Math.round(paid/2)}
async function importCheckout(s){
 if(!enabled()||s.metadata?.studio!=='nexora'||s.status!=='complete'||s.payment_status!=='paid'||s.currency!=='usd'||!Number.isInteger(s.amount_total)||s.amount_total<=0)return;
 const q=db();const lines=await c.stripe('/checkout/sessions/'+encodeURIComponent(s.id)+'/line_items?limit=100');
 if(lines.has_more||!Array.isArray(lines.data)||!lines.data.length)throw Error('Incomplete order lines');
 const rows=lines.data.map(l=>{
  const matches=catalog.filter(i=>c.E[i.env]&&c.E[i.env]===l.price?.id);
  if(matches.length!==1||!Number.isInteger(l.quantity)||l.quantity<1||!Number.isInteger(l.amount_subtotal)||!Number.isInteger(l.amount_discount)||l.amount_subtotal<l.amount_discount||l.currency!=='usd')throw Error('Unknown or invalid order item');
  const i=matches[0],paid=l.amount_subtotal-l.amount_discount;
  return {id:l.id,checkout_id:s.id,item_id:i.id,service:i.name,category:category(i),quantity:l.quantity,paid_cents:paid,commission_cents:commission(i,paid),test:!s.livemode};
 });
 if(rows.reduce((n,r)=>n+r.paid_cents,0)>s.amount_total)throw Error('Line amounts exceed payment');
 const owner=s.client_reference_id;if(s.metadata?.account_id===owner&&/^google_[a-zA-Z0-9_-]{1,100}$/.test(owner||'')){const email=require('./projects').verifiedEmail({provider:'google',email:s.metadata.verified_email});await q.query("INSERT INTO nx_store_receipts(checkout_id,owner_id,email,test,amount_cents,currency,items,notification_discord_id) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8) ON CONFLICT DO NOTHING",[s.id,owner,email,!s.livemode,s.amount_total,s.currency,JSON.stringify(rows.map(r=>({service:r.service,quantity:r.quantity,paid_cents:r.paid_cents}))),/^\d{15,22}$/.test(s.metadata.notification_discord_id||'')?s.metadata.notification_discord_id:null]);}

 await q.query("INSERT INTO nx_staff_orders(id,checkout_id,item_id,service,category,quantity,paid_cents,commission_cents,test) SELECT id,checkout_id,item_id,service,category,quantity,paid_cents,commission_cents,test FROM jsonb_to_recordset($1::jsonb) AS x(id text,checkout_id text,item_id text,service text,category text,quantity integer,paid_cents integer,commission_cents integer,test boolean) ON CONFLICT (id) DO NOTHING",[JSON.stringify(rows)]);
 await require('./receipt-mail').send(q,s.id,'paid');
}
module.exports={enabled,mode,db,access,staffRoles,reviewRoles,importCheckout,commission,category,claimRoles};
