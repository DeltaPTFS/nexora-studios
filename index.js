const {Client,Events,GatewayIntentBits,MessageFlags,PermissionFlagsBits,Routes}=require('discord.js');
const {formats,command,build,hasFormatRole}=require('./lib/formats');
const token=process.env.DISCORD_BOT_TOKEN?.trim(),guild=process.env.DISCORD_GUILD_ID||'1563974834831097906',origin='https://nexorastudios-official.vercel.app';
if(!token||!/^\d{17,22}$/.test(guild)){console.error('Set DISCORD_BOT_TOKEN and DISCORD_GUILD_ID in the hosting environment.');process.exit(1)}
const client=new Client({intents:[GatewayIntentBits.Guilds],allowedMentions:{parse:[],repliedUser:false}});
client.once(Events.ClientReady,async c=>{try{await c.rest.post(Routes.applicationGuildCommands(c.application.id,guild),{body:command});console.log('Nexora Systems online; /format registered for guild '+guild)}catch(e){console.error('Command registration failed:',e.code||e.name)}});
const limit=8*1024*1024;
async function getImage(i,key){
 const a=i.options.getAttachment(key);
 if(!a)throw Error('Attach the approved '+key+' image.');
 const ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'}[a.contentType];
 const u=new URL(a.url);
 if(!ext||a.size>limit||u.protocol!=='https:'||!['cdn.discordapp.com','media.discordapp.net'].includes(u.hostname)||!u.pathname.startsWith('/attachments/'))throw Error('Invalid '+key+' image; use PNG, JPG, WebP or GIF under 8 MB.');
 const r=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!r.ok||!r.body)throw Error('Unable to retrieve '+key+' image.');
 let size=0;const chunks=[];for await(const chunk of r.body){size+=chunk.length;if(size>limit)throw Error('Image exceeds size limit.');chunks.push(Buffer.from(chunk))}
 return {attachment:Buffer.concat(chunks),name:key+'.'+ext};
}
client.on(Events.InteractionCreate,async i=>{
 if(!i.isChatInputCommand()||i.commandName!=='format')return;
 try{
 if(i.guildId!==guild){await i.reply({content:'This command is not configured for this server.',flags:MessageFlags.Ephemeral});return}
 await i.deferReply({flags:MessageFlags.Ephemeral});
 let member;try{member=await client.rest.get(Routes.guildMember(i.guildId,i.user.id))}catch(e){console.error('Format role lookup failed:',e.code||e.name);await i.editReply({content:'Unable to verify your Discord roles. Please retry.'});return}
 if(!hasFormatRole(member.roles)){await i.editReply({content:'Discord did not return the required role (1575709174904389794) on your account.'});return}
 const key=i.options.getString('template',true),publish=i.options.getBoolean('publish')===true;
 if(!formats[key]){await i.editReply({content:'Unknown format.'});return}
 if(publish&&(!i.appPermissions?.has(PermissionFlagsBits.SendMessages)||!i.appPermissions?.has(PermissionFlagsBits.AttachFiles)||!i.appPermissions?.has(PermissionFlagsBits.EmbedLinks))){await i.editReply({content:'The bot needs Send Messages, Attach Files and Embed Links in this channel.'});return}
 const files=await Promise.all([getImage(i,'banner'),getImage(i,'divider')]);
 const components=build(key,{banner:'attachment://'+files[0].name,divider:'attachment://'+files[1].name,origin});
 const payload={components,files,flags:MessageFlags.IsComponentsV2,allowedMentions:{parse:[]}};
 if(publish){if(!i.channel?.isSendable())throw Error('Cannot publish in this channel.');await i.channel.send(payload);await i.editReply({content:'Format published in this channel.'})}else await i.editReply(payload);
 }catch(e){console.error('Format error:',e.code||e.name);const msg='Unable to render format. Check both images and channel permissions.';try{if(i.deferred||i.replied)await i.editReply({content:msg});else await i.reply({content:msg,flags:MessageFlags.Ephemeral})}catch{}}
});
client.on(Events.Error,e=>console.error('Discord client error:',e.code||e.name));
client.login(token).catch(e=>{console.error('Bot login failed:',e.code||e.name);process.exit(1)});
