const c=require('./common'),s=require('./staff');
const enabled=()=>s.enabled()&&String(c.E.NEXORA_PROJECTS_ENABLED||'').trim().toLowerCase()==='true';
const messages={requested:['Order request received','Your project request is saved. No payment has been taken. Our team will review the scope.'],approved:['Your quote is ready','Your project quote has been approved and your secure Stripe checkout is ready. Sign in to your Nexora account to review the approved price and pay.'],declined:['Project request update','We cannot accept this request as submitted. Contact support for options.'],paid:['Order placed','Your payment has been confirmed and your order is in our department queue.'],in_progress:['Your project is in progress','A team member has claimed work on your project.'],ready:['Your order is ready','Your initial project work has been approved. Sign in and contact support for delivery details.']};
async function flush(q,id){
 if(!c.E.RESEND_API_KEY||!c.E.NEXORA_EMAIL_FROM)return;
 try{
 const rows=await q.query("SELECT p.id,p.email,p.test,p.status,p.checkout_id,m.event FROM nx_project_mail m JOIN nx_projects p ON p.id=m.project_id WHERE p.id=$1 AND m.sent_at IS NULL AND m.created_at>now()-interval '23 hours' AND p.email IS NOT NULL ORDER BY m.created_at",[id]);
 for(const r of rows){if(!messages[r.event]||(r.event==='approved'&&!r.checkout_id))continue;const to=r.test?c.E.NEXORA_TEST_EMAIL:r.email;if(!to)continue;
 const [subject,text]=messages[r.event];const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+c.E.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'nx/'+r.id+'/'+r.event},body:JSON.stringify({from:c.E.NEXORA_EMAIL_FROM,to:[to],subject:(r.test?'[TEST] ':'')+'Nexora Studios | '+subject,text:text+'\n\nOrder reference: '+r.id+'\n'+c.origin()+'/projects\n\nNexora Studios Support'})});
 if(response.ok){const result=await response.json();await q.query('UPDATE nx_project_mail SET sent_at=now(),provider_id=$3 WHERE project_id=$1 AND event=$2 AND sent_at IS NULL',[id,r.event,result.id]);}
 else console.error('Project email not sent',response.status);
 }
 }catch(e){console.error('Project notification pending',e.code||e.name)}
}
async function transition(q,id,event,expected){
 const rows=await q.query("WITH changed AS (UPDATE nx_projects SET status=$2,updated_at=now() WHERE id=$1 AND status=ANY($3::text[]) RETURNING id,email), queued AS (INSERT INTO nx_project_mail(project_id,event) SELECT id,$2 FROM changed WHERE email IS NOT NULL ON CONFLICT DO NOTHING) SELECT id FROM changed",[id,event,expected]);if(rows.length){await flush(q,id);if(['in_progress','ready'].includes(event)){const [project]=await q.query('SELECT test FROM nx_projects WHERE id=$1',[id]);await require('./discord-audit').send('order',event==='ready'?'Order ready':'Project in progress',{'Project reference':id},{test:project?.test,key:event+':'+id});}}return rows.length;
}
async function syncProject(id){
 if(!enabled()||!id)return;const q=s.db();
 const [r]=await q.query("SELECT p.status,COUNT(o.id)::int AS total,COUNT(o.id) FILTER(WHERE o.status='approved')::int AS approved,COUNT(o.id) FILTER(WHERE o.status IN ('claimed','submitted','approved'))::int AS started FROM nx_projects p LEFT JOIN nx_staff_orders o ON o.project_id=p.id WHERE p.id=$1 GROUP BY p.id",[id]);
 if(!r)return;if(r.total>0&&r.approved===r.total)await transition(q,id,'ready',['paid','in_progress']);else if(r.started>0)await transition(q,id,'in_progress',['paid']);await flush(q,id);
}
async function paidCheckout(session){
 if(!enabled())throw Error('Projects disabled');if(session.metadata?.studio!=='nexora'||!session.metadata?.project_id||session.status!=='complete'||session.payment_status!=='paid')return;
 const q=s.db(),id=session.metadata.project_id;
 const [p]=await q.query('SELECT * FROM nx_projects WHERE id=$1',[id]);if(!p||p.owner_id!==session.client_reference_id||p.test!==!session.livemode||session.currency!=='usd'||session.amount_total!==p.quote.total||p.checkout_id!==session.id)throw Error('Project payment mismatch');
 const quote=p.quote;
 const lines=[{id:session.id+'-dev',category:p.department,item_id:quote.type,service:quote.service,paid_cents:quote.dev},{id:session.id+'-host',category:'hosting',item_id:'hosting',service:'Managed hosting',paid_cents:quote.host},{id:session.id+'-maint',category:'maintenance',item_id:'maintenance',service:'Initial maintenance setup',paid_cents:quote.maintenance}].filter(x=>x.paid_cents>0).map(x=>({...x,commission_cents:x.category==='hosting'?0:Math.round(x.paid_cents/2)}));
 await q.query("WITH changed AS (UPDATE nx_projects SET status='paid',updated_at=now() WHERE id=$1 AND status='checkout_pending' RETURNING id,email), inserted AS (INSERT INTO nx_staff_orders(id,checkout_id,item_id,service,category,quantity,paid_cents,commission_cents,test,project_id) SELECT x.id,$2,x.item_id,x.service,x.category,1,x.paid_cents,x.commission_cents,$3,changed.id FROM changed CROSS JOIN jsonb_to_recordset($4::jsonb) AS x(id text,item_id text,service text,category text,paid_cents integer,commission_cents integer) ON CONFLICT DO NOTHING), queued AS (INSERT INTO nx_project_mail(project_id,event) SELECT id,'paid' FROM changed WHERE email IS NOT NULL ON CONFLICT DO NOTHING) SELECT id FROM changed",[id,session.id,p.test,JSON.stringify(lines)]);
 await flush(q,id);
}
module.exports={enabled,flush,transition,syncProject,paidCheckout};