const crypto=require('node:crypto'),c=require('../lib/common'),{formats,build}=require('../lib/formats');
const privateReply=content=>({type:4,data:{content,flags:64,allowed_mentions:{parse:[]}}});
const hasPerm=(p,flag)=>{try{return (BigInt(p||'0')&BigInt(flag))!==0n}catch{return false}};
const imageUrl=value=>{try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password)return null;if(['cdn.discordapp.com','media.discordapp.net'].includes(u.hostname)&&u.pathname.startsWith('/attachments/')){u.search='';u.hash='';return u.href}if(u.origin===c.origin())return u.href;return null}catch{return null}};
const attached=(data,name)=>{const id=data.options?.find(o=>o.name===name)?.value;if(!id)return null;const a=data.resolved?.attachments?.[id];if(!a||!/^image\/(png|jpeg|webp|gif)$/.test(a.content_type||'')||a.size>8*1024*1024)return null;return imageUrl(a.url)};
async function raw(req){let chunks=[],n=0;for await(const chunk of req){const b=Buffer.from(chunk);n+=b.length;if(n>256*1024)throw Error('Request too large');chunks.push(b)}return Buffer.concat(chunks)}
async function handler(req,res){
 res.setHeader('Cache-Control','no-store');if(req.method!=='POST')return res.status(405).end();
 const key=c.E.DISCORD_PUBLIC_KEY,sig=req.headers['x-signature-ed25519'],stamp=req.headers['x-signature-timestamp'];
 if(!/^[a-f0-9]{64}$/i.test(key||'')||typeof sig!=='string'||!/^[a-f0-9]{128}$/i.test(sig)||typeof stamp!=='string'||!/^\d{10}$/.test(stamp)||Math.abs(Date.now()/1000-Number(stamp))>300)return res.status(401).end();
 let body;
 try{const bytes=await raw(req),publicKey=crypto.createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(key,'hex')]),format:'der',type:'spki'});if(!crypto.verify(null,Buffer.concat([Buffer.from(stamp),bytes]),publicKey,Buffer.from(sig,'hex')))return res.status(401).end();body=JSON.parse(bytes.toString('utf8'))}catch{return res.status(401).end()}
 if(body.type===1)return res.json({type:1});
 if(body.type!==2||body.data?.name!=='format')return res.json(privateReply('This endpoint currently supports /format only.'));
 if(body.application_id!==c.E.DISCORD_CLIENT_ID||body.guild_id!==c.E.DISCORD_GUILD_ID||!(hasPerm(body.member?.permissions,8)||hasPerm(body.member?.permissions,32)))return res.json(privateReply('Only authorized Nexora server managers can use this command.'));
 try{const d=body.data,option=name=>d.options?.find(o=>o.name===name)?.value,template=option('template'),publish=option('publish')===true;if(!formats[template])return res.json(privateReply('Unknown format.'));const banner=attached(d,'banner')||imageUrl(c.E.FORMAT_BANNER_URL),divider=attached(d,'divider')||imageUrl(c.E.FORMAT_DIVIDER_URL);if(!banner||!divider)return res.json(privateReply('Attach the approved Get Started banner and blue divider, or configure the permanent asset URLs.'));if(publish&&!(hasPerm(body.app_permissions,2048)&&hasPerm(body.app_permissions,16384)||hasPerm(body.app_permissions,8)))return res.json(privateReply('The bot needs Send Messages and Embed Links in this channel.'));const components=build(template,{banner,divider,origin:c.origin()});return res.json({type:4,data:{flags:32768|(publish?0:64),components,allowed_mentions:{parse:[]}}})}catch{return res.json(privateReply('Unable to render format. Check the selected images and setup.'))}
}
module.exports=handler;module.exports.config={api:{bodyParser:false}};
