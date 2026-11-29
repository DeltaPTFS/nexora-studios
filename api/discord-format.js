const crypto=require('node:crypto'),c=require('../lib/common'),{formats,build,hasFormatRole}=require('../lib/formats');
const privateReply=content=>({type:4,data:{content,flags:64,allowed_mentions:{parse:[]}}});
const hasPerm=(p,flag)=>{try{return (BigInt(p||'0')&BigInt(flag))!==0n}catch{return false}};
const imageUrl=value=>{try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password)return null;if(['cdn.discordapp.com','media.discordapp.net'].includes(u.hostname)&&u.pathname.startsWith('/attachments/')){u.search='';u.hash='';return u.href}if(u.origin===c.origin())return u.href;return null}catch{return null}};
const attached=(data,name)=>{const id=data.options?.find(o=>o.name===name)?.value;if(!id)return null;const a=data.resolved?.attachments?.[id];if(!a||!/^image\/(png|jpeg|webp|gif)$/.test(a.content_type||'')||a.size>8*1024*1024)return null;return imageUrl(a.url)};
async function raw(req){if(Buffer.isBuffer(req.rawBody)){if(req.rawBody.length>256*1024)throw Error('Request too large');return req.rawBody}if(typeof req.rawBody==='string'){const b=Buffer.from(req.rawBody);if(b.length>256*1024)throw Error('Request too large');return b}let chunks=[],n=0;for await(const chunk of req){const b=Buffer.from(chunk);n+=b.length;if(n>256*1024)throw Error('Request too large');chunks.push(b)}return Buffer.concat(chunks)}
async function botNotice(req,res){
 const secret=String(c.E.NEXORA_BOT_BRIDGE_SECRET||''),time=String(req.headers['x-nexora-time']||''),sig=String(req.headers['x-nexora-signature']||'');
 if(req.method!=='POST'||secret.length<32||!/^\d{13}$/.test(time)||Math.abs(Date.now()-Number(time))>30000||!/^[a-f0-9]{64}$/.test(sig))return c.fail(res,403,'Forbidden');
 try{
 const bytes=await raw(req);if(bytes.length>8192)return c.fail(res,413,'Request too large');
 const expected=crypto.createHmac('sha256',secret).update('POST\n/notice\n'+time+'\n').update(bytes).digest();
 if(!crypto.timingSafeEqual(Buffer.from(sig,'hex'),expected))return c.fail(res,403,'Forbidden');
 const b=JSON.parse(bytes.toString('utf8'));if(!/^\d{15,22}$/.test(b.actor||'')||!/^NX-[A-F0-9]{32}$/.test(b.order||''))return c.fail(res,400,'Invalid order or staff identity');
 const owner=require('../lib/owner'),staff=require('../lib/staff');
 if(!owner.enabled()||!staff.enabled())return c.fail(res,503,'Website order workspace unavailable');
 const u=await owner.check({id:b.actor,issuedAt:Date.now()},false);if(!u)return c.fail(res,403,'Staff account is not permitted');
 const m=await c.member(b.actor);if(m.user?.id!==b.actor||!Array.isArray(m.roles)||!m.roles.some(x=>['1575708568110501958','1575709174904389794'].includes(x)))return c.fail(res,403,'Founder or Executive Leadership required');
 const q=staff.db(),test=staff.mode();
 const [p]=await q.query("SELECT id FROM nx_projects WHERE order_number=$1 AND test=$2",[b.order,test]);
 const [r]=p?[]:await q.query("SELECT checkout_id FROM nx_store_receipts WHERE order_number=$1 AND test=$2",[b.order,test]);
 if(!p&&!r)return c.fail(res,404,'Order not found in current environment');
 if(r&&!m.roles.includes('1575708568110501958'))return c.fail(res,403,'Founder role required for store notifications');
 const result=await require('../lib/order-notices').send(q,{kind:p?'project':'store',id:p?p.id:r.checkout_id,event:b.event,channels:b.channels,message:b.message,emailFormat:b.emailFormat,actor:b.actor,mode:test});
 return res.json({ok:true,warning:result.map(x=>x.channel+': '+x.detail).join(' · ')});
 }catch(e){if(e.noticeStatus)return c.fail(res,e.noticeStatus,e.message);return c.fail(res,503,'Website notification unavailable')}
}
async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.query?.bridge==='notice')return botNotice(req,res);
 const configuredKey=(c.E.DISCORD_PUBLIC_KEY||'').trim();
 if(req.method==='GET')return res.status(200).json({service:'Nexora Discord interactions',version:2,publicKeyConfigured:/^[a-f0-9]{64}$/i.test(configuredKey),publicKeySuffix:/^[a-f0-9]{64}$/i.test(configuredKey)?configuredKey.slice(-8):null,applicationId:c.E.DISCORD_CLIENT_ID||null});
 if(req.method!=='POST')return res.status(405).end();
 const key=configuredKey,sig=req.headers['x-signature-ed25519'],stamp=req.headers['x-signature-timestamp'];
 if(!/^[a-f0-9]{64}$/i.test(key||'')||typeof sig!=='string'||!/^[a-f0-9]{128}$/i.test(sig)||typeof stamp!=='string'||!/^\d{10}$/.test(stamp)||Math.abs(Date.now()/1000-Number(stamp))>300){console.warn('Discord verification rejected: missing or malformed key, signature or timestamp');return res.status(401).end()}
 let body;
 try{const bytes=await raw(req),publicKey=crypto.createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(key,'hex')]),format:'der',type:'spki'});if(!crypto.verify(null,Buffer.concat([Buffer.from(stamp),bytes]),publicKey,Buffer.from(sig,'hex'))){console.warn('Discord verification rejected: signature mismatch',{bodyLength:bytes.length});return res.status(401).end()}body=JSON.parse(bytes.toString('utf8'))}catch{console.warn('Discord verification rejected: raw request could not be verified');return res.status(401).end()}
 if(body.type===1){console.info('Discord signed PING accepted');return res.status(200).json({type:1})}
 if(body.type!==2||body.data?.name!=='format')return res.json(privateReply('This endpoint currently supports /format only.'));
 if(body.application_id!==c.E.DISCORD_CLIENT_ID)return res.json(privateReply('The Discord application ID does not match this website configuration.'));
 if(body.guild_id!==c.E.DISCORD_GUILD_ID)return res.json(privateReply('This command is not configured for this server. Check the guild ID.'));
 const userId=body.member?.user?.id;
 if(!/^\d{15,22}$/.test(userId||''))return res.json(privateReply('Unable to identify your Discord membership.'));
 let member;try{member=await c.discord('/guilds/'+body.guild_id+'/members/'+userId,{headers:{Authorization:'Bot '+c.E.DISCORD_BOT_TOKEN},signal:AbortSignal.timeout(1800)})}catch(e){console.warn('Format role lookup failed');return res.json(privateReply('Unable to verify your Discord roles. Please retry.'))}
 if(!hasFormatRole(member.roles))return res.json(privateReply('Discord did not return the required role (1575709174904389794) on your account.'));
 try{const d=body.data,option=name=>d.options?.find(o=>o.name===name)?.value,template=option('template'),publish=option('publish')===true;if(!formats[template])return res.json(privateReply('Unknown format.'));const banner=attached(d,'banner')||imageUrl(c.E.FORMAT_BANNER_URL),divider=attached(d,'divider')||imageUrl(c.E.FORMAT_DIVIDER_URL);if(!banner||!divider)return res.json(privateReply('Attach the approved Get Started banner and blue divider, or configure the permanent asset URLs.'));if(publish&&!(hasPerm(body.app_permissions,2048)&&hasPerm(body.app_permissions,16384)||hasPerm(body.app_permissions,8)))return res.json(privateReply('The bot needs Send Messages and Embed Links in this channel.'));const components=build(template,{banner,divider,origin:c.origin()});return res.json({type:4,data:{flags:32768|(publish?0:64),components,allowed_mentions:{parse:[]}}})}catch{return res.json(privateReply('Unable to render format. Check the selected images and setup.'))}
}
module.exports=handler;module.exports.config={api:{bodyParser:false}};
