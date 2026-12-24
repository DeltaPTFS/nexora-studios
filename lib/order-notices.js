const c=require('./common'),audit=require('./discord-audit'),mail=require('./mail-template');
const allStates=['requested','approved','checkout_pending','paid','in_progress','ready','declined'];
const activeStates=allStates.filter(s=>!['declined','ready'].includes(s));
const events=Object.freeze({
 requested:{label:'Order request received',message:'We have received your project request. Our team will review the scope before payment.',states:['requested']},
 approved:{label:'Quote approved — payment required',message:'Your quote is approved. Sign in to review the approved price and complete secure checkout.',states:['checkout_pending']},
 paid:{label:'Payment receipt',message:'Your payment has been confirmed. Your order is in our team queue.',states:['paid','in_progress','ready']},
 claimed:{label:'Order claimed',message:'A team member has claimed work on your order. We will keep you informed as work progresses.',states:['in_progress','ready']},
 in_progress:{label:'Order in progress',message:'Our team is working on your order. Visit your dashboard for the latest information.',states:['in_progress']},
 completed:{label:'Your order is complete',message:'Your order has been completed and confirmed by Nexora Studios. Thank you for choosing our team.',states:['ready'],requiresMessage:true,finalOnly:true},
 ready:{label:'Order complete — initial work ready',message:'The initial project work has been completed and approved. Sign in and contact support to coordinate delivery.',states:['ready']},
 declined:{label:'Order request declined',message:'We cannot accept this request as submitted. Please contact support to discuss your options.',states:['declined']},
 update:{label:'General order update',message:'Our team has an update regarding your order.',states:allStates,requiresMessage:true},
 information:{label:'Additional information requested',message:'Our team needs additional information regarding your order.',states:allStates,requiresMessage:true},
 action_required:{label:'Customer action required',message:'Please review the following instructions from our team.',states:allStates,requiresMessage:true},
 timeline:{label:'Timeline or scheduling update',message:'Our team has an update regarding the schedule for your order.',states:activeStates,requiresMessage:true},
 delay:{label:'Delay or issue notification',message:'Our team would like to inform you of a change affecting your order.',states:activeStates,requiresMessage:true},
 milestone:{label:'Project milestone update',message:'Our team has an update about your project milestones.',states:['paid','in_progress','ready'],requiresMessage:true},
 revision:{label:'Revision or feedback request',message:'Our team would like your feedback regarding your order.',states:['paid','in_progress','ready'],requiresMessage:true},
 delivery:{label:'Delivery or handover details',message:'Please review the following details regarding delivery.',states:['ready'],requiresMessage:true},
 follow_up:{label:'Customer support follow-up',message:'Our team is following up regarding your order.',states:allStates,requiresMessage:true}
});
const snow=x=>typeof x==='string'&&/^\d{15,22}$/.test(x);
async function snapshot(owner){return await require('./discord-links').get(owner)}
async function read(q,kind,id){
 if(kind==='project'){const [r]=await q.query('SELECT * FROM nx_projects WHERE id=$1::uuid',[id]);return r||null}
 if(kind==='store'){const [r]=await q.query("SELECT r.*,a.name AS customer_name,(SELECT count(*)::int FROM nx_staff_orders o WHERE o.checkout_id=r.checkout_id AND o.test=r.test) AS total_tasks,(SELECT count(*)::int FROM nx_staff_orders o WHERE o.checkout_id=r.checkout_id AND o.test=r.test AND o.status='approved') AS approved_tasks,(SELECT count(*)::int FROM nx_staff_orders o WHERE o.checkout_id=r.checkout_id AND o.test=r.test AND o.status IN ('claimed','submitted','approved')) AS started_tasks FROM nx_store_receipts r LEFT JOIN nx_accounts a ON a.id=r.owner_id WHERE r.checkout_id=$1",[id]);if(r)r.status=r.total_tasks>0&&r.total_tasks===r.approved_tasks?'ready':r.started_tasks>0?'in_progress':'paid';return r||null}
 return null
}
function choices(row){return Object.entries(events).filter(([k,v])=>!v.finalOnly&&v.states.includes(row.status)&&(k!=='approved'||row.checkout_id)).map(([value,v])=>({value,label:v.label,requiresMessage:!!v.requiresMessage}))}
function capabilities(row){return {choices:choices(row),email:!!require('./email-routing').recipient(row),discord:snow(row.notification_discord_id)&&(!row.test||snow(c.E.NEXORA_TEST_DISCORD_ID)),test:row.test,discordLinked:snow(row.notification_discord_id)}}
async function decorate(q,kind,id){const r=await read(q,kind,id);if(!r)return null;return {...capabilities(r),history:await q.query("SELECT event,channel,CASE WHEN channel='email' AND status='sending' AND email_payload IS NOT NULL THEN 'pending' ELSE status END AS status,detail,created_at FROM nx_order_notices WHERE kind=$1 AND order_id=$2 ORDER BY created_at DESC LIMIT 6",[kind,id])}}
function fail(message,status=400){const e=Error(message);e.noticeStatus=status;throw e}
async function send(q,{kind,id,event,channels,actor,mode,message,emailFormat='full',automatic=false}){
 if(!['project','store'].includes(kind)||typeof id!=='string'||(kind==='project'?!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id):!/^cs_[a-zA-Z0-9_]{1,200}$/.test(id)))fail('Invalid order');
 if(!Object.hasOwn(events,event)||!Array.isArray(channels)||channels.length<1||channels.length>2||new Set(channels).size!==channels.length||channels.some(x=>!['email','discord'].includes(x)))fail('Choose a notification and delivery method');
 const row=await read(q,kind,id);if(!row||(mode!==undefined&&row.test!==mode))fail('Order not found',404);
 if(event==='completed'){const [completion]=await q.query('SELECT message FROM nx_order_completions WHERE kind=$1 AND order_id=$2 AND test=$3',[kind,id,row.test]);if(!completion||row.status!=='ready'||automatic)fail('Order completion must be confirmed by the Founder',409);message=completion.message;emailFormat='full';}else if(!choices(row).some(x=>x.value===event))fail('Notification does not match the current order status',409);
 const caps=capabilities(row);if(channels.some(x=>!caps[x]))fail('Selected delivery method is not available for this order',409);
 const e=events[event],results=[];
 if(!['full','brief'].includes(emailFormat))fail('Invalid email format');
 if(message!==undefined&&message!==null&&typeof message!=='string')fail('Notification message must be text');
 const custom=typeof message==='string'?message.trim():'';
 if(custom.length>1000)fail('Notification message must be 1000 characters or fewer');
 if(e.requiresMessage&&!custom)fail('Notification message is required for this type');
 const customerMessage=e.message+(custom?'\n\nMessage from our team:\n'+custom:'');
 for(const channel of channels){
 if(channel==='email'&&['paid','claimed'].includes(event)&&kind==='project'){results.push({channel,status:'duplicate',detail:'Managed by automatic project email queue'});continue}if(channel==='email'&&kind==='store'&&['paid','claimed'].includes(event)){const result=await require('./receipt-mail').send(q,id,event);results.push({channel,...result});continue}if(event==='completed'){const [prior]=await q.query("SELECT status FROM nx_order_notices WHERE kind=$1 AND order_id=$2 AND event='completed' AND channel=$3 AND status IN ('accepted','sending','uncertain') LIMIT 1",[kind,id,channel]);if(prior){results.push({channel,status:'duplicate',detail:'Completion notification already accepted or delivery must be verified before retrying'});continue}}
 if(channel==='email'){const [pending]=await q.query("SELECT id FROM nx_order_notices WHERE kind=$1 AND order_id=$2 AND event=$3 AND channel='email' AND status='sending' AND email_payload IS NOT NULL LIMIT 1",[kind,id,event]);if(pending){results.push({channel,status:'pending',detail:'Pending — this notification is already queued for automatic retry'});continue}}
 const noticeId=require('node:crypto').randomUUID(),queue=require('./email-queue');
 let record;
 if(channel==='email'){
 const template=emailFormat==='brief'?mail.build({customerName:row.customer_name,subject:e.label,message:customerMessage,orderNumber:event==='claimed'?row.order_number:undefined,test:row.test,path:kind==='project'?'/projects':'/account'}):kind==='project'?mail.project(row,event==='claimed'?'in_progress':event==='paid'?'paid':event==='approved'?'approved':event==='requested'?'requested':'update',e.label,customerMessage):mail.build({customerName:row.customer_name,subject:e.label,message:customerMessage,rows:[...(event==='paid'?[['Receipt number','#'+String(row.receipt_number).padStart(3,'0')],['Payment date',new Date(row.created_at).toISOString().slice(0,10)]]:[]),['Initial payment',mail.money(row.amount_cents)],['Payment status','Confirmed']],features:(row.items||[]).map(i=>i.service+' × '+i.quantity+' — '+mail.money(i.paid_cents)),orderNumber:event==='claimed'?row.order_number:undefined,test:row.test,path:'/account',action:'View account'});
 if(!automatic)template.subject+=' | Update '+audit.ref(noticeId).slice(0,10).toUpperCase();
 record=await queue.reserve(q,{id:noticeId,kind,order_id:id,event,actor,automatic,row,template});
 }else [record]=await q.query("INSERT INTO nx_order_notices(kind,order_id,event,channel,actor,bucket,test) VALUES($1,$2,$3,$4,$5,CASE WHEN $7::boolean THEN -1 ELSE floor(extract(epoch FROM now())/300)::bigint END,$6) ON CONFLICT DO NOTHING RETURNING id",[kind,id,event,channel,actor,row.test,automatic]);
 if(!record){results.push({channel,status:'duplicate',detail:'Recently requested; check delivery history before sending again'});continue}
 let status='failed',detail='Delivery unavailable',attempted=false;
 try{
 if(channel==='email'){
 const queued=await queue.attempt(q,record.id);status=queued.status;detail=queued.detail;
 }else{
 const current=await snapshot(row.owner_id);if(current!==row.notification_discord_id)fail('Discord connection no longer matches the order');
 const recipient=row.test?c.E.NEXORA_TEST_DISCORD_ID:current;
 if(!snow(recipient)||!c.E.DISCORD_BOT_TOKEN)fail('Discord recipient or bot not configured');
 await c.member(recipient);
 const headers={Authorization:'Bot '+String(c.E.DISCORD_BOT_TOKEN).trim().replace(/^Bot\s+/i,''),'Content-Type':'application/json'};
 const dm=await c.discord('/users/@me/channels',{method:'POST',headers,body:JSON.stringify({recipient_id:recipient}),signal:AbortSignal.timeout(6000)});
 if(!snow(dm?.id))fail('Discord DM channel unavailable');
 attempted=true;await c.discord('/channels/'+dm.id+'/messages',{method:'POST',headers,body:JSON.stringify({embeds:[{title:(row.test?'[SANDBOX] ':'')+e.label,description:customerMessage+'\n\n**View your order securely:** '+c.origin()+(kind==='project'?'/projects':'/account'),color:0x0099ff,footer:{text:'Nexora Studios • Order updates'}}],allowed_mentions:{parse:[]},nonce:audit.ref(record.id),enforce_nonce:true}),signal:AbortSignal.timeout(8000)});
 status='accepted';detail='Accepted by Discord';
 }
 }catch(err){if(channel==='email'){status='pending';detail='Pending — saved for automatic retry'}else if(err.noticeStatus)detail=err.message;else if(err.discordStatus){detail='Discord rejected request (HTTP '+err.discordStatus+')';}else{status=attempted?'uncertain':'failed';detail=attempted?'Delivery result uncertain; check provider before resending':'Delivery service unavailable'}}
 if(channel!=='email')await q.query('UPDATE nx_order_notices SET status=$2,detail=$3,finished_at=now() WHERE id=$1',[record.id,status,detail]);results.push({channel,status,detail});
 let logged;try{logged=await audit.deliver('order','Customer notification',{'Order reference':audit.ref(id),...await audit.customerFields(row.owner_id,row.customer_name),'Notification':e.label,'Method':channel,'Result':status,'Sent by':actor,'Custom message':custom?'Included (private)':'None'},{test:row.test,key:'notice:'+record.id})}catch{logged={ok:false,error:'Audit delivery unavailable'}}
 const auditDetail=logged.ok?'Discord audit log posted':'Discord audit log not confirmed: '+(logged.error||'Unknown error');
 const fullDetail=detail+' · '+auditDetail;results[results.length-1].detail=fullDetail;
 if(channel==='discord')await q.query('UPDATE nx_order_notices SET detail=$2 WHERE id=$1',[record.id,fullDetail]);
 }
 return results;
}
async function decorateRows(q,kind,rows){
 if(!rows.length)return rows;
 const ids=rows.map(r=>String(r.id||r.checkout_id));
 const history=await q.query("SELECT order_id,event,channel,status,detail,created_at FROM (SELECT order_id,event,channel,CASE WHEN channel='email' AND status='sending' AND email_payload IS NOT NULL THEN 'pending' ELSE status END AS status,detail,created_at,row_number() OVER(PARTITION BY order_id ORDER BY created_at DESC) AS rn FROM nx_order_notices WHERE kind=$1 AND order_id=ANY($2::text[])) x WHERE rn<=6 ORDER BY created_at DESC",[kind,ids]);
 const owners=rows.map(r=>r.owner_id).filter(Boolean);const links=require('./discord-links').enabled()&&owners.length?await q.query('SELECT google_id,discord_id FROM nx_discord_links WHERE google_id=ANY($1::text[])',[owners]):[];const currentByOwner=new Map(links.map(x=>[x.google_id,x.discord_id]));
 for(const row of rows){const id=String(row.id||row.checkout_id),linked=currentByOwner.get(row.owner_id);const valid=snow(linked)&&linked===row.notification_discord_id;row.notice={...capabilities(row),discord:valid&&(!row.test||snow(c.E.NEXORA_TEST_DISCORD_ID)),discordLinked:snow(linked),discordEnabled:valid,history:history.filter(x=>x.order_id===id)};delete row.notification_discord_id;}
 return rows;
}
async function automatic(q,kind,id){
 if(String(c.E.NEXORA_AUTO_DISCORD_DMS||'true').toLowerCase()!=='true')return;
 const row=await read(q,kind,id);if(!row||!capabilities(row).discord)return;
 const event=({requested:'requested',checkout_pending:'approved',paid:'paid',in_progress:'claimed',ready:'ready',declined:'declined'})[row.status];if(!event||!choices(row).some(x=>x.value===event))return;
 try{return await send(q,{kind,id,event,channels:['discord'],actor:'system',mode:row.test,automatic:true})}catch(e){console.warn('Automatic Discord notice unavailable',e.noticeStatus||e.name)}
}
async function sweepAutomatic(){
 if(!require('./staff').enabled()||String(c.E.NEXORA_AUTO_DISCORD_DMS||'true').toLowerCase()!=='true')return {disabled:true};
 const q=require('./staff').db();
 const rows=await q.query("SELECT p.id FROM nx_projects p WHERE p.notification_discord_id IS NOT NULL AND (NOT p.test OR $1::boolean) AND p.status IN ('requested','checkout_pending','paid','in_progress','ready','declined') AND NOT EXISTS(SELECT 1 FROM nx_order_notices n WHERE n.kind='project' AND n.order_id=p.id::text AND n.channel='discord' AND n.bucket=-1 AND n.event=CASE WHEN p.status='checkout_pending' THEN 'approved' WHEN p.status='in_progress' THEN 'claimed' ELSE p.status END) ORDER BY p.updated_at DESC LIMIT 8",[snow(c.E.NEXORA_TEST_DISCORD_ID)]);
 for(const r of rows)try{await automatic(q,'project',r.id)}catch{}
 return {checked:rows.length};
}
module.exports={snapshot,read,choices,capabilities,decorate,decorateRows,send,automatic,sweepAutomatic};

