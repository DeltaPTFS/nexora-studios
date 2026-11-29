const items=[
{id:'web',name:'Basic Website',description:'Responsive starter website. Scope agreed before work begins.',price:1999,kind:'development',hosting:'web_hosting'},
{id:'web_advanced',name:'Advanced Website',description:'Advanced website or dashboard. Scope agreed before work begins.',price:3999,kind:'development',hosting:'advanced_hosting'},
{id:'bot',name:'Discord Bot',description:'Custom commands and community automation. Includes required monthly bot hosting, billed separately; scope agreed before work begins.',price:1499,kind:'development',hosting:'bot_hosting'},
{id:'app',name:'Custom Application',description:'Starting price for a scoped software project; larger projects require a quote.',price:5999,kind:'development',hosting:'app_hosting'},
{id:'design',name:'UI/UX Design',description:'Interface design and prototyping. Scope agreed before work begins.',price:1499,kind:'development'},
{id:'web_hosting',name:'Basic Website Hosting',description:'Monthly hosting for an eligible basic website.',price:299,kind:'hosting'},
{id:'advanced_hosting',name:'Advanced Website Hosting',description:'Monthly hosting for an eligible advanced website.',price:499,kind:'hosting'},
{id:'bot_hosting',name:'Discord Bot Hosting',description:'Required monthly managed hosting for new Discord bots. Starter resource limits apply.',price:299,kind:'hosting'},
{id:'app_hosting',name:'Application Hosting',description:'Monthly hosting for an eligible application.',price:799,kind:'hosting'},
{id:'maintenance',name:'Essential Maintenance',description:'Optional minor bug fixes and security updates within agreed scope.',price:499,kind:'maintenance'},
{id:'maintenance_plus',name:'Plus Maintenance',description:'Optional essential maintenance, priority support and minor changes within agreed scope.',price:999,kind:'maintenance'}
].map(i=>({...i,env:'PRICE_'+i.id.toUpperCase(),monthly:i.kind!=='development'}));
function validate(ids){
 if(!Array.isArray(ids)||!ids.length||ids.length>3||new Set(ids).size!==ids.length)return 'Select one project and its optional monthly services.';
 const selected=ids.map(id=>items.find(i=>i.id===id));
 if(selected.some(i=>!i))return 'Unknown product.';
 for(const kind of ['development','hosting','maintenance'])if(selected.filter(i=>i.kind===kind).length>1)return 'Choose only one '+kind+' option per checkout.';
 const dev=selected.find(i=>i.kind==='development'),host=selected.find(i=>i.kind==='hosting');
 if(dev&&host&&dev.hosting!==host.id)return 'Choose hosting that matches your development service.';
 if(dev?.id==='bot'&&host?.id!=='bot_hosting')return 'Discord bot development requires monthly bot hosting.';
 if(dev?.id==='design'&&selected.length>1)return 'Design is a standalone one-time service.';
 return null;
}
module.exports=items;module.exports.validate=validate;
