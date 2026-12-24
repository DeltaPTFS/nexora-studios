const links=require('./discord-links'),staff=require('./staff');
const google=id=>typeof id==='string'&&/^google_[a-zA-Z0-9_-]{1,100}$/.test(id);
const discord=id=>typeof id==='string'&&/^\d{15,22}$/.test(id);
const verified=u=>u?.provider==='google'&&google(u.id)&&typeof u.email==='string'&&u.email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u.email);
const sameSession=(u,s)=>!!u&&u.id===s?.id&&Number.isFinite(u.issuedAt)&&u.issuedAt===s.issuedAt;
const binding=u=>({id:u.id,issuedAt:u.issuedAt});
async function remember(u){
 if(!links.enabled()||!verified(u))return;
 // This is verified identity/contact data only, not a payment or entitlement.
 await staff.db().query("INSERT INTO nx_billing_contacts(owner_id,test,email,customer_name) SELECT $1,m,$2,$3 FROM (VALUES(true),(false)) AS modes(m) ON CONFLICT(owner_id,test) DO UPDATE SET email=excluded.email,customer_name=excluded.customer_name,updated_at=now()",[u.id,u.email,String(u.name||'Nexora client').slice(0,150)]);
}
async function resolve(u){
 const base={customer:u,ids:[u.id],linked:false,googleId:google(u.id)?u.id:null,discordId:discord(u.id)?u.id:null};
 if(!links.enabled())return base;
 const q=staff.db(),[row]=await q.query('SELECT google_id,discord_id FROM nx_discord_links WHERE google_id=$1 OR discord_id=$1',[u.id]);
 if(!row)return base;
 const [contact]=await q.query('SELECT email,customer_name FROM nx_billing_contacts WHERE owner_id=$1 ORDER BY updated_at DESC LIMIT 1',[row.google_id]);
 const customer=google(u.id)?u:{id:row.google_id,provider:'google',name:contact?.customer_name||u.name,email:contact?.email};
 return {customer,ids:[row.google_id,row.discord_id],linked:true,googleId:row.google_id,discordId:row.discord_id};
}
module.exports={google,discord,verified,sameSession,binding,remember,resolve};
