const crypto=require('node:crypto'),c=require('../lib/common'),s=require('../lib/staff');
const audit=require('../lib/discord-audit');
const orderFields='id,service,category,quantity,paid_cents,commission_cents,status,created_at,updated_at,collaborator_ready,reviewer';
const sum="COALESCE(SUM(share_cents),0)::int";
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 try{
  if(!['GET','POST'].includes(req.method))return c.fail(res,405,'Method not allowed');
  const u=await c.authorizedSession(req);if(!u)return c.fail(res,401,'Sign in with Discord first');
  if(!s.enabled())return c.fail(res,503,'Staff workspace setup is pending');
  const a=await s.access(u);if(!a)return c.fail(res,403,'Staff Team+ Discord role required');
  if(req.method==='GET'&&req.query?.access==='1')return res.json({authorized:true});
  if(req.method==='POST'&&req.headers.origin!==c.origin())return c.fail(res,403,'Invalid origin');
  const q=s.db(),test=s.mode(),action=req.body?.action,id=req.body?.id;
  if(req.method==='GET'){
   const open=await q.query("SELECT "+orderFields+" FROM nx_staff_orders WHERE test=$1 AND status='open' AND category=ANY($2::text[]) ORDER BY created_at LIMIT 100",[test,a.claims]);
   const mine=await q.query("SELECT "+orderFields+",assignee,collaborators FROM nx_staff_orders WHERE test=$1 AND assignee=$2 ORDER BY created_at DESC LIMIT 100",[test,a.id]);
   const shared=await q.query("SELECT "+orderFields+",assignee,collaborators FROM nx_staff_orders WHERE test=$1 AND status IN ('claimed','submitted','approved','held') AND collaborators->>($2::text)='accepted' AND category=ANY($3::text[]) ORDER BY updated_at DESC LIMIT 100",[test,a.id,a.claims]);
   const invites=await q.query("SELECT id,service,category,assignee,updated_at FROM nx_staff_orders WHERE test=$1 AND status='claimed' AND collaborators->>($2::text)='pending' AND category=ANY($3::text[]) ORDER BY updated_at DESC LIMIT 100",[test,a.id,a.claims]);
   const [balance]=await q.query("SELECT (SELECT "+sum+" FROM nx_staff_earning_shares WHERE test=$1 AND staff_id=$2 AND NOT earned) AS pending,(SELECT "+sum+" FROM nx_staff_earning_shares WHERE test=$1 AND staff_id=$2 AND earned) AS earned,(SELECT COALESCE(SUM(amount_cents),0)::int FROM nx_staff_payouts WHERE test=$1 AND staff_id=$2 AND status IN ('requested','approved')) AS reserved,(SELECT COALESCE(SUM(amount_cents),0)::int FROM nx_staff_payouts WHERE test=$1 AND staff_id=$2 AND status='paid') AS paid",[test,a.id]);
   if(require('../lib/projects').enabled()){const projectIds=[...mine,...shared].map(x=>x.id);const briefs=await q.query("SELECT o.id,p.project_name,p.requirements,p.quote,p.id AS project_id FROM nx_staff_orders o JOIN nx_projects p ON p.id=o.project_id WHERE o.id=ANY($1::text[]) AND (o.assignee=$2 OR o.collaborators->>($2::text)='accepted') AND o.test=$3",[projectIds,a.id,test]);for(const row of [...mine,...shared]){const brief=briefs.find(x=>x.id===row.id);if(brief)Object.assign(row,brief);}}
   const shares=await q.query('SELECT order_id,share_cents,earned FROM nx_staff_earning_shares WHERE test=$1 AND staff_id=$2',[test,a.id]);for(const row of [...mine,...shared]){const share=shares.find(x=>x.order_id===row.id);row.my_share_cents=share?.share_cents??0;row.earnings_available=!!share?.earned;}
   const payouts=await q.query("SELECT id,amount_cents,status,created_at,updated_at FROM nx_staff_payouts WHERE test=$1 AND staff_id=$2 ORDER BY created_at DESC LIMIT 100",[test,a.id]);
   const review=a.review?await q.query("SELECT "+orderFields+",assignee,checkout_id,collaborators FROM nx_staff_orders WHERE test=$1 AND status IN ('submitted','held') AND assignee<>$2 AND COALESCE(collaborators->>($2::text),'')<>'accepted' ORDER BY updated_at LIMIT 100",[test,a.id]):[];
   const reviewPayouts=a.review?await q.query("SELECT id,staff_id,amount_cents,status,created_at FROM nx_staff_payouts WHERE test=$1 AND staff_id<>$2 AND status IN ('requested','approved') ORDER BY created_at LIMIT 100",[test,a.id]):[];
   return res.json({name:a.name,test,claims:a.claims,canReview:a.review,founder:a.founder,open,mine,shared,invites,payouts,review,reviewPayouts,balance:{...balance,available:Math.max(0,balance.earned-balance.reserved-balance.paid)}});
  }
  if(action==='request'){
   const amount=req.body.amount;if(!Number.isSafeInteger(amount)||amount<1||amount>100000000)return c.fail(res,400,'Enter a valid amount in cents');
   const result=await q.query("INSERT INTO nx_staff_payouts(id,staff_id,amount_cents,test) SELECT $1::text,$2::text,$3::integer,$4::boolean WHERE $3::integer <= (SELECT "+sum+" FROM nx_staff_earning_shares WHERE staff_id=$2 AND test=$4 AND earned)-(SELECT COALESCE(SUM(amount_cents),0) FROM nx_staff_payouts WHERE staff_id=$2 AND test=$4 AND status IN ('requested','approved','paid')) ON CONFLICT DO NOTHING RETURNING id",[crypto.randomUUID(),a.id,amount,test]);
   if(!result.length)return c.fail(res,409,'Insufficient approved earnings or an active request already exists');
   const logged=await audit.send('deposit','Deposit requested',{'Staff member':a.id,'Amount':audit.money(amount),'Request':result[0].id},{test,key:'deposit-request:'+result[0].id});
   return res.json({ok:true,warning:logged?'Deposit request submitted for leadership review.':'Deposit request saved; Discord audit delivery was unavailable.'});
  }
  if(typeof id!=='string'||id.length>150)return c.fail(res,400,'Invalid record');
  if(['preview_invite','invite_staff','retry_invite','accept_invite','decline_invite','remove_staff','leave_shared'].includes(action)){
   const target=['preview_invite','invite_staff','retry_invite','remove_staff'].includes(action)?String(req.body.staffId||''):a.id;
   if(!/^\d{15,22}$/.test(target))return c.fail(res,400,'Enter a valid Discord user ID');
   if(['preview_invite','invite_staff','retry_invite'].includes(action)){
    if(target===a.id)return c.fail(res,400,'You cannot invite yourself');
    const member=await c.member(target);if(member?.user?.id!==target||member.user.bot||member.pending)return c.fail(res,403,'Invitee must be a verified human member of the Nexora server');const eligible=await s.access({id:target,name:member.user.username});
    if(!eligible||!await require('../lib/owner').check({id:target,issuedAt:Date.now()},false))return c.fail(res,403,'Invitee must be an eligible active staff member');
    const [owned]=await q.query("SELECT category,service,assignee FROM nx_staff_orders WHERE id=$1 AND test=$2 AND assignee IS NOT NULL AND (assignee=$3 OR $4::boolean) AND status='claimed'",[id,test,a.id,a.founder]);if(!owned||owned.assignee===target||(!a.founder&&!a.claims.includes(owned.category))||!eligible.claims.includes(owned.category))return c.fail(res,403,'Both staff must be authorized for this order department');
    const username=String(member.user.username||'').slice(0,80),displayName=String(member.nick||member.user.global_name||username).slice(0,100);
    if(action==='preview_invite')return res.json({staffId:target,username,displayName,department:owned.category});
    if(action==='invite_staff'&&req.body.confirmedStaffId!==target)return c.fail(res,400,'Confirm the verified staff identity before sending the invitation');
    const changed=action==='retry_invite'?await q.query("UPDATE nx_staff_orders SET updated_at=now() WHERE id=$1 AND test=$3 AND assignee=$2 AND status='claimed' AND category=ANY($5::text[]) AND collaborators->>($4::text)='pending' AND updated_at<now()-interval '1 minute' RETURNING id,service",[id,owned.assignee,test,target,eligible.claims]):await q.query("UPDATE nx_staff_orders SET collaborators=collaborators||jsonb_build_object($4::text,'pending'),collaborator_ready=false,updated_at=now() WHERE id=$1 AND test=$3 AND assignee=$2 AND status='claimed' AND category=ANY($5::text[]) AND NOT jsonb_exists(collaborators,$4) AND (SELECT count(*) FROM jsonb_object_keys(collaborators))<1 RETURNING id,service",[id,owned.assignee,test,target,eligible.claims]);
    if(!changed.length)return c.fail(res,409,'Order unavailable, invite already exists, wrong department, team limit reached or retry cooldown active');
    const log=await audit.deliver('claim','Staff invitation',{'Order reference':audit.ref(id),'Service':changed[0].service,'Invited staff':displayName+' (@'+username+')','Discord user ID':target,'Invited by':a.id},{test,invitee:target});
    return res.json({ok:true,warning:log.ok?'Invitation saved and Discord ping posted.':'Invitation saved. Discord ping failed: '+log.error});
   }
   let changed;
   if(action==='remove_staff')changed=await q.query("UPDATE nx_staff_orders SET collaborators=collaborators-$4::text,collaborator_ready=false,updated_at=now() WHERE id=$1 AND (assignee=$2 OR $5::boolean) AND test=$3 AND status='claimed' AND jsonb_exists(collaborators,$4) RETURNING id",[id,a.id,test,target,a.founder]);
   else if(action==='accept_invite')changed=await q.query("UPDATE nx_staff_orders SET collaborators=collaborators||jsonb_build_object($2::text,'accepted'),collaborator_ready=false,updated_at=now() WHERE id=$1 AND test=$3 AND status='claimed' AND collaborators->>($2::text)='pending' AND category=ANY($4::text[]) RETURNING id",[id,a.id,test,a.claims]);
   else changed=await q.query("UPDATE nx_staff_orders SET collaborators=collaborators-$2::text,collaborator_ready=false,status=CASE WHEN status='submitted' THEN 'claimed' ELSE status END,updated_at=now() WHERE id=$1 AND test=$3 AND status='claimed' AND reviewer IS NULL AND collaborators->>($2::text)=$4 RETURNING id",[id,a.id,test,action==='decline_invite'?'pending':'accepted']);
   if(!changed.length)return c.fail(res,409,'Invitation or assignment unavailable');
   const log=await audit.deliver('claim',({'accept_invite':'Staff invitation accepted','decline_invite':'Staff invitation declined','remove_staff':'Collaborator removed','leave_shared':'Collaborator left'})[action],{'Order reference':audit.ref(id),'Staff member':target,'Action by':a.id},{test});
   return res.json({ok:true,warning:log.ok?'Assignment updated and logged.':'Assignment updated; Discord log failed: '+log.error});
  }
  let rows=[];
  if(action==='confirm_contribution')rows=await q.query("UPDATE nx_staff_orders SET collaborator_ready=true,updated_at=now() WHERE id=$1 AND test=$3 AND status='claimed' AND collaborators->>($2::text)='accepted' AND category=ANY($4::text[]) AND NOT collaborator_ready RETURNING id",[id,a.id,test,a.claims]);
  else if(action==='claim')rows=await q.query("UPDATE nx_staff_orders SET assignee=$2,status='claimed',updated_at=now() WHERE id=$1 AND test=$3 AND status='open' AND category=ANY($4::text[]) RETURNING id",[id,a.id,test,a.claims]);
  else if(action==='release'||action==='unclaim')rows=await q.query("UPDATE nx_staff_orders SET assignee=NULL,collaborators='{}'::jsonb,collaborator_ready=false,reviewer=NULL,status='open',updated_at=now() WHERE id=$1 AND assignee=$2 AND test=$3 AND status='claimed' AND reviewer IS NULL RETURNING id",[id,a.id,test]);
  else if(action==='submit')rows=await q.query("UPDATE nx_staff_orders SET status='submitted',updated_at=now() WHERE id=$1 AND assignee=$2 AND test=$3 AND status='claimed' AND category=ANY($4::text[]) AND NOT EXISTS (SELECT 1 FROM jsonb_each_text(collaborators) WHERE value='pending') AND (collaborators='{}'::jsonb OR collaborator_ready) RETURNING id",[id,a.id,test,a.claims]);
  else if(['approve','hold','return_work','payout_approve','payout_reject','payout_paid'].includes(action)){
   if(!a.review)return c.fail(res,403,'Reviewer role required');
   if(action==='return_work'){rows=await q.query("UPDATE nx_staff_orders SET status='claimed',collaborator_ready=false,reviewer=$2,updated_at=now() WHERE id=$1 AND test=$3 AND status IN ('submitted','held') AND ($4::boolean OR (assignee<>$2 AND COALESCE(collaborators->>($2::text),'')<>'accepted')) RETURNING id",[id,a.id,test,a.founder]);}
   else if(action==='approve'||action==='hold'){
    if(action==='approve'&&req.body.checked!==true)return c.fail(res,400,'Confirm delivery and payment/refund review');
    rows=await q.query("UPDATE nx_staff_orders SET status=$4,reviewer=$2,updated_at=now() WHERE id=$1 AND test=$3 AND (status='submitted' OR ($5::boolean AND status='held' AND $4='approved')) AND (collaborators='{}'::jsonb OR collaborator_ready) AND ($5::boolean OR (assignee<>$2 AND COALESCE(collaborators->>($2::text),'')<>'accepted')) RETURNING id",[id,a.id,test,action==='approve'?'approved':'held',a.founder]);
   }else if(action==='payout_paid'){
    if(!test)return c.fail(res,403,'Live payout recording is disabled pending approved payroll integration');
    rows=await q.query("UPDATE nx_staff_payouts SET status='paid',reviewer=$2,payment_reference='sandbox-simulation',updated_at=now() WHERE id=$1 AND test=true AND status='approved' AND staff_id<>$2 RETURNING id",[id,a.id]);
   }else{
    if(action==='payout_approve'&&req.body.checked!==true)return c.fail(res,400,'Confirm balance and refund review');
    rows=await q.query("UPDATE nx_staff_payouts SET status=$4,reviewer=$2,updated_at=now() WHERE id=$1 AND test=$3 AND staff_id<>$2 AND status='requested' RETURNING id",[id,a.id,test,action==='payout_approve'?'approved':'rejected']);
   }
  }else return c.fail(res,400,'Unknown action');
  if(!rows.length)return c.fail(res,409,'Action unavailable, already claimed or not authorized');
  if(action.startsWith('payout_')){const [payout]=await q.query('SELECT staff_id,amount_cents,status FROM nx_staff_payouts WHERE id=$1 AND test=$2',[id,test]);await audit.send('deposit',({payout_approve:'Deposit approved',payout_reject:'Deposit rejected',payout_paid:'Simulated deposit recorded'})[action],{'Staff member':payout?.staff_id,'Amount':audit.money(payout?.amount_cents),'Reviewed by':a.id,'Request':id},{test,key:action+':'+id});}else{const [order]=await q.query('SELECT service,category,assignee,commission_cents,status,collaborators FROM nx_staff_orders WHERE id=$1 AND test=$2',[id,test]);await audit.send(['claim','release','unclaim','confirm_contribution'].includes(action)?'claim':'order',({confirm_contribution:'Collaborator confirmed contribution',return_work:'Work returned for changes',claim:'Order claimed',release:'Order released',unclaim:'Order unclaimed',submit:'Work submitted',approve:'Work and earnings approved',hold:'Order held for review'})[action],{'Order reference':audit.ref(id),...await audit.assignmentCustomer(q,id,test),'Service':order?.service,'Department':order?.category,'Action by':a.id,'Founder override':a.founder&&['approve','hold','return_work'].includes(action)&&(order?.assignee===a.id||order?.collaborators?.[a.id]==='accepted')?'Yes':'No','Assigned staff':order?.assignee,'Commission pool':audit.money(order?.commission_cents),'Collaborators':Object.entries(order?.collaborators||{}).filter(([k,v])=>v==='accepted').map(([k])=>k).join(', ')||'None'},{test,key:['claim','release','unclaim'].includes(action)?undefined:action+':'+id});}
  if(['claim','release','unclaim','submit','approve','hold','return_work'].includes(action)&&require('../lib/projects').enabled())try{const [order]=await q.query('SELECT project_id,checkout_id FROM nx_staff_orders WHERE id=$1',[id]);if(order?.project_id)await require('../lib/projects').syncProject(order.project_id);else if(order?.checkout_id){if(action==='claim')await require('../lib/receipt-mail').send(q,order.checkout_id,'claimed');await require('../lib/order-notices').automatic(q,'store',order.checkout_id)}}catch(e){console.error('Project status sync pending',e.code||e.name)}
  if(action==='approve'){const shares=await q.query("SELECT staff_id,share_cents FROM nx_staff_earning_shares WHERE test=$1 AND checkout_id=(SELECT checkout_id FROM nx_staff_orders WHERE id=$2) AND earned",[test,id]);if(shares.length){const totals={};for(const share of shares)totals[share.staff_id]=(totals[share.staff_id]||0)+share.share_cents;for(const [staffId,amount] of Object.entries(totals))await audit.deliver('deposit','Order commission unlocked',{'Order reference':audit.ref(id),'Staff member':staffId,'Approved earnings':audit.money(amount)},{test,key:'commission-unlocked:'+id+':'+staffId});}}
  return res.json({ok:true});
 }catch(e){console.error('Staff operation failed',e.code||e.name);return c.fail(res,503,'Staff workspace unavailable. Contact operations.')}
};
