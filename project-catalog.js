(function(root,factory){const data=factory();if(typeof module==='object'&&module.exports)module.exports=data;else root.NexoraCatalog=data})(typeof globalThis!=='undefined'?globalThis:this,function(){
const categories=[
{id:'bot',department:'bot',name:'Discord Bot Development',base:1499,host:299,required:true,features:[['Moderation system',500],['Ticket system',750],['Verification system',500],['Welcome messages',250],['Custom embed builder',500],['Economy system',1000],['Application system',750],['Website integration',1500],['Web dashboard',2000],['Database integration',1000],['Logging and audit trails',750],['Role menus',500],['Scheduled announcements',500],['Roblox integration',1500],['Giveaways',500]]},
{id:'web',department:'web',name:'Website Development',base:1999,host:299,features:[['Additional page',500],['User login / registration',1500],['Customer dashboard',2000],['Online store',2500],['Payment integration',1500],['Discord integration',1000],['Admin dashboard',2500],['Database integration',1000],['Custom animations',500],['Contact forms',500],['Search and filters',1000],['Accessibility review',1000]]},
{id:'software',department:'app',name:'Custom Software Development',base:5999,host:799,features:[['User authentication',1500],['Database integration',1500],['Admin dashboard',2500],['API integration',1500],['Automated workflows',2000],['Reporting and analytics',1500],['Role-based permissions',1000],['Data import/export',1000],['Notification system',1000]]},
{id:'design',department:'design',name:'Graphic & UI/UX Design',base:1499,host:0,features:[['Logo design',1000],['Discord banner',500],['Social media graphics',750],['Brand guidelines',1500],['Website mockup',2000],['Additional revision',500],['Icon set',750]]},
{id:'commerce',department:'web',name:'E-commerce & Online Store',base:3999,host:499,features:[['Product catalog',1500],['Shopping cart',1500],['Stripe checkout',2000],['Customer accounts',1500],['Order tracking',2000],['Inventory dashboard',2500],['Subscription billing',2000]]},
{id:'portal',department:'web',name:'Customer & Staff Portals',base:3999,host:499,features:[['Role-based access',1500],['Customer dashboard',2000],['Staff dashboard',2500],['Project tracking',2000],['Billing history',1500],['File uploads',1500],['Support ticket system',1500]]},
{id:'automation',department:'app',name:'Automation & API Integration',base:2499,host:499,features:[['Webhook integration',1000],['Scheduled workflow',1000],['Discord notifications',750],['Google Sheets integration',1500],['API connector',1500],['Data sync',2000],['Error monitoring',1000]]},
{id:'roblox',department:'app',name:'Roblox Systems & Scripting',base:2499,host:0,features:[['Roleplay systems',1500],['UI scripting',1500],['DataStore integration',1500],['Group rank integration',1000],['Inventory system',2000],['Discord integration',1500],['Game testing',1000]]},
{id:'community',department:'bot',name:'Discord Server Setup & Systems',base:1499,host:0,features:[['Role hierarchy',500],['Channel structure',500],['Permissions setup',1000],['Onboarding workflow',750],['Rules and information embeds',500],['Ticket configuration',1000]]},
{id:'mobile',department:'app',name:'Mobile App Prototype & PWA',base:7999,host:799,features:[['Responsive mobile screens',2000],['Authentication',1500],['Offline support',2000],['Push notifications',2000],['Backend integration',2500],['App prototype design',2000]]},
{id:'qa',department:'maintenance',name:'Bug Fixes & Quality Assurance',base:1499,host:0,features:[['Website bug review',1000],['Discord bot troubleshooting',1000],['Mobile layout testing',750],['Performance review',1500],['Accessibility checks',1000],['Regression testing',1500]]}
];
function calculate(input){
 if(!input||typeof input!=='object')throw Error('Invalid configuration');
 const c=categories.find(x=>x.id===input.type);
 if(!c||!Array.isArray(input.features)||new Set(input.features).size!==input.features.length||input.features.some(i=>!Number.isInteger(i)||i<0||i>=c.features.length))throw Error('Invalid features');
 const commands=input.commands;if(![0,5,10,15,20,25].includes(commands)||(c.id!=='bot'&&commands!==0))throw Error('Invalid command quantity');
 if(typeof input.hosting!=='boolean'||![0,499,999].includes(input.maintenance)||(!c.host&&input.maintenance!==0))throw Error('Invalid monthly services');
 const selected=input.features.map(i=>c.features[i]),dev=c.base+selected.reduce((n,f)=>n+f[1],0)+commands*150,host=c.host&&(c.required||input.hosting)?c.host:0,maintenance=input.maintenance;
 return {type:c.id,department:c.department,service:c.name,selected,commands,dev,host,maintenance,total:dev+host+maintenance,monthly:host+maintenance};
}
return {categories,calculate};});
