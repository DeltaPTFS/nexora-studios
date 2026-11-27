// Add future approved message formats here. A format's sections are reusable.
const formats={
 rules:{
  name:'Rules',
  title:'Rules & Regulations',
  intro:'Welcome to **Nexora Studios**! Our community brings developers, clients and technology enthusiasts together. Please review these guidelines to help us maintain a professional, safe and welcoming environment.',
  sections:[
   {title:'📘 Community Guidelines',body:'**1. Be respectful.** Treat everyone with professionalism and courtesy. Harassment, discrimination, threats and personal attacks are prohibited.\n\n**2. Keep conversations appropriate.** Do not post explicit, disturbing or otherwise inappropriate content.\n\n**3. Use channels appropriately.** Keep conversations relevant and avoid spam, flooding, unnecessary mentions or unsolicited advertisements.\n\n**4. Follow Discord’s rules.** All members must comply with Discord’s Terms of Service and Community Guidelines.'},
   {title:'🛡️ Security & Integrity',body:'**5. Protect privacy.** Never share someone’s personal information, passwords, tokens or confidential project materials without permission.\n\n**6. No scams or impersonation.** Fraud, phishing, malicious links and pretending to represent Nexora or its staff are prohibited.\n\n**7. Respect intellectual property.** Do not steal, leak or redistribute another person’s work without authorization.'},
   {title:'💻 Studio & Client Guidelines',body:'**8. Keep project discussions professional.** Respect agreed project scope, timelines and the development team.\n\n**9. Use official payment channels.** Review the order and its recurring fees before paying through the official Nexora shop or an authorized cashier checkout link. Never send card details in Discord.\n\n**10. Report concerns privately.** Contact our team through our official support methods rather than starting public disputes.'},
   {title:'⚖️ Enforcement & Support',body:'Violations may lead to a warning, timeout, removal or ban depending on severity. Staff may take immediate action to protect the community. Contact the team privately to ask about a moderation decision.\n\nBy participating in our community, you are expected to follow these guidelines. For purchased services, review our website’s Terms of Service and Privacy Policy.'}
  ],
  links:true, banner:true
 }
};
const FORMAT_ROLE_ID='1575709174904389794';
const hasFormatRole=roles=>Array.isArray(roles)?roles.includes(FORMAT_ROLE_ID):Boolean(roles?.cache?.has(FORMAT_ROLE_ID));
const command={name:'format',description:'Preview or publish a Nexora Studios message format',type:1,default_member_permissions:'0',options:[
 {type:3,name:'template',description:'Select a saved message format',required:true,choices:Object.entries(formats).map(([value,f])=>({name:f.name,value}))},
 {type:11,name:'banner',description:'Attach the approved Get Started banner (if not configured)'},
 {type:11,name:'divider',description:'Attach the approved thin blue divider (if not configured)'},
 {type:5,name:'publish',description:'Publish to the current channel (default: private preview)'}
]};
const display=content=>({type:10,content}), line=()=>({type:14,divider:true,spacing:1}),gallery=(url,description)=>({type:12,items:[{media:{url},description}]}), container=components=>({type:17,accent_color:0x009DFF,components});
function build(key,{banner,divider,origin}){
 const f=formats[key];if(!f)throw Error('Unknown format');
 const first=[];if(f.banner){if(!banner||!divider)throw Error('Attach both the approved banner and blue divider.');first.push(gallery(banner,'Nexora Get Started'),line())}
 first.push(display('# '+f.title+'\n'+f.intro));const components=[container(first)];
 for(const s of f.sections){if(divider)components.push(gallery(divider,'Blue divider'));components.push(container([display('## '+s.title+'\n'+s.body)]))}
 if(f.links)components[components.length-1].components.push(line(),{type:1,components:[{type:2,style:5,label:'Official website',url:origin},{type:2,style:5,label:'Terms of Service',url:origin+'/terms'},{type:2,style:5,label:'Privacy Policy',url:origin+'/privacy'}]});
 return components;
}
module.exports={formats,command,build,hasFormatRole,FORMAT_ROLE_ID};
