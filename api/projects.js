const crypto=require('node:crypto'),c=require('../lib/common'),s=require('../lib/staff'),p=require('../lib/projects'),cat=require('../project-catalog');
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const fields='id,project_name,requirements,quote,status,test,created_at,updated_at';
async function reviewer(u){try{const a=await s.access(u);return !!a?.review}catch{return false}}
async function stripeCustomer(u){
 const key=u.provider==='google'?'account_id':'discord_id';
 const query=new URLSearchParams({query:"metadata['"+key+"']:'"+u.id+"' AND metadata['studio']:'nexora'",limit:'100'});
 const r=await c.stripe('/customers/search?'+query);const existing=r.data.find(x=>!x.deleted&&x.metadata?.[key]===u.id&&x.metadata?.studio==='nexora');
 if(existing)return existing.id;
 const form=new URLSearchParams({name:u.name,['metadata['+key+']']:u.id,'metadata[studio]':'nexora'});
 return (await c.stripe('/customers',form,'nexora-customer-v1-'+u.id)).id;
}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');try{
 if(!['GET','POST'].includes(req.method))return c.fail(res,405,'Method not allowed');
 const u=await c.authorizedSession(req);if(!u)return c.fail(res,401,'Sign in first');
 if(!(u.provider==='google'&&/^google_[a-zA-Z0-9_-]{1,100}$/.test(u.id))&&!(!u.provider&&/^\d{15,22}$/.test(u.id)))return c.fail(res,403,'Invalid account');
 if(!p.enabled())return c.fail(res,503,'Project ordering is not configured yet');
 if(req.method==='POST'&&req.headers.origin!==c.origin())return c.fail(res,403,'Invalid origin');
 const q=s.db(),test=s.mode(),b=req.body||{};
 if(req.method==='GET'){
 const own=await q.query('SELECT '+fields+' FROM nx_projects WHERE owner_id=$1 AND test=$2 ORDER BY created_at DESC LIMIT 100',[u.id,test]);const review=await reviewer(u);
 const queue=review?await q.query("SELECT "+fields+" FROM nx_projects WHERE test=$1 AND status IN ('requested','approved','checkout_pending','paid','in_progress','ready','declined') ORDER BY created_at DESC LIMIT 100",[test]):[];
 return res.json({own,queue,review,test,emailAvailable:u.provider==='google'&&!!u.email});
 }
 if(!uuid(b.id))return c.fail(res,400,'Invalid project ID');
 if(b.action==='create'){
 let quote;try{quote=cat.calculate(b.config)}catch(e){return c.fail(res,400,e.message)}
 const name=(typeof b.name==='string'?b.name.trim():'')||quote.service,requirements=(typeof b.requirements==='string'?b.requirements.trim():'')||'No additional requests; use selected features.';
 if(name.length>120||requirements.length>3000||b.consent!==true)return c.fail(res,400,'Check project field lengths and accept terms');
 const email=u.provider==='google'&&typeof u.email==='string'&&u.email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email)?u.email:null;
 const rows=await q.query("WITH inserted AS (INSERT INTO nx_projects(id,owner_id,email,project_name,requirements,config,quote,department,test) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9) ON CONFLICT DO NOTHING RETURNING id,email), queued AS (INSERT INTO nx_project_mail(project_id,event) SELECT id,'requested' FROM inserted WHERE email IS NOT NULL ON CONFLICT DO NOTHING) SELECT id FROM inserted",[b.id,u.id,email,name,requirements,JSON.stringify(b.config),JSON.stringify(quote),quote.department,test]);
 if(!rows.length){const existing=await q.query('SELECT id FROM nx_projects WHERE id=$1 AND owner_id=$2 AND test=$3 AND config=$4::jsonb AND project_name=$5 AND requirements=$6',[b.id,u.id,test,JSON.stringify(b.config),name,requirements]);if(!existing.length)return c.fail(res,409,'Project reference already used with different details. Reopen builder to start a new request.');}
 if(rows.length)await require('../lib/discord-audit').send('order','Project request received',{'Project reference':b.id,'Service':quote.service,'Estimate':require('../lib/discord-audit').money(quote.total),'Customer':u.provider==='google'?'Google account':u.id},{test,key:'request:'+b.id});await p.flush(q,b.id);return res.json({id:b.id,status:'requested'});
 }
 if(['approve','decline','retry_email'].includes(b.action)){
 if(!await reviewer(u))return c.fail(res,403,'Executive Leadership required');
 const [project]=await q.query('SELECT owner_id,status FROM nx_projects WHERE id=$1 AND test=$2',[b.id,test]);if(!project)return c.fail(res,404,'Project not found');if(project.owner_id===u.id)return c.fail(res,403,'Cannot review your own project');
 if(b.action==='retry_email'){await p.flush(q,b.id);return res.json({ok:true});}
 if(b.action==='approve'&&b.checked!==true)return c.fail(res,400,'Confirm scope and pricing review');
 const next=b.action==='approve'?'approved':'declined';
 const rows=await q.query("WITH changed AS (UPDATE nx_projects SET status=$3,reviewer=$2,updated_at=now() WHERE id=$1 AND status='requested' AND test=$4 RETURNING id,email), queued AS (INSERT INTO nx_project_mail(project_id,event) SELECT id,$3 FROM changed WHERE email IS NOT NULL ON CONFLICT DO NOTHING) SELECT id FROM changed",[b.id,u.id,next,test]);
 if(!rows.length)return c.fail(res,409,'Request already reviewed');await require('../lib/discord-audit').send('order',next==='approved'?'Quote approved':'Quote declined',{'Project reference':b.id,'Reviewed by':u.id},{test,key:next+':'+b.id});await p.flush(q,b.id);return res.json({ok:true});
 }
 if(b.action==='checkout'){
 if(b.consent!==true)return c.fail(res,400,'Accept the terms and recurring charges');
 // Custom checkout stays sandbox-only until the full lifecycle is verified.
 if(!test||!/^([sr]k)_test_/.test(c.E.STRIPE_SECRET_KEY||''))return c.fail(res,503,'Custom checkout is sandbox-only');
 const [row]=await q.query('SELECT * FROM nx_projects WHERE id=$1 AND owner_id=$2 AND test=$3',[b.id,u.id,test]);if(!row||!['approved','checkout_pending'].includes(row.status))return c.fail(res,409,'Quote is not available for checkout');
 if(row.checkout_id){const existing=await c.stripe('/checkout/sessions/'+encodeURIComponent(row.checkout_id));if(existing.status==='open'&&existing.url)return res.json({url:existing.url});return c.fail(res,409,'Checkout is completed or expired. Contact support.');}
 if(row.status==='approved')await q.query("UPDATE nx_projects SET status='checkout_pending',checkout_started=now(),updated_at=now() WHERE id=$1 AND status='approved'",[row.id]);
 const [current]=await q.query('SELECT * FROM nx_projects WHERE id=$1',[row.id]);if(current.status!=='checkout_pending'||Date.now()-new Date(current.checkout_started).getTime()>20*3600000)return c.fail(res,409,'Checkout session requires staff review');
 const quote=current.quote,monthly=quote.monthly>0,key=u.provider==='google'?'account_id':'discord_id';
 const form=new URLSearchParams({mode:monthly?'subscription':'payment',success_url:c.origin()+'/success?session_id={CHECKOUT_SESSION_ID}',cancel_url:c.origin()+'/projects',client_reference_id:u.id,'metadata[studio]':'nexora','metadata[project_id]':row.id,['metadata['+key+']']:u.id,'automatic_tax[enabled]':'false',customer:await stripeCustomer(u)});
 if(monthly){form.set('payment_method_types[0]','card');await require('../lib/renewals').remember(u,test);form.set('subscription_data[metadata][studio]','nexora');form.set('subscription_data[metadata][project_id]',row.id);form.set('subscription_data[metadata]['+key+']',u.id)}
 const lines=[[quote.service,quote.dev,false],['Managed hosting',quote.host,true],['Maintenance',quote.maintenance,true]].filter(x=>x[1]>0);
 lines.forEach(([name,amount,recurring],i)=>{const k='line_items['+i+']';form.set(k+'[quantity]','1');form.set(k+'[price_data][currency]','usd');form.set(k+'[price_data][unit_amount]',String(amount));form.set(k+'[price_data][product_data][name]',name);if(recurring)form.set(k+'[price_data][recurring][interval]','month')});
 const session=await c.stripe('/checkout/sessions',form,'nx-project-checkout-'+row.id);
 await q.query("UPDATE nx_projects SET checkout_id=$2,checkout_url=$3 WHERE id=$1 AND status='checkout_pending' AND (checkout_id IS NULL OR checkout_id=$2)",[row.id,session.id,session.url]);return res.json({url:session.url});
 }
 return c.fail(res,400,'Unknown project action');
 }catch(e){console.error('Project operation failed',e.code||e.name);return c.fail(res,503,'Project service temporarily unavailable');}
};