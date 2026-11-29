const crypto=require('node:crypto'),c=require('../lib/common'),s=require('../lib/staff');
const audit=require('../lib/discord-audit');
const orderFields='id,service,category,quantity,paid_cents,commission_cents,status,created_at,updated_at';
const sum="COALESCE(SUM(commission_cents),0)::int";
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
   const mine=await q.query("SELECT "+orderFields+" FROM nx_staff_orders WHERE test=$1 AND assignee=$2 ORDER BY created_at DESC LIMIT 100",[test,a.id]);
   const [balance]=await q.query("SELECT (SELECT "+sum+" FROM nx_staff_orders WHERE test=$1 AND assignee=$2 AND status IN ('claimed','submitted')) AS pending,(SELECT "+sum+" FROM nx_staff_orders WHERE test=$1 AND assignee=$2 AND status='approved') AS earned,(SELECT COALESCE(SUM(amount_cents),0)::int FROM nx_staff_payouts WHERE test=$1 AND staff_id=$2 AND status IN ('requested','approved')) AS reserved,(SELECT COALESCE(SUM(amount_cents),0)::int FROM nx_staff_payouts WHERE test=$1 AND staff_id=$2 AND status='paid') AS paid",[test,a.id]);
   if(require('../lib/projects').enabled()){const projectIds=mine.map(x=>x.id);const briefs=await q.query("SELECT o.id,p.project_name,p.requirements,p.quote,p.id AS project_id FROM nx_staff_orders o JOIN nx_projects p ON p.id=o.project_id WHERE o.id=ANY($1::text[]) AND o.assignee=$2 AND o.test=$3",[projectIds,a.id,test]);for(const row of mine){const brief=briefs.find(x=>x.id===row.id);if(brief)Object.assign(row,brief);}}
   const payouts=await q.query("SELECT id,amount_cents,status,created_at,updated_at FROM nx_staff_payouts WHERE test=$1 AND staff_id=$2 ORDER BY created_at DESC LIMIT 100",[test,a.id]);
   const review=a.review?await q.query("SELECT "+orderFields+",assignee,checkout_id FROM nx_staff_orders WHERE test=$1 AND status='submitted' AND assignee<>$2 ORDER BY updated_at LIMIT 100",[test,a.id]):[];
   const reviewPayouts=a.review?await q.query("SELECT id,staff_id,amount_cents,status,created_at FROM nx_staff_payouts WHERE test=$1 AND staff_id<>$2 AND status IN ('requested','approved') ORDER BY created_at LIMIT 100",[test,a.id]):[];
   return res.json({name:a.name,test,claims:a.claims,canReview:a.review,open,mine,payouts,review,reviewPayouts,balance:{...balance,available:Math.max(0,balance.earned-balance.reserved-balance.paid)}});
  }
  if(action==='request'){
   const amount=req.body.amount;if(!Number.isSafeInteger(amount)||amount<1||amount>100000000)return c.fail(res,400,'Enter a valid amount in cents');
   const result=await q.query("INSERT INTO nx_staff_payouts(id,staff_id,amount_cents,test) SELECT $1,$2,$3,$4 WHERE $3 <= (SELECT "+sum+" FROM nx_staff_orders WHERE assignee=$2 AND test=$4 AND status='approved')-(SELECT COALESCE(SUM(amount_cents),0) FROM nx_staff_payouts WHERE staff_id=$2 AND test=$4 AND status IN ('requested','approved','paid')) ON CONFLICT DO NOTHING RETURNING id",[crypto.randomUUID(),a.id,amount,test]);
   if(!result.length)return c.fail(res,409,'Insufficient approved earnings or an active request already exists');
   await audit.send('deposit','Deposit requested',{'Staff member':a.id,'Amount':audit.money(amount),'Request':result[0].id},{test,key:'deposit-request:'+result[0].id});
   return res.json({ok:true});
  }
  if(typeof id!=='string'||id.length>150)return c.fail(res,400,'Invalid record');
  let rows=[];
  if(action==='claim')rows=await q.query("UPDATE nx_staff_orders SET assignee=$2,status='claimed',updated_at=now() WHERE id=$1 AND test=$3 AND status='open' AND category=ANY($4::text[]) RETURNING id",[id,a.id,test,a.claims]);
  else if(action==='release')rows=await q.query("UPDATE nx_staff_orders SET assignee=NULL,status='open',updated_at=now() WHERE id=$1 AND assignee=$2 AND test=$3 AND status='claimed' RETURNING id",[id,a.id,test]);
  else if(action==='submit')rows=await q.query("UPDATE nx_staff_orders SET status='submitted',updated_at=now() WHERE id=$1 AND assignee=$2 AND test=$3 AND status='claimed' AND category=ANY($4::text[]) RETURNING id",[id,a.id,test,a.claims]);
  else if(['approve','hold','payout_approve','payout_reject','payout_paid'].includes(action)){
   if(!a.review)return c.fail(res,403,'Reviewer role required');
   if(action==='approve'||action==='hold'){
    if(action==='approve'&&req.body.checked!==true)return c.fail(res,400,'Confirm delivery and payment/refund review');
    rows=await q.query("UPDATE nx_staff_orders SET status=$4,reviewer=$2,updated_at=now() WHERE id=$1 AND test=$3 AND status='submitted' AND assignee<>$2 RETURNING id",[id,a.id,test,action==='approve'?'approved':'held']);
   }else if(action==='payout_paid'){
    if(!test)return c.fail(res,403,'Live payout recording is disabled pending approved payroll integration');
    rows=await q.query("UPDATE nx_staff_payouts SET status='paid',reviewer=$2,payment_reference='sandbox-simulation',updated_at=now() WHERE id=$1 AND test=true AND status='approved' AND staff_id<>$2 RETURNING id",[id,a.id]);
   }else{
    if(action==='payout_approve'&&req.body.checked!==true)return c.fail(res,400,'Confirm balance and refund review');
    rows=await q.query("UPDATE nx_staff_payouts SET status=$4,reviewer=$2,updated_at=now() WHERE id=$1 AND test=$3 AND staff_id<>$2 AND status='requested' RETURNING id",[id,a.id,test,action==='payout_approve'?'approved':'rejected']);
   }
  }else return c.fail(res,400,'Unknown action');
  if(!rows.length)return c.fail(res,409,'Action unavailable, already claimed or not authorized');
  if(action.startsWith('payout_')){const [payout]=await q.query('SELECT staff_id,amount_cents,status FROM nx_staff_payouts WHERE id=$1 AND test=$2',[id,test]);await audit.send('deposit',({payout_approve:'Deposit approved',payout_reject:'Deposit rejected',payout_paid:'Simulated deposit recorded'})[action],{'Staff member':payout?.staff_id,'Amount':audit.money(payout?.amount_cents),'Reviewed by':a.id,'Request':id},{test,key:action+':'+id});}else{const [order]=await q.query('SELECT service,category,assignee,commission_cents,status FROM nx_staff_orders WHERE id=$1 AND test=$2',[id,test]);await audit.send(['claim','release'].includes(action)?'claim':'order',({claim:'Order claimed',release:'Order released',submit:'Work submitted',approve:'Work and earnings approved',hold:'Order held for review'})[action],{'Order reference':audit.ref(id),'Service':order?.service,'Department':order?.category,'Action by':a.id,'Assigned staff':order?.assignee,'Estimated commission':audit.money(order?.commission_cents)},{test,key:['claim','release'].includes(action)?undefined:action+':'+id});}
  if(['claim','release','submit','approve','hold'].includes(action)&&require('../lib/projects').enabled())try{const [order]=await q.query('SELECT project_id,checkout_id FROM nx_staff_orders WHERE id=$1',[id]);if(order?.project_id)await require('../lib/projects').syncProject(order.project_id);else if(order?.checkout_id)await require('../lib/order-notices').automatic(q,'store',order.checkout_id)}catch(e){console.error('Project status sync pending',e.code||e.name)}
  return res.json({ok:true});
 }catch(e){console.error('Staff operation failed',e.code||e.name);return c.fail(res,503,'Staff workspace unavailable. Contact operations.')}
};
