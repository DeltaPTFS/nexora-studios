const crypto=require('node:crypto'),c=require('./common');
const CHANNELS=Object.freeze({server:'1568794909496967290',deposit:'1576405388251627540',order:'1576405448775438376',claim:'1576406121868951744'});
const colors={server:0x0099ff,deposit:0x9b59b6,order:0x2ecc71,claim:0x3498db};
const short=v=>String(v??'').slice(0,240);
const money=n=>Number.isInteger(n)?'$'+(n/100).toFixed(2):'Unknown';
const ref=v=>crypto.createHash('sha256').update(String(v)).digest('hex').slice(0,16);
async function send(kind,title,fields={},opts={}){
 if(!CHANNELS[kind]||!c.E.DISCORD_BOT_TOKEN||!c.E.DISCORD_GUILD_ID||c.E.NEXORA_DISCORD_LOGS==='false')return false;
 try{
 const channel=await c.discord('/channels/'+CHANNELS[kind],{headers:{Authorization:'Bot '+c.E.DISCORD_BOT_TOKEN}});
 if(channel.guild_id!==c.E.DISCORD_GUILD_ID)throw Error('Log channel belongs to a different guild');
 const embed={title:(opts.test?'[SANDBOX] ':'')+short(title),color:colors[kind],fields:Object.entries(fields).filter(([,v])=>v!==null&&v!==undefined).slice(0,12).map(([name,value])=>({name:short(name),value:short(value)||'—',inline:true})),footer:{text:'Nexora Studios · Operations audit'},timestamp:new Date().toISOString()};
 const body={embeds:[embed],allowed_mentions:{parse:[]}};
 if(opts.key){body.nonce=ref(kind+':'+opts.key);body.enforce_nonce=true}
 await c.discord('/channels/'+CHANNELS[kind]+'/messages',{method:'POST',headers:{Authorization:'Bot '+c.E.DISCORD_BOT_TOKEN,'Content-Type':'application/json'},body:JSON.stringify(body)});
 return true;
 }catch(e){console.error('Discord audit delivery failed',kind,e.name);return false}
}
async function payment(session){
 if(session.metadata?.studio!=='nexora'||session.status!=='complete'||session.payment_status!=='paid'||!Number.isSafeInteger(session.amount_total)||session.amount_total<=0||session.currency!=='usd')return false;
 const direct=session.metadata.discord_id===session.client_reference_id&&/^\d{15,22}$/.test(session.client_reference_id||'');
 return send('order','Payment confirmed',{'Order reference':session.metadata.project_id||ref(session.id),'Customer':direct?session.client_reference_id:'Google account','Initial payment':money(session.amount_total),'Billing':session.mode==='subscription'?'Monthly subscription':'One-time'}, {test:!session.livemode,key:'paid:'+session.id});
}
module.exports={send,payment,money,ref,CHANNELS};
