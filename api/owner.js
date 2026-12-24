const crypto=require('node:crypto'),c=require('../lib/common'),o=require('../lib/owner'),audit=require('../lib/discord-audit');
const studioToday=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day};
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 try{
 if(!['GET','POST'].includes(req.method))return c.fail(res,405,'Method not allowed');
 if(!o.enabled())return c.fail(res,503,'Owner workspace is not configured');
 if(req.method==='POST'&&req.query?.view==='loa_discord')return await require('../lib/loa-discord').handle(req,res);
 const u=await c.authorizedSession(req);if(!u)return c.fail(res,401,'Sign in with an eligible Discord account');
 const owner=await o.founder(u),q=o.db(),b=req.body||{};
 if(req.method==='POST'&&req.headers.origin!==c.origin())return c.fail(res,403,'Invalid origin');
 const personal=req.query?.view==='loa'||['loa_create','loa_cancel'].includes(b.action);
 if(personal){
 const staff=owner||!!await require('../lib/staff').access(u);if(!staff)return c.fail(res,403,'Staff Team+ required');
 if(req.method==='GET')return res.json({own:await q.query('SELECT id,starts,ends,reason,status,decision_note,created_at FROM nx_loa WHERE staff_id=$1 ORDER BY created_at DESC LIMIT 100',[u.id])});
 if(!uuid(b.id))return c.fail(res,400,'Invalid request ID');
 if(b.action==='loa_create'){
 const reason=typeof b.reason==='string'?b.reason.trim():'';
 if(!date(b.starts)||!date(b.ends)||b.ends<b.starts||b.starts<studioToday()||Date.parse(b.ends)-Date.parse(b.starts)>366*86400000||!reason||reason.length>1000)return c.fail(res,400,'Choose a start date of today or later (New York time), an end date on or after the start date, and a reason of 1–1,000 characters. Maximum duration: 366 days.');
 const rows=await q.query("INSERT INTO nx_loa(id,staff_id,starts,ends,reason) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING id",[b.id,u.id,b.starts,b.ends,reason]);if(!rows.length)return c.fail(res,409,'Request already submitted');
 let logged=false;try{logged=await require('../lib/loa-discord').post(q,b.id,u,b)}catch{}return res.json({ok:true,warning:logged?'Leave request submitted.':'Leave request saved; Discord log unavailable.'});
 }
 if(b.action==='loa_cancel'){const rows=await q.query("UPDATE nx_loa SET status='cancelled',decided_at=now() WHERE id=$1 AND staff_id=$2 AND status='pending' RETURNING id",[b.id,u.id]);if(!rows.length)return c.fail(res,409,'Request cannot be cancelled');await require('../lib/loa-discord').sync(q,b.id,'cancelled',u.id);return res.json({ok:true})}
 return c.fail(res,400,'Unknown action');
 }
 if(!owner){if(u.provider)return c.fail(res,403,'Sign in with your Founder Discord account. Google sign-in does not grant staff access.');try{await c.memberForSession(u)}catch(e){const reason=e.discordStatus===401?'Bot token rejected':e.discordStatus===403?'Bot lacks server or channel access':e.discordStatus===404?'Bot cannot find the Order Logs channel or your member record':e.discordStatus===0?'Bot token missing':'Could not verify the Founder role in the Order Logs server';return c.fail(res,503,'Discord verification unavailable: '+reason+'. Check bot configuration.')}return c.fail(res,403,'Founder role required');}
 if(req.method==='GET'){
 if(req.query?.access==='1')return res.json({authorized:true});
 if(req.query?.roles==='1'){const d=await c.guildDirectory();return res.json({guildId:d.id,configuredMatches:d.configuredMatches,roles:d.roles.sort((a,b)=>b.position-a.position)});}
 try{await require('../lib/email-queue').sweep(q,1)}catch(e){console.warn('Pending email reconciliation unavailable',e.name)}
 const search=typeof req.query?.search==='string'?req.query.search.slice(0,100):'';
 const accounts=await q.query("WITH members AS (SELECT a.*,COALESCE(l.google_id,a.id) AS account_key,l.google_id,l.discord_id FROM nx_accounts a LEFT JOIN nx_discord_links l ON a.id=l.google_id OR a.id=l.discord_id), grouped AS (SELECT account_key,COALESCE(max(id) FILTER(WHERE banned_at IS NOT NULL),account_key) AS id,COALESCE(max(name) FILTER(WHERE provider='google'),max(name)) AS name,max(name) FILTER(WHERE provider='discord') AS discord_name,max(name) FILTER(WHERE provider='google') AS google_name,max(google_id) AS google_id,max(discord_id) AS discord_id,CASE WHEN count(*)>1 OR max(google_id) IS NOT NULL THEN 'linked' ELSE max(provider) END AS provider,min(first_seen) AS first_seen,max(last_seen) AS last_seen,max(banned_at) AS banned_at,max(ban_reason) FILTER(WHERE banned_at IS NOT NULL) AS ban_reason,string_agg(name||' '||id,' ') AS search_text FROM members GROUP BY account_key) SELECT id,provider,name,discord_name,google_name,google_id,discord_id,first_seen,last_seen,banned_at,ban_reason FROM grouped WHERE ($1='' OR search_text ILIKE '%'||$1||'%') ORDER BY last_seen DESC LIMIT 100",[search]);
 const [stats]=await q.query("SELECT (SELECT COUNT(DISTINCT COALESCE(l.google_id,a.id))::int FROM nx_accounts a LEFT JOIN nx_discord_links l ON a.id=l.google_id OR a.id=l.discord_id) AS accounts,(SELECT COUNT(DISTINCT COALESCE(l.google_id,a.id))::int FROM nx_accounts a LEFT JOIN nx_discord_links l ON a.id=l.google_id OR a.id=l.discord_id WHERE a.banned_at IS NOT NULL) AS banned,(SELECT COUNT(*)::int FROM nx_loa WHERE status='pending') AS pending_loa,(SELECT COUNT(*)::int FROM nx_loa WHERE status='approved' AND (now() AT TIME ZONE 'America/New_York')::date BETWEEN starts AND ends) AS active_loa,(SELECT COUNT(*)::int FROM nx_projects WHERE status='requested' AND test=$1) AS project_requests,(SELECT COUNT(*)::int FROM nx_staff_orders WHERE status='open' AND test=$1) AS open_orders,(SELECT COUNT(*)::int FROM nx_staff_payouts WHERE status='requested' AND test=$1) AS payout_requests",[require('../lib/staff').mode()]);
 const loa=await q.query("SELECT l.id,l.staff_id,a.name,l.starts,l.ends,l.reason,l.status,l.decision_note,l.created_at FROM nx_loa l JOIN nx_accounts a ON a.id=l.staff_id ORDER BY (l.status='pending') DESC,l.created_at DESC LIMIT 100");
 const deposits=await q.query("SELECT p.id,p.staff_id,p.amount_cents,p.status,p.created_at,a.name FROM nx_staff_payouts p LEFT JOIN nx_accounts a ON a.id=p.staff_id WHERE p.test=$1 AND p.status='requested' ORDER BY p.created_at LIMIT 200",[require('../lib/staff').mode()]);const openAssignments=await q.query("SELECT id,service,category,project_id,checkout_id,created_at FROM nx_staff_orders WHERE test=$1 AND status='open' ORDER BY created_at LIMIT 200",[require('../lib/staff').mode()]);const events=await q.query("SELECT actor,target,action,reason,created_at FROM nx_owner_events ORDER BY id DESC LIMIT 100");
 const customers=await q.query("SELECT p.id,p.notification_discord_id,p.checkout_id,p.order_number,p.receipt_number,p.project_name,p.owner_id,p.email,p.status,p.test,p.created_at,a.name,p.quote->>'service' AS service,p.quote->>'total' AS total FROM nx_projects p LEFT JOIN nx_accounts a ON a.id=p.owner_id ORDER BY p.created_at DESC LIMIT 200");const storeOrders=await q.query("SELECT r.checkout_id,r.notification_discord_id,r.order_number,r.receipt_number,r.owner_id,r.email,r.test,r.amount_cents,r.items,r.created_at,a.name,CASE WHEN EXISTS(SELECT 1 FROM nx_staff_orders o WHERE o.checkout_id=r.checkout_id AND o.test=r.test) AND NOT EXISTS(SELECT 1 FROM nx_staff_orders o WHERE o.checkout_id=r.checkout_id AND o.test=r.test AND o.status<>'approved') THEN 'ready' WHEN EXISTS(SELECT 1 FROM nx_staff_orders o WHERE o.checkout_id=r.checkout_id AND o.test=r.test AND o.status IN ('claimed','submitted','approved')) THEN 'in_progress' ELSE 'paid' END AS status FROM nx_store_receipts r LEFT JOIN nx_accounts a ON a.id=r.owner_id ORDER BY r.created_at DESC LIMIT 200");const work=await q.query("SELECT id,project_id,checkout_id,test,service,category,status,assignee,collaborators,collaborator_ready,reviewer FROM nx_staff_orders WHERE project_id=ANY($1::uuid[]) OR checkout_id=ANY($2::text[]) ORDER BY created_at",[customers.map(x=>x.id),storeOrders.map(x=>x.checkout_id)]);for(const row of customers)row.assignments=work.filter(w=>w.project_id===row.id&&w.test===row.test).map(({checkout_id,...w})=>w);for(const row of storeOrders)row.assignments=work.filter(w=>w.checkout_id===row.checkout_id&&w.test===row.test).map(({checkout_id,...w})=>w);
 const staffIds=[...new Set(work.flatMap(w=>[w.assignee,...Object.entries(w.collaborators||{}).filter(([,v])=>v==='accepted').map(([id])=>id)]).filter(Boolean))];const staffNames=await q.query("SELECT id,name FROM nx_accounts WHERE id=ANY($1::text[])",[staffIds]);for(const row of [...customers,...storeOrders])for(const w of row.assignments){w.assignee_name=staffNames.find(n=>n.id===w.assignee)?.name||null;w.collaborator_names=Object.fromEntries(staffNames.filter(n=>Object.hasOwn(w.collaborators||{},n.id)).map(n=>[n.id,n.name]));}
 const completions=await q.query("SELECT kind,order_id,test,completed_at,message FROM nx_order_completions WHERE (kind='project' AND order_id=ANY($1::text[])) OR (kind='store' AND order_id=ANY($2::text[]))",[customers.map(x=>x.id),storeOrders.map(x=>x.checkout_id)]);for(const r of customers)r.completion=completions.find(x=>x.kind==='project'&&x.order_id===r.id&&x.test===r.test)||null;for(const r of storeOrders)r.completion=completions.find(x=>x.kind==='store'&&x.order_id===r.checkout_id&&x.test===r.test)||null;
 const corrections=await q.query("SELECT target,reason,created_at FROM nx_owner_events WHERE action='monthly_correction' AND target=ANY($1::text[]) ORDER BY created_at DESC",[work.map(w=>String(w.id))]);for(const row of [...customers,...storeOrders])for(const w of row.assignments)w.corrections=corrections.filter(x=>x.target===String(w.id));await require('../lib/order-notices').decorateRows(q,'project',customers);await require('../lib/order-notices').decorateRows(q,'store',storeOrders);return res.json({name:u.name,viewerId:u.id,accounts,stats,loa,events,customers,storeOrders,deposits,openAssignments,test:require('../lib/staff').mode()});
 }
 if(['deposit_accept','deposit_deny'].includes(b.action)){
 const test=require('../lib/staff').mode(),accept=b.action==='deposit_accept',reason=typeof b.reason==='string'?b.reason.trim():'';
 if(!uuid(b.id)||b.confirmed!==true||(!accept&&!reason)||reason.length>500)return c.fail(res,400,'Confirm the decision and provide a denial reason when required');
 const [request]=await q.query("SELECT staff_id FROM nx_staff_payouts WHERE id=$1 AND test=$2 AND status='requested'",[b.id,test]);if(!request)return c.fail(res,409,'Request already decided or unavailable');
 if(request.staff_id===u.id&&!test)return c.fail(res,403,'Independent review required for live deposits');
 const [row]=await q.query("UPDATE nx_staff_payouts SET status=$3,reviewer=$4,updated_at=now() WHERE id=$1 AND test=$2 AND status='requested' AND (staff_id<>$4 OR test=true) RETURNING id,staff_id,amount_cents,status",[b.id,test,accept?'approved':'rejected',u.id]);if(!row)return c.fail(res,409,'Request already decided');
 await q.query("INSERT INTO nx_owner_events(actor,target,action,reason) VALUES($1,$2,$3,$4)",[u.id,row.id,b.action,reason||'Founder confirmed balance and refund review; no transfer']);
 const log=await audit.deliver('deposit',accept?'Deposit approved':'Deposit denied',{'Staff member':'<@'+row.staff_id+'>','Amount':audit.money(row.amount_cents),[accept?'Approved by':'Denied by']:'<@'+u.id+'>','Request':row.id,'Reason':reason||undefined,'Transfer':'Not sent'},{test,color:accept?0x248046:0xda373c,key:'deposit-decision:'+row.id});
 return res.json({ok:true,warning:(accept?'Deposit approved. No funds transferred.':'Deposit denied.')+(log.ok?' Discord log confirmed.':' Discord log not confirmed; review audit history.')});
 }
 if(b.action==='monthly_correction'){
 const mode=require('../lib/staff').mode(),id=b.id,kind=b.kind,note=typeof b.note==='string'?b.note.trim():'';
 if(!['project','store'].includes(kind)||typeof id!=='string'||(kind==='project'?!uuid(id):!/^cs_[a-zA-Z0-9_]{1,200}$/.test(id))||!note||note.length>500)return c.fail(res,400,'Enter a valid monthly service correction (maximum 500 characters)');
 const row=await require('../lib/order-notices').read(q,kind,id);if(!row||row.test!==mode)return c.fail(res,404,'Order not found in current environment');
 const [work]=await q.query("SELECT id,service FROM nx_staff_orders WHERE checkout_id=$1 AND test=$2 AND id=$3 AND status='approved'",[row.checkout_id,mode,b.assignment]);
 if(!work||!/hosting|maintenance/i.test(work.service))return c.fail(res,409,'Select an approved monthly hosting or maintenance assignment');
 await q.query("INSERT INTO nx_owner_events(actor,target,action,reason) VALUES($1,$2,'monthly_correction',$3)",[u.id,String(work.id),note]);
 const log=await audit.deliver('order','Monthly service correction recorded',{'Order reference':audit.ref(id),'Service':work.service,'Founder':u.id,'Customer email':'Not sent','Billing':'Unchanged'},{test:mode});
 return res.json({ok:true,warning:'Monthly correction recorded. Original order and billing unchanged. No customer email sent.'+(log.ok?'':' Audit log not confirmed.')});
 }
 if(b.action==='test_discord_logs'){
 const run=crypto.randomUUID();
 const logs=await Promise.all(Object.keys(audit.CHANNELS).map(async kind=>{try{return {kind,...await audit.deliver(kind,'Log connectivity test',{'Channel':kind,'Requested by':u.id,'Test reference':audit.ref(run),'Purpose':'Connectivity check only — no order, payout or claim created'},{test:true,key:'log-test:'+run})}}catch{return {kind,ok:false,error:'Audit request failed'}}}));
 return res.json({ok:logs.every(x=>x.ok),logs});
 }
 if(b.action==='set_order_discord'){
 if(!['project','store'].includes(b.kind)||typeof b.enabled!=='boolean'||typeof b.id!=='string'||(b.kind==='project'?!uuid(b.id):!/^cs_[a-zA-Z0-9_]{1,200}$/.test(b.id)))return c.fail(res,400,'Invalid order');
 const project=b.kind==='project',table=project?'nx_projects':'nx_store_receipts',key=project?'id':'checkout_id';
 const [row]=await q.query('SELECT owner_id,test FROM '+table+' WHERE '+key+'=$1',[b.id]);if(!row)return c.fail(res,404,'Order not found');
 if(!require('../lib/discord-links').enabled())return c.fail(res,503,'Discord linking is disabled');
 let linked=null;if(b.enabled){linked=await require('../lib/discord-links').get(row.owner_id);if(!linked)return c.fail(res,409,'Customer must link Discord while signed into their original Google account');const m=await c.member(linked);if(m.user?.id!==linked||m.user.bot||m.pending||!await o.check({id:linked,issuedAt:Date.now()},false))return c.fail(res,403,'Linked Discord account is not eligible');}
 const changed=await q.query('UPDATE '+table+' SET notification_discord_id=$2 WHERE '+key+'=$1 AND owner_id=$3 AND ($2::text IS NULL OR EXISTS(SELECT 1 FROM nx_discord_links WHERE google_id=$3 AND discord_id=$2)) RETURNING '+key,[b.id,linked,row.owner_id]);if(!changed.length)return c.fail(res,409,'Verified account changed; refresh and retry');
 const log=await audit.deliver('order',b.enabled?'Discord notifications enabled':'Discord notifications disabled',{'Order reference':audit.ref(b.id),...await audit.customerFields(row.owner_id,null),'Founder':u.id},{test:row.test});return res.json({ok:true,warning:(b.enabled?'Verified Discord notifications enabled.':'Discord notifications disabled.')+(log.ok?'':' Audit log not confirmed: '+log.error)});
 }
 if(b.action==='verify_order_payment'){
 if(!['project','store'].includes(b.kind)||typeof b.id!=='string'||(b.kind==='project'?!uuid(b.id):!/^cs_[a-zA-Z0-9_]{1,200}$/.test(b.id)))return c.fail(res,400,'Invalid order');
 const s=require('../lib/staff'),mode=s.mode(),project=b.kind==='project';
 const [row]=project?await q.query("SELECT checkout_id,owner_id,test,status FROM nx_projects WHERE id=$1 AND test=$2",[b.id,mode]):await q.query("SELECT checkout_id,owner_id,test FROM nx_store_receipts WHERE checkout_id=$1 AND test=$2",[b.id,mode]);
 if(!row?.checkout_id)return c.fail(res,409,'No checkout exists yet. Approve the quote and prepare checkout first.');
 if(project&&!['checkout_pending','paid','in_progress','ready'].includes(row.status))return c.fail(res,409,'This quote is not awaiting payment or paid.');
 const session=await c.stripe('/checkout/sessions/'+encodeURIComponent(row.checkout_id));
 if(session.id!==row.checkout_id||session.client_reference_id!==row.owner_id||session.livemode!==!mode||session.metadata?.studio!=='nexora'||session.currency!=='usd')return c.fail(res,409,'Payment does not match this order.');
 if(session.status!=='complete'||session.payment_status!=='paid')return c.fail(res,409,'Stripe has not confirmed payment. Claim opens after payment.');
 if(project){if(session.metadata.project_id!==b.id)return c.fail(res,409,'Payment does not match the project.');await require('../lib/projects').paidCheckout(session);}
 else{if(session.metadata.project_id)return c.fail(res,409,'This checkout belongs to a project.');await s.importCheckout(session);}
 const [result]=await q.query("SELECT COUNT(*)::int AS total FROM nx_staff_orders WHERE checkout_id=$1 AND test=$2",[row.checkout_id,mode]);
 if(!result?.total)return c.fail(res,409,'Payment verified but no work assignments could be recovered. Contact operations.');
 return res.json({ok:true,warning:'Payment verified. Work assignments available.'});
 }
 if(b.action==='founder_unclaim'){
 if(typeof b.id!=='string'||b.id.length>150||typeof b.orderId!=='string'||!['project','store'].includes(b.kind))return c.fail(res,400,'Invalid assignment');const reason=typeof b.reason==='string'?b.reason.trim():'';if(!reason||reason.length>500)return c.fail(res,400,'Enter a reason (maximum 500 characters)');
 if(b.kind==='project'&&!uuid(b.orderId))return c.fail(res,400,'Invalid project');if(b.kind==='store'&&!/^cs_[a-zA-Z0-9_]{1,200}$/.test(b.orderId))return c.fail(res,400,'Invalid store order');
 const parent=b.kind==='project'?'project_id':'checkout_id';const [row]=await q.query("WITH prior AS (SELECT id,assignee,collaborators,project_id,checkout_id,test,service FROM nx_staff_orders WHERE id=$1 AND "+parent+"=$2 AND test=$3 AND status='claimed' AND reviewer IS NULL AND assignee IS NOT NULL FOR UPDATE), changed AS (UPDATE nx_staff_orders o SET assignee=NULL,collaborators='{}'::jsonb,collaborator_ready=false,reviewer=NULL,status='open',updated_at=now() FROM prior p WHERE o.id=p.id RETURNING p.*) SELECT * FROM changed",[b.id,b.orderId,require('../lib/staff').mode()]);if(!row)return c.fail(res,409,'No active assignment to unclaim in the current environment; approved work is protected');
 const log=await audit.deliver('claim','Founder unclaimed assignment',{'Order reference':audit.ref(b.id),'Service':row.service,'Previous assignee':row.assignee,'Collaborators':Object.keys(row.collaborators||{}).join(', ')||'None','Founder':u.id,'Reason':reason},{test:row.test});if(row.project_id)try{await require('../lib/projects').syncProject(row.project_id)}catch(e){console.warn('Project status sync pending',e.name)}return res.json({ok:true,warning:'Assignment reopened; unearned commission removed.'+(log.ok?'':' Audit log not confirmed: '+log.error)});
 }
 if(['complete_order','retry_completion'].includes(b.action)){
 const kind=b.kind,id=b.id,mode=require('../lib/staff').mode(),notices=require('../lib/order-notices');if(!['project','store'].includes(kind)||typeof id!=='string'||(kind==='project'?!uuid(id):!/^cs_[a-zA-Z0-9_]{1,200}$/.test(id)))return c.fail(res,400,'Invalid order');
 const row=await notices.read(q,kind,id);if(!row||row.test!==mode)return c.fail(res,404,'Order not found in current environment');if(row.status!=='ready')return c.fail(res,409,'All paid work assignments must be approved before final completion');
 const channels=b.channels;if(!Array.isArray(channels)||!channels.length||channels.length>2||new Set(channels).size!==channels.length||channels.some(x=>!['email','discord'].includes(x)))return c.fail(res,400,'Choose a delivery method');const caps=notices.capabilities(row);if(channels.some(x=>!caps[x]))return c.fail(res,409,'Selected notification method is unavailable');if(channels.includes('discord')&&await notices.snapshot(row.owner_id)!==row.notification_discord_id)return c.fail(res,409,'Discord account connection must be verified again');
 let auditWarning='';if(b.action==='complete_order'){
 const message=typeof b.message==='string'?b.message.trim():'';if(!message||message.length>1000||b.checked!==true)return c.fail(res,400,'Enter a custom confirmation message and confirm delivery (maximum 1000 characters)');
 const [saved]=await q.query("INSERT INTO nx_order_completions(kind,order_id,test,actor,message) SELECT $1,$2,$3,$4,$5 WHERE EXISTS(SELECT 1 FROM nx_staff_orders WHERE checkout_id=$6 AND test=$3) AND NOT EXISTS(SELECT 1 FROM nx_staff_orders WHERE checkout_id=$6 AND test=$3 AND status<>'approved') ON CONFLICT DO NOTHING RETURNING completed_at",[kind,id,mode,u.id,message,row.checkout_id]);if(!saved)return c.fail(res,409,'Already completed or assignments are not fully approved. Refresh the order.');
 const log=await audit.deliver('order','Founder confirmed order completion',{'Order reference':audit.ref(id),...await audit.customerFields(row.owner_id,row.customer_name),'Confirmed by':u.id,'Customer confirmation':'Custom message saved privately'},{test:mode,key:'complete:'+id});if(!log.ok)auditWarning=' Audit log not confirmed: '+log.error+'.';
 }
 try{const result=await notices.send(q,{kind,id,event:'completed',channels,actor:u.id,mode});return res.json({ok:true,warning:'Order completion recorded. '+result.map(x=>x.channel+': '+x.detail).join(' · ')+auditWarning})}catch(e){return res.json({ok:true,warning:'Completion notification not confirmed: '+(e.noticeStatus?e.message:'Delivery unavailable')+'. Check completion history and retry if safe.'+auditWarning})}
 }
 if(b.action==='send_notice'){try{const result=await require('../lib/order-notices').send(q,{kind:b.kind,id:b.id,event:b.event,channels:b.channels,message:b.message,emailFormat:b.emailFormat,actor:u.id});return res.json({ok:true,warning:result.map(x=>x.channel+': '+x.detail).join(' · ')})}catch(e){if(e.noticeStatus)return c.fail(res,e.noticeStatus,e.message);throw e}}
 if(['ban','unban'].includes(b.action)){
 if(!o.valid(b.id)||b.id===u.id)return c.fail(res,400,'Invalid target or your own account');
 const reason=typeof b.reason==='string'?b.reason.trim():'';
 if(!reason||reason.length>500)return c.fail(res,400,'A reason is required (maximum 500 characters)');
 const [target]=await q.query("SELECT a.id,a.provider,l.discord_id FROM nx_accounts a LEFT JOIN nx_discord_links l ON l.google_id=a.id WHERE a.id=$1",[b.id]);if(!target)return c.fail(res,404,'Account not found');
 const discordId=target.provider==='discord'?target.id:target.discord_id;
 if(discordId===u.id)return c.fail(res,403,'Cannot ban or unban your own linked account');
 if(b.action==='ban'&&discordId){let m;try{m=await c.member(discordId)}catch(e){if(e.discordStatus!==404)return c.fail(res,503,'Cannot verify target roles; try again')}if(m?.roles?.includes(o.FOUNDER_ROLE))return c.fail(res,403,'Founder accounts are protected')}
 const query=b.action==='ban'?"UPDATE nx_accounts SET banned_at=now(),banned_by=$2,ban_reason=$3,revoked_before=now() WHERE id=$1 AND banned_at IS NULL RETURNING id":"UPDATE nx_accounts SET banned_at=NULL,banned_by=NULL,ban_reason=NULL,revoked_before=now() WHERE (id=$1 OR id IN (SELECT CASE WHEN google_id=$1 THEN discord_id ELSE google_id END FROM nx_discord_links WHERE google_id=$1 OR discord_id=$1)) AND banned_at IS NOT NULL AND $2::text IS NOT NULL AND $3::text IS NOT NULL RETURNING id";
 const rows=await q.query("WITH changed AS ("+query+"), event AS (INSERT INTO nx_owner_events(actor,target,action,reason) SELECT $2,id,$4,$3 FROM changed) SELECT id FROM changed",[b.id,u.id,reason,b.action]);
 if(!rows.length)return c.fail(res,409,'Account state already changed');
 await audit.send('server',b.action==='ban'?'Website account banned':'Website account unbanned',{'Account reference':target.provider==='discord'?target.id:audit.ref(target.id),'Founder':u.id},{key:undefined});return res.json({ok:true});
 }
 if(['loa_approve','loa_deny'].includes(b.action)){
 if(!uuid(b.id))return c.fail(res,400,'Invalid LOA ID');const note=typeof b.note==='string'?b.note.trim():'';
 if(note.length>500)return c.fail(res,400,'Decision note too long');
 const next=b.action==='loa_approve'?'approved':'denied';
 if(!await require('../lib/loa-discord').decide(q,b.id,u.id,next,note))return c.fail(res,409,'Request already reviewed or belongs to you');return res.json({ok:true});
 }
 return c.fail(res,400,'Unknown action');
 }catch(e){console.error('Owner operation failed',e.code||e.name);return c.fail(res,503,'Owner service temporarily unavailable')}
};
