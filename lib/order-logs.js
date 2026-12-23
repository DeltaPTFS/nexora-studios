const c=require('./common'),a=require('./discord-audit'),s=require('./staff');
async function flush(q,id){
 const rows=await q.query("UPDATE nx_order_log_outbox SET attempts=attempts+1,lease_until=now()+interval '2 minutes' WHERE project_id=$1 AND sent_at IS NULL AND (lease_until IS NULL OR lease_until<now()) RETURNING project_id",[id]);
 if(!rows.length)return false;
 try{
 const [p]=await q.query('SELECT id,owner_id,customer_name,quote,department,test FROM nx_projects WHERE id=$1',[id]);if(!p)throw Error('Missing project');
 const result=await a.deliver('order','Project request received',{'Project reference':p.id,'Service':p.quote.service,'Estimate':a.money(p.quote.total),...await a.customerFields(p.owner_id,p.customer_name)},{test:p.test,key:'request:'+p.id,roles:s.claimRoles(p.department)});
 await q.query("UPDATE nx_order_log_outbox SET sent_at=CASE WHEN $2::boolean THEN now() ELSE NULL END,last_error=$3,lease_until=NULL WHERE project_id=$1 AND sent_at IS NULL",[id,result.ok,result.error||null]);return result.ok;
 }catch(e){await q.query("UPDATE nx_order_log_outbox SET last_error='Delivery processing failed',lease_until=NULL WHERE project_id=$1 AND sent_at IS NULL",[id]);return false}
}
async function sweep(){if(!s.enabled()||!c.E.NEXORA_STAFF_DATABASE_URL)return {disabled:true};const q=s.db();const rows=await q.query("SELECT project_id FROM nx_order_log_outbox WHERE sent_at IS NULL AND (lease_until IS NULL OR lease_until<now()) ORDER BY created_at LIMIT 15");let sent=0;for(const row of rows)if(await flush(q,row.project_id))sent++;return {checked:rows.length,sent}}
module.exports={flush,sweep};