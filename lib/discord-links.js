const c=require('./common'),audit=require('./discord-audit'),staff=require('./staff');
const enabled=()=>staff.enabled()&&c.E.NEXORA_DISCORD_LINK_ENABLED==='true';
const isGoogle=id=>typeof id==='string'&&/^google_[a-zA-Z0-9_-]{1,100}$/.test(id);
async function get(id){if(!enabled()||!isGoogle(id))return null;const [row]=await staff.db().query('SELECT discord_id FROM nx_discord_links WHERE google_id=$1',[id]);return row?.discord_id||null}
async function link(googleId,discordId){
 if(!enabled()||!isGoogle(googleId)||!/^\d{15,22}$/.test(discordId))throw Error('Invalid link');
 const q=staff.db();await q.query('INSERT INTO nx_discord_links(google_id,discord_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[googleId,discordId]);
 if(await get(googleId)!==discordId)return false;
 await audit.send('server','Discord account linked',{'Discord user':discordId},{key:'link:'+googleId});return true;
}
function paid(s,id){return s.livemode===true&&s.metadata?.studio==='nexora'&&s.metadata.account_id===id&&s.client_reference_id===id&&s.status==='complete'&&s.payment_status==='paid'&&Number.isSafeInteger(s.amount_total)&&s.amount_total>0&&s.currency==='usd'}
async function grantForPayment(s){
 if(!enabled()||!isGoogle(s.client_reference_id)||!paid(s,s.client_reference_id))return false;
 const id=await get(s.client_reference_id);if(!id)return false;
 await c.grant(id);await audit.send('server','Verified Client assigned',{'Discord user':id,'Role':c.CLIENT_ROLE_ID,'Order reference':audit.ref(s.id)},{key:'verified:'+s.id});return true;
}
async function verifyHistory(googleId){
 if(!enabled()||!isGoogle(googleId)||!/^([sr]k)_live_/.test(c.E.STRIPE_SECRET_KEY||''))return false;
 const query=new URLSearchParams({query:"metadata['account_id']:'"+googleId+"' AND metadata['studio']:'nexora'",limit:'100'});
 const customers=await c.stripe('/customers/search?'+query);
 for(const customer of customers.data.filter(x=>!x.deleted&&x.metadata?.account_id===googleId&&x.metadata?.studio==='nexora')){
 let after;for(let page=0;page<5;page++){
 const params=new URLSearchParams({customer:customer.id,limit:'100'});if(after)params.set('starting_after',after);
 const result=await c.stripe('/checkout/sessions?'+params);const order=result.data.find(x=>paid(x,googleId));if(order)return grantForPayment(order);
 if(!result.has_more||!result.data.length)break;after=result.data[result.data.length-1].id;
 }}
 return false;
}
module.exports={enabled,get,link,grantForPayment,verifyHistory};