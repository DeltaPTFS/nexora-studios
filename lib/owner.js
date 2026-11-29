const c=require('./common');
const FOUNDER_ROLE='1575708568110501958';
const enabled=()=>String(c.E.NEXORA_OWNER_ENABLED||'').trim().toLowerCase()==='true';
const valid=id=>typeof id==='string'&&/^([0-9]{15,22}|google_[a-zA-Z0-9_-]{1,100})$/.test(id);
const db=()=>{if(!enabled()||!c.E.NEXORA_STAFF_DATABASE_URL)throw Error('Owner database unavailable');return require('@neondatabase/serverless').neon(c.E.NEXORA_STAFF_DATABASE_URL)};
async function founder(u){if(!u||u.provider||!/^\d{15,22}$/.test(u.id))return false;try{return (await c.memberForSession(u)).roles.includes(FOUNDER_ROLE)}catch{return false}}
async function check(u,record=true){
 if(!u||!valid(u.id)||(u.provider==='google')!==u.id.startsWith('google_'))return null;
 if(!enabled())return u;
 const q=db();
 if(record)await q.query("INSERT INTO nx_accounts(id,provider,name) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET name=excluded.name,last_seen=now()",[u.id,u.provider==='google'?'google':'discord',String(u.name||'Unknown account').slice(0,100)]);
 const rows=await q.query("SELECT a.banned_at,a.revoked_before FROM nx_accounts a WHERE a.id=$1 OR a.id IN (SELECT CASE WHEN google_id=$1 THEN discord_id ELSE google_id END FROM nx_discord_links WHERE google_id=$1 OR discord_id=$1)",[u.id]);
 if(rows.some(r=>r.banned_at||r.revoked_before&&(!Number.isFinite(u.issuedAt)||u.issuedAt<=new Date(r.revoked_before).getTime())))return null;
 return u;
}
module.exports={FOUNDER_ROLE,enabled,valid,db,founder,check};