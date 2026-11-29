const crypto=require('node:crypto'),c=require('./common');
const CHANNELS=Object.freeze({server:'1568794909496967290',deposit:'1576405388251627540',order:'1576405448775438376',claim:'1576406121868951744'});
const colors={server:0x0099ff,deposit:0x9b59b6,order:0x2ecc71,claim:0x3498db};
const short=v=>String(v??'').slice(0,240);
const money=n=>Number.isInteger(n)?'$'+(n/100).toFixed(2):'Unknown';
const ref=v=>crypto.createHash('sha256').update(String(v)).digest('hex').slice(0,16);
async function deliver(kind,title,fields={},opts={}){
 if(!CHANNELS[kind])return {ok:false,error:'Invalid log channel'};if(!c.E.DISCORD_BOT_TOKEN)return {ok:false,error:'Discord bot token or guild ID missing'};if(String(c.E.NEXORA_DISCORD_LOGS||'').trim().toLowerCase()==='false')return {ok:false,error:'Discord logs disabled'};
 try{
 const headers={Authorization:'Bot '+String(c.E.DISCORD_BOT_TOKEN).trim().replace(/^Bot\s+/i,'')};
 const channel=await c.discord('/channels/'+CHANNELS[kind],{headers,signal:AbortSignal.timeout(5000)});
 if(channel.guild_id!==(await c.guildDirectory()).id)return {ok:false,error:'Log channel belongs to a different guild'};
 const embed={title:(opts.test?'[SANDBOX] ':'')+short(title),color:colors[kind],fields:Object.entries(fields).filter(([,v])=>v!==null&&v!==undefined).slice(0,12).map(([name,value])=>({name:short(name),value:short(value)||'—',inline:true})),footer:{text:'Nexora Studios · Operations audit'},timestamp:new Date().toISOString()};
 const body={embeds:[embed],allowed_mentions:{parse:[]}};
 if(kind==='claim'&&/^\d{15,22}$/.test(opts.invitee||'')){body.content='<@'+opts.invitee+'> You have a staff order invitation.';body.allowed_mentions={parse:[],users:[opts.invitee]};body.components=[{type:1,components:[{type:2,style:5,label:'Review & join order',url:c.origin()+'/staff#staff-invitations'}]}];}
 if(opts.key){body.nonce=ref(kind+':'+opts.key);body.enforce_nonce=true}
 const message=await c.discord('/channels/'+CHANNELS[kind]+'/messages',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(7000)});
 if(!/^\d{15,22}$/.test(message?.id||'')||message.channel_id!==CHANNELS[kind])return {ok:false,error:'Discord did not confirm the message in the expected channel'};
 return {ok:true,messageId:message.id,channelId:CHANNELS[kind],guildId:channel.guild_id};
 }catch(e){const error=e.discordStatus===403?'Discord missing channel permissions':e.discordStatus===404?'Discord channel not found':e.discordStatus===401?'Discord bot token rejected':e.discordStatus===429?'Discord rate limited':'Discord request failed';console.error('Discord audit delivery failed',kind,error);return {ok:false,error}}
}
async function send(...args){return (await deliver(...args)).ok}
async function payment(session){
 if(session.metadata?.studio!=='nexora'||session.status!=='complete'||session.payment_status!=='paid'||!Number.isSafeInteger(session.amount_total)||session.amount_total<=0||session.currency!=='usd')return false;
 const direct=session.metadata.discord_id===session.client_reference_id&&/^\d{15,22}$/.test(session.client_reference_id||'');
 return send('order','Payment confirmed',{'Order reference':session.metadata.project_id||ref(session.id),'Customer':direct?session.client_reference_id:'Google account','Initial payment':money(session.amount_total),'Billing':session.mode==='subscription'?'Monthly subscription':'One-time'}, {test:!session.livemode,key:'paid:'+session.id});
}
module.exports={send,deliver,payment,money,ref,CHANNELS};
