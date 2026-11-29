'use strict';
// Only these exact custom Nexora server emoji names may decorate audit logs.
const ALLOWED=new Set(['notification','documents','careers','pending','ticket','host','database','leadership','staff','payment','support','legal','store','security','design','bot','developer','checklist','partnership','x_mark','link','code','check']);
const GUILD='1563974834831097906';
let cache=null,pending=null;
const snow=x=>typeof x==='string'&&/^\d{15,22}$/.test(x);
function directory(rows){
 const result=new Map();
 if(!Array.isArray(rows))throw Error('Invalid emoji directory');
 for(const e of rows){
  if(!ALLOWED.has(e?.name)||!snow(e.id)||e.available===false||(Array.isArray(e.roles)&&e.roles.length))continue;
  const previous=result.get(e.name);
  // The server currently has two staff emojis. Prefer the newest available one.
  if(!previous||e.id.length>previous.id.length||(e.id.length===previous.id.length&&e.id>previous.id))result.set(e.name,e);
 }
 return result;
}
async function get(c,guild,headers){
 if(guild!==GUILD)return new Map();
 if(cache&&cache.until>Date.now())return cache.value;
 if(pending)return pending;
 pending=(async()=>{
  try{const rows=await c.discord('/guilds/'+guild+'/emojis',{headers,signal:AbortSignal.timeout(2500)});const value=directory(rows);cache={value,until:Date.now()+60000};return value}
  catch{console.warn('Nexora custom emoji directory unavailable; audit text retained');return cache?.value||new Map()}
  finally{pending=null}
 })();
 return pending;
}
function eventIcon(kind,title,fields={}){
 const t=String(title).toLowerCase();
 if(/connectivity test/.test(t))return 'checklist';
 if(/unbanned|unban/.test(t))return 'check';
 if(/declin|reject|banned|disabled|removed|unclaimed|released|collaborator left/.test(t))return 'x_mark';
 if(/grace period|held|pending|requested$/.test(t)&&! /deposit|loa|project request/.test(t))return 'pending';
 if(/customer notification|notifications enabled/.test(t))return fields.Result&&/fail|error/i.test(String(fields.Result))?'x_mark':'notification';
 if(/account linked/.test(t))return 'link';
 if(/verified client|approved|confirmed order completion|order ready|contribution/.test(t)&&! /deposit|earnings/.test(t))return 'check';
 if(kind==='deposit'||/payment|commission|earnings/.test(t))return 'payment';
 if(/invitation|collaborator|claimed/.test(t))return 'staff';
 if(/loa/.test(t))return 'staff';
 if(/project request|work submitted|work returned/.test(t))return 'checklist';
 if(/in progress/.test(t))return 'developer';
 return ({server:'security',order:'documents',claim:'staff',deposit:'payment'})[kind]||'notification';
}
function fieldIcon(name){
 const n=String(name).toLowerCase();
 if(/founder|reviewed by|confirmed by/.test(n))return 'leadership';
 if(/staff member|assignee|assigned staff|collaborators|invited staff/.test(n))return 'staff';
 if(/payment|amount|estimate|earnings|commission|outstanding|billing/.test(n))return 'payment';
 if(/notification/.test(n))return 'notification';
 if(/order reference|project reference|invoice reference/.test(n))return 'documents';
 if(n==='service'||n==='department')return 'developer';
 return null;
}
function tag(map,name){const e=map.get(name);return e?'<'+(e.animated?'a':'')+':'+e.name+':'+e.id+'>':''}
function label(map,name,value){const emoji=tag(map,name);return emoji?emoji+' '+value:value}
module.exports={get,directory,eventIcon,fieldIcon,label,tag};
