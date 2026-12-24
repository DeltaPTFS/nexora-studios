// An explicit, expiring sandbox-order email test. Never changes payment mode.
const validEmail=x=>typeof x==='string'&&x.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x);
function testOverride(row,env=process.env,now=Date.now()){
 if(row?.test!==true||!/^google_[a-zA-Z0-9_-]{1,100}$/.test(row.owner_id||'')||!validEmail(row.email))return false;
 let cfg;try{cfg=JSON.parse(env.NEXORA_EMAIL_TEST_OVERRIDE||'null')}catch{return false}
 if(!cfg||typeof cfg.order!=='string'||!/^NX-[A-F0-9]{32}$/i.test(cfg.order)||cfg.order!==row.order_number||!validEmail(cfg.recipient)||cfg.recipient.toLowerCase()!==row.email.toLowerCase())return false;
 if(typeof cfg.until!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(cfg.until))return false;
 const until=Date.parse(cfg.until);return Number.isFinite(until)&&until>now&&until-now<=24*60*60*1000;
}
function recipient(row,env=process.env,now=Date.now()){return row.test?(testOverride(row,env,now)?row.email:env.NEXORA_TEST_EMAIL):row.email}
module.exports={testOverride,recipient};
