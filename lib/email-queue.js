const c=require('./common');
const HOUR=3600000;
const delaySeconds=n=>Math.min(3600,60*2**Math.min(6,Math.max(0,n-1)));
const expired=(since,now=Date.now())=>!!since&&now-new Date(since).getTime()>=23*HOUR;
function classify(status){if([401,403,404,429].includes(status))return 'pending';if([408,409,425].includes(status)||status>=500)return 'ambiguous';return 'failed';}
function payloadFor(row,template){
 const to=require('./email-routing').recipient(row);
 if(!to)throw Error('Verified customer email unavailable');
 return {to,owner:row.owner_id,orderNumber:row.order_number&&JSON.stringify(template).includes(row.order_number)?row.order_number:null,template};
}
async function reserve(q,{id,kind,order_id,event,actor,automatic,row,template}){
 const payload=payloadFor(row,template);
 const [record]=await q.query("INSERT INTO nx_order_notices(id,kind,order_id,event,channel,actor,bucket,test,email_payload,next_attempt_at,detail) VALUES($1,$2,$3,$4,'email',$5,CASE WHEN $6::boolean THEN -1 ELSE floor(extract(epoch FROM now())/300)::bigint END,$7,$8::jsonb,now(),'Pending — waiting for email service') ON CONFLICT DO NOTHING RETURNING id",[id,kind,order_id,event,actor,automatic,row.test,JSON.stringify(payload)]);
 return record;
}
async function attempt(q,id){
 const [r]=await q.query("UPDATE nx_order_notices SET email_lease_until=now()+interval '2 minutes',email_attempts=email_attempts+1 WHERE id=$1 AND channel='email' AND status='sending' AND email_payload IS NOT NULL AND next_attempt_at<=now() AND (email_lease_until IS NULL OR email_lease_until<now()) RETURNING *",[id]);
 if(!r)return {status:'pending',detail:'Pending — already queued for automatic retry'};
 const p=r.email_payload;
 const finish=async(status,detail,uncertain=null,provider=null,payload=p)=>{
  await q.query("UPDATE nx_order_notices SET status=$2,detail=$3,email_uncertain_since=$4,email_provider_id=$5,email_payload=CASE WHEN $2='accepted' THEN NULL ELSE $6::jsonb END,next_attempt_at=CASE WHEN $2='sending' THEN now()+($7::int*interval '1 second') ELSE NULL END,email_lease_until=NULL,finished_at=CASE WHEN $2='sending' THEN NULL ELSE now() END WHERE id=$1",[id,status,detail,uncertain,provider,JSON.stringify(payload),delaySeconds(r.email_attempts)]);
  return {status:status==='sending'?'pending':status,detail};
 };
 if(expired(r.email_uncertain_since))return finish('uncertain','Needs review — delivery could not be confirmed within Resend’s duplicate-protection window. Check Resend Logs before resending.',r.email_uncertain_since);
 const current=await require('./order-notices').read(q,r.kind,r.order_id);
 if(!current||current.test!==r.test||current.owner_id!==p.owner||require('./email-routing').recipient(current)!==p.to||(p.orderNumber&&current.order_number!==p.orderNumber))return finish('uncertain','Needs review — order recipient or private order reference changed; no email was retried.',r.email_uncertain_since);
 if(!c.E.RESEND_API_KEY||!c.E.NEXORA_EMAIL_FROM)return finish('sending','Pending — email service configuration unavailable. Will retry automatically.',r.email_uncertain_since);
 if(r.email_uncertain_since&&p.from!==c.E.NEXORA_EMAIL_FROM)return finish('uncertain','Needs review — sender changed after an unconfirmed attempt. Check Resend Logs.',r.email_uncertain_since);
 p.from=c.E.NEXORA_EMAIL_FROM;
 // Persist the request and ambiguity marker before contacting Resend. If the process
 // stops mid-request, the same payload and key are retried after the lease expires.
 const since=r.email_uncertain_since||new Date().toISOString();
 await q.query("UPDATE nx_order_notices SET email_uncertain_since=$2,email_payload=$3::jsonb WHERE id=$1",[id,since,JSON.stringify(p)]);
 let response;
 try{response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+c.E.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':(r.kind==='store'&&['paid','claimed'].includes(r.event)?'nx-receipt/':'nx-notice/')+id},body:JSON.stringify({from:p.from,to:[p.to],...p.template}),signal:AbortSignal.timeout(8000)});}catch{return finish('sending','Pending — email provider did not respond. Will retry automatically.',since);}
 if(response.ok){let provider;try{provider=(await response.json()).id}catch{}if(!provider)return finish('sending','Pending — provider response was incomplete. Will retry automatically.',since);if(r.kind==='store'&&r.event==='paid')await q.query('UPDATE nx_store_receipts SET email_sent_at=COALESCE(email_sent_at,now()) WHERE checkout_id=$1',[r.order_id]);return finish('accepted','Accepted by Resend',null,provider);}
 const detail=await require('./resend-error').explain(response),kind=classify(response.status);
 if(kind==='ambiguous')return finish('sending','Pending — '+detail+' Automatic retry scheduled.',since);
 if(kind==='pending')return finish('sending','Pending — '+detail+' Automatic retry scheduled.',r.email_uncertain_since);
 return finish(r.email_uncertain_since?'uncertain':'failed',detail,r.email_uncertain_since);
}
async function sweep(q,limit=4){
 const rows=await q.query("SELECT id FROM nx_order_notices WHERE channel='email' AND status='sending' AND email_payload IS NOT NULL AND next_attempt_at<=now() AND (email_lease_until IS NULL OR email_lease_until<now()) ORDER BY next_attempt_at LIMIT $1",[limit]);let accepted=0;
 for(const r of rows){try{const result=await attempt(q,r.id);if(result.status==='accepted')accepted++;}catch(e){console.warn('Queued email retry unavailable',e.name);}}
 return {checked:rows.length,accepted};
}
module.exports={reserve,payloadFor,attempt,sweep,classify,delaySeconds,expired};
