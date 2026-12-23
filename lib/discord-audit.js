const crypto=require('node:crypto'),c=require('./common'),emoji=require('./discord-emoji');
const CHANNELS=Object.freeze({server:'1568794909496967290',deposit:'1576405388251627540',order:'1576405448775438376',claim:'1576406121868951744',loa:'1577540340439842867'});
const short=v=>String(v??'').slice(0,240);
const money=n=>Number.isInteger(n)?'$'+(n/100).toFixed(2):'Unknown';
const ref=v=>crypto.createHash('sha256').update(String(v)).digest('hex').slice(0,16);
async function deliver(kind,title,fields={},opts={}){
 if(!CHANNELS[kind])return {ok:false,error:'Invalid log channel'};if(!c.E.DISCORD_BOT_TOKEN)return {ok:false,error:'Discord bot token or guild ID missing'};if(String(c.E.NEXORA_DISCORD_LOGS||'').trim().toLowerCase()==='false')return {ok:false,error:'Discord logs disabled'};
 try{
 const headers={Authorization:'Bot '+String(c.E.DISCORD_BOT_TOKEN).trim().replace(/^Bot\s+/i,'')};
 const channel=await c.discord('/channels/'+CHANNELS[kind],{headers,signal:AbortSignal.timeout(5000)});
 if(channel.guild_id!==(await c.guildDirectory()).id)return {ok:false,error:'Log channel belongs to a different guild'};
 const icons=await emoji.get(c,channel.guild_id,headers);
 const embed={title:short(emoji.label(icons,emoji.eventIcon(kind,title,fields),(opts.test?'[SANDBOX] ':'')+short(title))),color:['loa','deposit'].includes(kind)&&[0x248046,0xda373c].includes(opts.color)?opts.color:0x0099ff,fields:Object.entries(fields).filter(([,v])=>v!==null&&v!==undefined).slice(0,12).map(([name,value])=>({name:short(emoji.label(icons,emoji.fieldIcon(name),short(name))),value:short(value)||'—',inline:true})),footer:{text:'Nexora Studios · Operations audit'},timestamp:new Date().toISOString()};
 const body={embeds:[embed],allowed_mentions:{parse:[]}};
 if(kind==='order'&&Array.isArray(opts.roles)){const roles=[...new Set(opts.roles.filter(x=>typeof x==='string'&&/^\d{15,22}$/.test(x)))].slice(0,20);if(roles.length){body.content=roles.map(x=>'<@&'+x+'>').join(' ')+' — review this order in the Orders workspace.';body.allowed_mentions={parse:[],roles};body.components=[{type:1,components:[{type:2,style:5,label:'Open Orders',url:c.origin()+'/projects'}]}];}}
 if(kind==='claim'&&/^\d{15,22}$/.test(opts.invitee||'')){body.content='<@'+opts.invitee+'> You have a staff order invitation.';body.allowed_mentions={parse:[],users:[opts.invitee]};body.components=[{type:1,components:[{type:2,style:5,label:'Review & join order',url:c.origin()+'/staff#staff-invitations'}]}];}
 if(kind==='loa'&&opts.loaId){body.components=[{type:1,components:[{type:2,style:3,label:'Approve',custom_id:'loa:approve:'+opts.loaId},{type:2,style:4,label:'Deny',custom_id:'loa:deny:'+opts.loaId}]}];}
 if(opts.key){body.nonce=ref(kind+':'+opts.key);body.enforce_nonce=true}
 const message=await c.discord('/channels/'+CHANNELS[kind]+'/messages',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(7000)});
 if(!/^\d{15,22}$/.test(message?.id||'')||message.channel_id!==CHANNELS[kind])return {ok:false,error:'Discord did not confirm the message in the expected channel'};
 return {ok:true,messageId:message.id,channelId:CHANNELS[kind],guildId:channel.guild_id};
 }catch(e){const error=e.discordStatus===403?'Discord missing channel permissions':e.discordStatus===404?'Discord channel not found':e.discordStatus===401?'Discord bot token rejected':e.discordStatus===429?'Discord rate limited':'Discord request failed';console.error('Discord audit delivery failed',kind,error);return {ok:false,error}}
}
async function send(...args){return (await deliver(...args)).ok}
const snow=id=>typeof id==='string'&&/^\d{15,22}$/.test(id);
async function customerFields(ownerId,storedName){
 const google=typeof ownerId==='string'&&/^google_[a-zA-Z0-9_-]{1,100}$/.test(ownerId);
 let name=typeof storedName==='string'&&storedName.trim()?storedName.trim().slice(0,150):null,discordId=snow(ownerId)?ownerId:null;
 if(google){try{const s=require('./staff');if(s.enabled()){const q=s.db();if(!name){const [account]=await q.query("SELECT name FROM nx_accounts WHERE id=$1 AND provider='google'",[ownerId]);name=account?.name||null;}const links=require('./discord-links');if(links.enabled())discordId=await links.get(ownerId);}}catch(e){console.warn('Order audit identity lookup unavailable',e.code||e.name);}}
 if(name)name=String(name).replace(/[\r\n\t]/g,' ').replace(/@/g,'@\u200b').slice(0,150);
 return {'Google account name':google?(name||'Not recorded on this order'):'Not a Google order','Customer Discord':snow(discordId)?'<@'+discordId+'>':google?'Not linked or unavailable':'Not recorded'};
}
async function projectCustomer(q,id){try{const [p]=await q.query('SELECT owner_id,customer_name FROM nx_projects WHERE id=$1',[id]);return p?customerFields(p.owner_id,p.customer_name):{};}catch(e){console.warn('Project audit identity unavailable',e.code||e.name);return {};}}
async function storeCustomer(q,id){try{const [r]=await q.query("SELECT r.owner_id,a.name FROM nx_store_receipts r LEFT JOIN nx_accounts a ON a.id=r.owner_id AND a.provider='google' WHERE r.checkout_id=$1",[id]);return r?customerFields(r.owner_id,r.name):{};}catch(e){console.warn('Store audit identity unavailable',e.code||e.name);return {};}}
async function assignmentCustomer(q,id,test){try{const [r]=await q.query('SELECT project_id,checkout_id FROM nx_staff_orders WHERE id=$1 AND test=$2',[id,test]);return r?(r.project_id?projectCustomer(q,r.project_id):storeCustomer(q,r.checkout_id)):{};}catch(e){console.warn('Assignment audit identity unavailable',e.code||e.name);return {};}}
async function payment(session){
 if(session.metadata?.studio!=='nexora'||session.status!=='complete'||session.payment_status!=='paid'||!Number.isSafeInteger(session.amount_total)||session.amount_total<=0||session.currency!=='usd')return false;
 const direct=session.metadata.discord_id===session.client_reference_id&&snow(session.client_reference_id),google=session.metadata.account_id===session.client_reference_id&&/^google_[a-zA-Z0-9_-]{1,100}$/.test(session.client_reference_id||'');let identity=await customerFields(direct||google?session.client_reference_id:null,google?session.metadata.google_account_name:null);try{const s=require('./staff');if(s.enabled()&&session.metadata.project_id){const fields=await projectCustomer(s.db(),session.metadata.project_id);if(Object.keys(fields).length)identity=fields;}}catch{};
 let roles=[];try{const staff=require('./staff');if(staff.enabled()&&session.metadata.project_id){const rows=await staff.db().query('SELECT DISTINCT category FROM nx_staff_orders WHERE project_id=$1 AND test=$2',[session.metadata.project_id,!session.livemode]);roles=rows.flatMap(r=>staff.claimRoles(r.category));}}catch{} 
 return send('order','Payment confirmed',{'Order reference':session.metadata.project_id||ref(session.id),...identity,'Initial payment':money(session.amount_total),'Billing':session.mode==='subscription'?'Monthly subscription':'One-time'}, {test:!session.livemode,key:'paid:'+session.id,roles});
}
module.exports={send,deliver,payment,money,ref,CHANNELS,customerFields,projectCustomer,storeCustomer,assignmentCustomer};
