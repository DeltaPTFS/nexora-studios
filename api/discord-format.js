const crypto=require('node:crypto'),c=require('../lib/common'),{formats,build,hasFormatRole}=require('../lib/formats');
const privateReply=content=>({type:4,data:{content,flags:64,allowed_mentions:{parse:[]}}});
const hasPerm=(p,flag)=>{try{return (BigInt(p||'0')&BigInt(flag))!==0n}catch{return false}};
const imageUrl=value=>{try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password)return null;if(['cdn.discordapp.com','media.discordapp.net'].includes(u.hostname)&&u.pathname.startsWith('/attachments/')){u.search='';u.hash='';return u.href}if(u.origin===c.origin())return u.href;return null}catch{return null}};
const attached=(data,name)=>{const id=data.options?.find(o=>o.name===name)?.value;if(!id)return null;const a=data.resolved?.attachments?.[id];if(!a||!/^image\/(png|jpeg|webp|gif)$/.test(a.content_type||'')||a.size>8*1024*1024)return null;return imageUrl(a.url)};
async function raw(req){if(Buffer.isBuffer(req.rawBody)){if(req.rawBody.length>256*1024)throw Error('Request too large');return req.rawBody}if(typeof req.rawBody==='string'){const b=Buffer.from(req.rawBody);if(b.length>256*1024)throw Error('Request too large');return b}let chunks=[],n=0;for await(const chunk of req){const b=Buffer.from(chunk);n+=b.length;if(n>256*1024)throw Error('Request too large');chunks.push(b)}return Buffer.concat(chunks)}
async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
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
