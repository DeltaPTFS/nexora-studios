/* Local Lucide-compatible SVG icons. No remote scripts, fonts or network requests. */
(()=>{'use strict';
const paths={
 crown:'<path d="M2 8l5 4 5-8 5 8 5-4-2 12H4L2 8Z"/><path d="M5 20h14"/>',
 users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
 ban:'<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
 'calendar-clock':'<path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7M16 2v4M8 2v4M3 10h18"/><circle cx="18" cy="18" r="4"/><path d="M18 16v2l1 1"/>',
 'calendar-check':'<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18m-13 6 2 2 4-4"/>',
 'calendar-days':'<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/>',
 package:'<path d="m12 3 9 5-9 5-9-5 9-5Zm9 5v8l-9 5-9-5V8m9 5v8M7.5 5.5l9 5"/>',
 'clipboard-list':'<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2m4 7h4m-4 5h4M8 11h.01M8 16h.01"/>',
 wallet:'<path d="M20 8V6a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6m19 6h-4a2 2 0 0 0 0 4h4"/>',
 'shield-check':'<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/>',
 'scroll-text':'<path d="M8 21h12a2 2 0 0 0 2-2v-2h-4V5a3 3 0 0 0-3-3H5a3 3 0 0 0-3 3v2h6m0-2v14a2 2 0 0 0 4 0v-2h6M12 7h2m-2 4h2"/>',
 'user-circle':'<circle cx="12" cy="12" r="10"/><circle cx="12" cy="10" r="3"/><path d="M5.2 19a7 7 0 0 1 13.6 0"/>',
 'layout-dashboard':'<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
 'folder-kanban':'<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8L10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2Zm5-10v6m4-6v3m4-3v5"/>',
 bot:'<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M12 8V4H8M2 12h1m18 0h1M8 13v2m8-2v2"/>',
 globe:'<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><ellipse cx="12" cy="12" rx="4" ry="10"/>',
 code:'<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
 palette:'<path d="M12 3a9 9 0 1 0 0 18h1.5a1.5 1.5 0 0 0 1.5-1.5c0-.4-.2-.8-.4-1.1a1.5 1.5 0 0 1 1.1-2.6H18a3 3 0 0 0 3-3c0-5.4-4-9.8-9-9.8Z"/><circle cx="7.5" cy="11.5" r=".5"/><circle cx="10" cy="7.5" r=".5"/><circle cx="15" cy="7.5" r=".5"/><circle cx="17.5" cy="11.5" r=".5"/>',
 'shopping-cart':'<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2H5l2.66 12.42a2 2 0 0 0 2 1.58h8.72a2 2 0 0 0 1.95-1.57L22 6H6"/>',
 server:'<rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><path d="M6 6h.01M6 18h.01"/>',
 workflow:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><path d="M17.5 14v-3a4 4 0 0 0-4-4H10M6.5 10v3a4 4 0 0 0 4 4H14"/>',
 smartphone:'<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
 'gamepad-2':'<path d="M6 12h4m-2-2v4m7-2h.01M18 10h.01M17.32 5H6.68a4 4 0 0 0-3.98 3.6l-.67 6.75a3 3 0 0 0 5.13 2.4L9 16h6l1.84 1.75a3 3 0 0 0 5.13-2.4l-.67-6.75A4 4 0 0 0 17.32 5Z"/>',
 wrench:'<path d="M14.7 6.3a4 4 0 0 0-5.6 5.6l-6 6a2.1 2.1 0 0 0 3 3l6-6a4 4 0 0 0 5.6-5.6l-2.5 2.5-3-3 2.5-2.5Z"/>',
 search:'<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>',
 check:'<path d="m20 6-11 11-5-5"/>',
 x:'<path d="m18 6-12 12M6 6l12 12"/>',
 'circle-check':'<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
 info:'<circle cx="12" cy="12" r="10"/><path d="M12 16v-4m0-4h.01"/>',
 'clock':'<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
 'refresh-cw':'<path d="M20 7a9 9 0 0 0-15-2L2 8m0-6v6h6m-4 9a9 9 0 0 0 15 2l3-3m0 6v-6h-6"/>',
 'credit-card':'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
 copy:'<rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v1"/>',
 'arrow-right':'<path d="M5 12h14m-7-7 7 7-7 7"/>',
 'log-out':'<path d="M10 17l5-5-5-5m5 5H3m9-8h7a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-7"/>',
 'mail':'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m2 6 10 7 10-7"/>',
 'settings-2':'<path d="M20 7h-9M7 7H4m16 10h-3m-4 0H4"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>',
 'headset':'<path d="M3 14v-3a9 9 0 0 1 18 0v3m-18 0v3a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2Zm18 0v3a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h1a2 2 0 0 1 2 2Zm0 3v2a2 2 0 0 1-2 2h-3"/>',
 plane:'<path d="M17 21v-8l-5-3V4a1 1 0 0 0-2 0v6l-5 3v8l6-3 6 3Z"/>',
 'building-2':'<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18M6 12H4a2 2 0 0 0-2 2v8h20v-8a2 2 0 0 0-2-2h-2M10 6h4m-4 4h4m-4 4h4m-4 8v-4h4v4"/>'
};
const svg=(name,tone='blue')=>{if(!paths[name])return null;const n=document.createElementNS('http://www.w3.org/2000/svg','svg');n.setAttribute('viewBox','0 0 24 24');n.setAttribute('fill','none');n.setAttribute('stroke','currentColor');n.setAttribute('stroke-width','2');n.setAttribute('stroke-linecap','round');n.setAttribute('stroke-linejoin','round');n.setAttribute('aria-hidden','true');n.setAttribute('focusable','false');n.setAttribute('class','nx-icon nx-icon-'+tone);n.innerHTML=paths[name];return n};
const labels={
'Owner control center.':['crown','gold'],'Owner control center':['crown','gold'],'Registered accounts':['users'],'Banned accounts':['ban','red'],'Pending LOAs':['calendar-clock','amber'],'Active LOAs':['calendar-check','green'],'Project requests':['package'],'Open orders':['clipboard-list'],'Deposit requests':['wallet','purple'],'Website accounts':['users'],'Leave of absence (LOA)':['calendar-days'],'Owner audit history':['scroll-text'],'Staff workspace':['layout-dashboard'],'Staff workspace.':['layout-dashboard'],'Staff workspace & earnings':['wallet'],'Cashier':['credit-card'],'My LOA requests':['calendar-days'],'Leave requests':['calendar-days'],'Leave of absence.':['calendar-days'],'Request leave':['calendar-clock'],'My leave requests':['calendar-check'],'Submit LOA request':['calendar-check'],'Search':['search'],'Ban website account':['ban','red'],'Unban website account':['shield-check','green'],'Approve':['check','green'],'Deny':['x','red'],'Cancel':['x'],'ACTIVE':['circle-check','green'],'BANNED':['ban','red'],'PENDING':['clock','amber'],'APPROVED':['circle-check','green'],'DENIED':['x','red'],'CANCELLED':['x','red'],'Available orders':['clipboard-list'],'My orders':['package'],'Deposit history':['wallet'],'Leadership review':['shield-check'],'Pending earnings':['clock','amber'],'Available earnings':['wallet','green'],'Pending deposits':['calendar-clock','amber'],'Recorded deposits':['circle-check','green'],'Request deposit':['wallet'],'Refresh':['refresh-cw'],'Claim order':['clipboard-list'],'Submit completed work':['check','green'],'Release':['refresh-cw'],'Approve earnings':['shield-check','green'],'Hold for review':['clock','amber'],'Approve request':['check','green'],'Reject':['x','red'],'Simulate deposit':['wallet'],'My projects & orders.':['folder-kanban'],'My projects & orders':['folder-kanban'],'Start a project':['code'],'New project':['code'],'Executive Leadership / project requests':['shield-check'],'Approve quote':['check','green'],'Decline':['x','red'],'Retry pending email':['mail'],'Continue to Stripe':['credit-card'],'Awaiting quote review':['clock','amber'],'Quote approved — payment required':['credit-card'],'Request declined':['x','red'],'Awaiting payment':['clock','amber'],'Order placed':['circle-check','green'],'In progress':['settings-2'],'Initial work ready':['circle-check','green'],'Project requirements':['clipboard-list'],'Customize your features':['settings-2'],'Hosting & maintenance':['server'],'Review your project.':['clipboard-list'],'Order summary':['shopping-cart'],'Review project':['clipboard-list'],'Submit order request':['check'],'Submitted ✓':['circle-check','green'],'Edit configuration':['settings-2'],'Copy estimate':['copy'],'View my projects':['folder-kanban'],'Your billing and subscriptions':['credit-card'],'Open cashier mode':['credit-card'],'Explore store':['shopping-cart'],'Shop':['shopping-cart'],'Account':['user-circle'],'Sign out':['log-out'],'Build a custom project':['code'],'Web development':['globe'],'Website development':['globe'],'Custom applications':['code'],'Discord & integrations':['bot'],'UI/UX design':['palette'],'Delta virtual aviation systems':['plane'],'Los Angeles Roleplay':['building-2'],'Roleplay helpdesk systems':['headset'],'Flight crew management':['clipboard-list'],'Discord Bot Development':['bot'],'Website Development':['globe'],'Custom Software Development':['code'],'Graphic & UI/UX Design':['palette'],'E-commerce & Online Store':['shopping-cart'],'Customer & Staff Portals':['layout-dashboard'],'Automation & API Integration':['workflow'],'Roblox Systems & Scripting':['gamepad-2'],'Discord Server Setup & Systems':['server'],'Mobile App Prototype & PWA':['smartphone'],'Bug Fixes & Quality Assurance':['wrench']
};
const normalize=t=>t.trim().replace(/\s*→\s*$/,'');
function decorate(n){if(n.closest('footer')||n.querySelector('svg,img,.nx-icon')||n.dataset.nxIcon==='off')return;const label=normalize(n.textContent);const item=labels[label];if(!item)return;const icon=svg(...item);if(icon)n.prepend(icon)}
function scan(root){if(root.nodeType!==1)return;if(root.matches('h1,h2,h3,b,legend,a,button'))decorate(root);root.querySelectorAll('h1,h2,h3,b,legend,a,button').forEach(decorate)}
function start(){scan(document.body);const observer=new MutationObserver(records=>{for(const r of records){if(r.type==='characterData'){if(r.target.parentElement)decorate(r.target.parentElement);continue}for(const n of r.addedNodes){if(n.nodeType===1)scan(n);else if(n.parentElement)decorate(n.parentElement)}}});observer.observe(document.body,{childList:true,subtree:true,characterData:true});}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();