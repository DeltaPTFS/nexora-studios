const c=require('./common'),audit=require('./discord-audit');
const enabled=()=>c.E.NEXORA_RENEWALS_ENABLED==='true';
const db=()=>{if(!c.E.NEXORA_STAFF_DATABASE_URL)throw Error('Billing database unavailable');return require('@neondatabase/serverless').neon(c.E.NEXORA_STAFF_DATABASE_URL)};
const google=id=>/^google_[a-zA-Z0-9_-]{1,100}$/.test(id||''),discord=id=>/^\d{15,22}$/.test(id||'');
async function remember(u,test){if(!enabled()||u.provider!=='google'||!google(u.id)||typeof u.email!=='string'||u.email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email))return;await db().query("INSERT INTO nx_billing_contacts(owner_id,test,email,customer_name) VALUES($1,$2,$3,$4) ON CONFLICT(owner_id,test) DO UPDATE SET email=excluded.email,customer_name=COALESCE(excluded.customer_name,nx_billing_contacts.customer_name),updated_at=now()",[u.id,test,u.email,typeof u.name==='string'?u.name.trim().slice(0,150)||null:null])}
const stripeMode=()=>/^([sr]k)_test_/.test(c.E.STRIPE_SECRET_KEY||'');
const idOf=x=>typeof x==='string'?x:x?.id;
const subOf=i=>idOf(i.subscription)||idOf(i.parent?.subscription_details?.subscription);
async function notify(q,r){
 if(r.state!=='grace')return;
 const deadline=new Date(r.deadline).toUTCString();
 const text='Dear Nexora Studios Client,\n\nWe were unable to process your monthly subscription payment of '+audit.money(r.amount_cents)+'. Your service is within a three-day grace period, ending '+deadline+'. Please sign in to your Nexora Studios account and use Manage billing to update your payment method or pay your outstanding invoice. If payment remains unpaid after the deadline, your service may be suspended following review. If you have already paid, please disregard this message.\n\n'+c.origin()+'/account\n\nThank you,\nNexora Studios Billing Department';
 if(!r.email_sent_at&&c.E.RESEND_API_KEY&&c.E.NEXORA_EMAIL_FROM){
 const [contact]=await q.query('SELECT email,customer_name FROM nx_billing_contacts WHERE owner_id=$1 AND test=$2',[r.owner_id,r.test]);
 let email=contact?.email,customerName=contact?.customer_name;
 if((!email||!customerName)&&google(r.owner_id)){const [project]=await q.query('SELECT email,customer_name FROM nx_projects WHERE owner_id=$1 AND test=$2 AND email IS NOT NULL ORDER BY created_at DESC LIMIT 1',[r.owner_id,r.test]);email=email||project?.email;customerName=customerName||project?.customer_name}
 const to=require('./email-routing').recipient({owner_id:r.owner_id,email});
 if(to&&Date.now()-new Date(r.first_failed).getTime()<23*3600000){try{const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+c.E.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'nx-renewal-'+r.invoice_id},body:JSON.stringify({from:c.E.NEXORA_EMAIL_FROM,to:[to],...require('./mail-template').build({customerName,subject:'Monthly payment unsuccessful',message:text.split('\n\n')[1]||text,rows:[['Amount due',audit.money(r.amount_cents)],['Grace period ends',deadline]],action:'Manage billing',path:'/account',test:r.test,security:false})}),signal:AbortSignal.timeout(8000)});if(response.ok)await q.query('UPDATE nx_renewals SET email_sent_at=now() WHERE invoice_id=$1 AND email_sent_at IS NULL',[r.invoice_id]);}catch(e){console.error('Renewal email pending',e.name)}}
 }
 // Never DM real customers from test payments; optional controlled test recipient only.
 if(!r.dm_sent_at&&c.E.DISCORD_BOT_TOKEN){try{
 let recipient=r.test?c.E.NEXORA_TEST_DISCORD_ID:discord(r.owner_id)?r.owner_id:await require('./discord-links').get(r.owner_id);
 if(discord(recipient)){await c.member(recipient);const headers={Authorization:'Bot '+c.E.DISCORD_BOT_TOKEN,'Content-Type':'application/json'};const channel=await c.discord('/users/@me/channels',{method:'POST',headers,body:JSON.stringify({recipient_id:recipient})});await c.discord('/channels/'+channel.id+'/messages',{method:'POST',headers,body:JSON.stringify({content:(r.test?'[SANDBOX]\n':'')+text,allowed_mentions:{parse:[]},nonce:audit.ref('renewal:'+r.invoice_id),enforce_nonce:true})});await q.query('UPDATE nx_renewals SET dm_sent_at=now() WHERE invoice_id=$1 AND dm_sent_at IS NULL',[r.invoice_id])}
 }catch(e){console.error('Renewal Discord DM unavailable',e.discordStatus||e.name)}}
}
async function event(event){
 if(!enabled()||!['invoice.payment_failed','invoice.paid','invoice.voided','invoice.marked_uncollectible'].includes(event.type))return;
 const raw=event.data.object;if(event.livemode===stripeMode()||!/^in_[A-Za-z0-9]+$/.test(raw.id||''))return;
 const subId=subOf(raw);if(!/^sub_[A-Za-z0-9]+$/.test(subId||''))return;
 const sub=await c.stripe('/subscriptions/'+encodeURIComponent(subId));if(sub.metadata?.studio!=='nexora'||idOf(sub.customer)!==idOf(raw.customer))return;
 const owner=sub.metadata.account_id||sub.metadata.discord_id;if(!google(owner)&&!discord(owner))return;
 const q=db();const invoice=await c.stripe('/invoices/'+encodeURIComponent(raw.id));
 if(invoice.status==='paid'||invoice.status==='void'||invoice.status==='uncollectible'){await q.query("UPDATE nx_renewals SET state='resolved',updated_at=now() WHERE invoice_id=$1 AND test=$2",[invoice.id,!event.livemode]);return;}
 if(event.type!=='invoice.payment_failed'||invoice.billing_reason!=='subscription_cycle'||invoice.collection_method!=='charge_automatically'||invoice.status!=='open'||invoice.currency!=='usd'||!Number.isSafeInteger(invoice.amount_remaining)||invoice.amount_remaining<=0)return;
 const failed=new Date(event.created*1000);if(!Number.isFinite(failed.getTime()))throw Error('Invalid failure time');
 const [r]=await q.query("INSERT INTO nx_renewals(invoice_id,subscription_id,owner_id,test,amount_cents,first_failed,deadline) VALUES($1,$2,$3,$4,$5,$6,$6::timestamptz+interval '72 hours') ON CONFLICT(invoice_id) DO UPDATE SET first_failed=LEAST(nx_renewals.first_failed,excluded.first_failed),deadline=LEAST(nx_renewals.deadline,excluded.deadline),updated_at=now() RETURNING *",[invoice.id,subId,owner,!event.livemode,invoice.amount_remaining,failed.toISOString()]);
 await notify(q,r);
}
async function sweep(){
 if(!enabled())return {disabled:true};const q=db(),test=stripeMode();
 const rows=await q.query("SELECT * FROM nx_renewals WHERE test=$1 AND state IN ('grace','overdue') AND escalated_at IS NULL AND deadline<=now() ORDER BY deadline LIMIT 15",[test]);
 for(const r of rows){try{
 const invoice=await c.stripe('/invoices/'+encodeURIComponent(r.invoice_id));
 if(['paid','void','uncollectible'].includes(invoice.status)||invoice.amount_remaining===0){await q.query("UPDATE nx_renewals SET state='resolved',updated_at=now() WHERE invoice_id=$1",[r.invoice_id]);continue}
 if(invoice.status!=='open')continue;
 const changed=await q.query("UPDATE nx_renewals SET state='overdue',updated_at=now() WHERE invoice_id=$1 AND state IN ('grace','overdue') AND deadline<=now() RETURNING invoice_id",[r.invoice_id]);if(!changed.length)continue;
 const sent=await audit.send('order','Three-day grace period expired — review suspension',{'Invoice reference':audit.ref(r.invoice_id),'Outstanding':audit.money(invoice.amount_remaining),'Action':'Review hosting and maintenance suspension; no automatic shutoff'},{test,key:'renewal-overdue:'+r.invoice_id});
 if(sent)await q.query('UPDATE nx_renewals SET escalated_at=now() WHERE invoice_id=$1 AND state=\'overdue\'',[r.invoice_id]);
 }catch(e){console.error('Renewal reconciliation pending',e.name)}}
 return {checked:rows.length};
}
module.exports={enabled,remember,event,sweep};