const $=s=>document.querySelector(s);
let cart=[];try{cart=JSON.parse(localStorage.getItem('nx_cart')||'[]');if(!Array.isArray(cart))cart=[]}catch{}
const save=()=>{localStorage.setItem('nx_cart',JSON.stringify(cart));if($('#count'))$('#count').textContent=cart.length?'('+cart.length+')':''};save();
const call=async(action,body)=>{const r=await fetch('/api/shop?action='+action,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});const d=await r.json();if(!r.ok){const e=Error(d.error||'Request failed');e.status=r.status;throw e}return d};
const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
function msg(s){if($('#message'))$('#message').textContent=s}
function node(tag,text){const el=document.createElement(tag);el.textContent=text;return el}
let items=[],catalogReady=false;
const serviceIcons={web:'globe',web_advanced:'globe',bot:'bot',app:'code',design:'palette',web_hosting:'server',advanced_hosting:'server',bot_hosting:'bot',app_hosting:'server',maintenance:'wrench',maintenance_plus:'wrench'};
const kindLabel={development:'One-time development',hosting:'Monthly hosting',maintenance:'Monthly maintenance'};
function link(label,href,cls,icon){const a=node('a',label);a.href=href;a.className=cls;if(icon)a.dataset.serviceIcon=icon;return a}

function cartError(ids){const a=ids.map(id=>items.find(i=>i.id===id));if(a.some(i=>!i||!i.available))return 'Remove unavailable services from your cart.';for(const k of ['development','hosting','maintenance'])if(a.filter(i=>i.kind===k).length>1)return 'Choose one '+k+' option per checkout.';const d=a.find(i=>i.kind==='development'),h=a.find(i=>i.kind==='hosting');if(d&&h&&d.hosting!==h.id)return 'Choose hosting that matches your project.';if(d?.id==='bot'&&h?.id!=='bot_hosting')return 'Discord bot development requires monthly bot hosting.';if(d?.id==='design'&&a.length>1)return 'Design is a standalone service.';return ''}
function draw(){
 const root=$('#products')||$('#cart');if(!root||!catalogReady)return;
 root.replaceChildren();
 if($('#products'))for(const [kind,title] of [['development','Development · one-time'],['hosting','Hosting · monthly'],['maintenance','Maintenance · optional monthly']]){
 const filter=$('#category')?.value||'all',query=($('#search-products')?.value||'').trim().toLowerCase();const matches=items.filter(x=>x.kind===kind&&(filter==='all'||filter===kind)&&(!query||(x.name+' '+x.description).toLowerCase().includes(query)));if(!matches.length)continue;const section=document.createElement('div');section.className='product-group group-'+kind;const heading=node('h3',title);heading.dataset.serviceIcon=({development:'code',hosting:'server',maintenance:'wrench'})[kind];const head=node('div','');head.className='group-heading';head.append(heading,node('p',({development:'Choose one project to get started.',hosting:'Select a compatible plan to keep your project online.',maintenance:'Add optional ongoing care for your project.'})[kind]));section.append(head);
 for(const i of matches)section.append(card(i,true));root.append(section)
  }else{
 const count=$('#cart-item-count');if(count)count.textContent=cart.length+' '+(cart.length===1?'service':'services');
 if(!cart.length){const empty=node('div','');empty.className='cart-empty';const title=node('h3','Your cart is empty');title.dataset.serviceIcon='shopping-cart';empty.append(title,node('p','Find a service in the shop or configure a project of your own.'),link('Browse services','/store','button','shopping-bag'),link('Build a custom project','/builder','outline-action','code'));root.append(empty)}
 else for(const id of cart){const i=items.find(x=>x.id===id)||{id,name:'Unavailable service',description:'Remove this item to continue.'};root.append(card(i,false))}
 }
 if($('#products')&&!root.children.length)root.append(node('p','No services match your search.'));const chosen=items.filter(i=>cart.includes(i.id)&&i.available),once=chosen.filter(i=>!i.monthly).reduce((a,i)=>a+i.amount,0),monthly=chosen.filter(i=>i.monthly).reduce((a,i)=>a+i.amount,0);
 if($('#store-lines')){const r=$('#store-lines');r.replaceChildren();if(!cart.length)r.append(node('p','Your cart is empty.'));if(cart.length!==chosen.length)r.append(node('p','Review unavailable services in your cart.'));for(const i of chosen){const p=node('p',i.name+' — '+money(i.amount)+(i.monthly?'/mo':'')),b=node('button','Remove');b.className='remove-line';b.onclick=()=>{cart=cart.filter(id=>id!==i.id);save();draw()};p.append(b);r.append(p)}}
 if($('#total'))$('#total').textContent=money(once+monthly);
 if($('#once'))$('#once').textContent=money(once);
 if($('#monthly'))$('#monthly').textContent=money(monthly)+'/month';
 if($('#checkout')){$('#checkout').textContent='Continue to order request →';$('#checkout').disabled=!cart.length||!!cartError(cart);msg(cart.length?cartError(cart):'')}
}
function card(i,store){
 const a=document.createElement('article'),b=node('button',store?(cart.includes(i.id)?'Added to cart':'Add to cart'):'Remove');
 b.type='button';b.className=store?'button':'outline-action remove-service';b.disabled=store&&(!i.available||cart.includes(i.id));
 b.dataset.serviceIcon=store?(cart.includes(i.id)?'check':'shopping-cart'):'x';
 if(!store)b.setAttribute('aria-label','Remove '+i.name);
 a.className=store?'product-card':'cart-service';
 const details=node('div','');details.className='service-details';const label=node('span',kindLabel[i.kind]||'Unavailable');label.className='service-kind';
 const title=node('h3',i.name);title.dataset.serviceIcon=serviceIcons[i.id]||'package';
 const price=node('p',i.available?money(i.amount)+(i.monthly?' / month':' one-time'):'Unavailable');price.className='product-price';
 const desc=node('p',i.description);details.append(label,title,desc);
 if(i.id==='bot_hosting'&&cart.includes('bot')&&!store)details.append(node('p','Required for the Discord bot in this cart.'));
 const actions=node('div','');actions.className='service-actions';actions.append(price,b);a.append(details,actions);
 b.onclick=()=>{if(store){let next=[...cart,i.id];if(i.id==='bot'&&!next.includes('bot_hosting'))next.push('bot_hosting');const err=cartError(next);if(err){msg(err);return}cart=next;msg(i.name+' added.')}else cart=cart.filter(x=>x!==i.id);save();draw()};return a
}
async function render(){try{
 if(document.querySelector('.login-options')){try{const state=await call('session');if(state.signedIn){const next=new URLSearchParams(location.search).get('next');const safe=next&&next.length<6500&&(/^\/quote\?token=[A-Za-z0-9_.-]+$/.test(next)||['/cart','/cashier','/staff','/builder','/projects','/owner','/loa'].includes(next));if(safe&&(['/cart','/builder'].includes(next)||next.startsWith('/quote?'))&&!state.emailAvailable)return;if(safe){location.replace(next);return;}}}catch{}}
 if($('#products')||$('#cart')){items=await call('catalog');catalogReady=true;draw();if($('#cart-signin'))try{$('#cart-signin').hidden=(await call('session')).signedIn}catch{$('#cart-signin').hidden=false}}
 if($('#account')){
 let u;try{u=await call('account')}catch(e){if(e.status===401){location.replace('/login');return;}throw e}$('#account').textContent='Welcome, '+u.name;const identity=$('#unified-account');if(identity){identity.hidden=false;identity.replaceChildren(node('h3','Your Nexora account'),node('p',u.linked?'Google and Discord are connected. Your orders and billing are shared.':'Connect your other sign-in method to keep one order history.'));const state=new URLSearchParams(location.search);const result=state.get('link')||state.get('discord');if(result)identity.append(node('p',result==='linked'?'Accounts connected successfully.':result==='conflict'?'That account is already connected to another Nexora account. No changes made.':result==='unverified'?'Reconnect Google using a verified email before linking.':'Connection not completed. Try again.'));const link=(label,href)=>{const a=node('a',label);a.href=href;a.className='button small';identity.append(a)};if(u.linkAvailable&&!u.linked){if(u.provider==='discord')link('Connect Google','/api/google-auth?start=1&switch=1');else link('Connect Discord','/api/auth?action=link');}else if(u.linked){if(!u.emailAvailable)link('Reconnect Google','/api/google-auth?start=1&switch=1');if(u.provider==='google')link('Use Discord for staff access','/api/auth?switch=1');}else identity.append(node('p','Account linking is not available right now.'));}
 const operations=$('#operations-panel'),opsStatus=$('#operations-status');
 const roleMessages={bot_not_configured:'Discord bot token or server ID is not configured.',bot_token_rejected:'Discord rejected the bot token.',bot_access_denied:'Discord denied the bot access to server membership.',member_or_guild_not_found:'Discord could not find your account in the configured server.',lookup_failed:'Discord role verification is temporarily unavailable.'};
 const roleUnknown=u.provider==='discord'&&u.roleStatus!=='verified';
 if(operations){operations.hidden=!(u.staffAccess||u.founder||u.cashier||roleUnknown);
 $('#earnings-link').hidden=!(u.staffAccess||roleUnknown);$('#owner-link').hidden=!(u.founder||roleUnknown);$('#staff-link').hidden=!u.cashier;
 opsStatus.textContent=roleUnknown?(roleMessages[u.roleStatus]||'Unable to verify Discord roles.')+' Panel links can check access again; permissions are still enforced.':u.founder?'Founder access verified.':u.staffAccess?'Staff access verified.':'Cashier access verified.';
 if(u.founder&&!u.ownerEnabled)opsStatus.textContent+=' Owner workspace configuration is pending.';
 if(u.staffAccess&&!u.staffEnabled)opsStatus.textContent+=' Staff workspace configuration is pending.';
 }
 msg(u.provider==='google'?'Signed in with Google':u.verified===true?'Verified Client':u.verified===false?'Signed in with Discord · Community member':'Signed in with Discord · Role verification unavailable');
 const root=$('#billing');if(root){root.replaceChildren();
 if(!u.billingAvailable)root.append(node('p','Billing information temporarily unavailable.'));
 if(!u.billing.length&&u.billingAvailable)root.append(node('p','No billing account found. Your saved subscriptions and payment cards will appear here after checkout.'));
 const brand=v=>({visa:'Visa',mastercard:'Mastercard',amex:'American Express',discover:'Discover',diners:'Diners Club',jcb:'JCB',unionpay:'UnionPay'}[v]||String(v||'Card').replace(/^./,x=>x.toUpperCase()));
 function cardLabel(card){const n=node('span',card?brand(card.brand)+' •••• '+card.last4:'No default card shown');n.className='billing-card-label';return n}
 for(const billing of u.billing){const a=document.createElement('article');a.className='billing-account';
 if(billing.cards?.length){a.append(node('h3','Saved payment methods'));const methods=node('div','');methods.className='billing-methods';for(const card of billing.cards)methods.append(cardLabel(card));a.append(methods)}else a.append(node('p',billing.cardAvailable===false?'Saved card details temporarily unavailable.':'No saved payment card found.'));
 if(!billing.subscriptions.length)a.append(node('p','No subscriptions found.'));
 for(const sub of billing.subscriptions){const panel=node('div','');panel.className='billing-subscription';
 const status=node('p',sub.status.replaceAll('_',' ')+(sub.cancelAtPeriodEnd?' · cancels at period end':''));status.className='billing-status';panel.append(status);
 for(const i of sub.items){const row=node('div','');row.className='billing-service';const description=node('div',''),name=node('b',i.name);name.dataset.serviceIcon=i.icon||'package';description.append(name);
 const interval=i.intervalCount>1?i.intervalCount+' '+i.interval+'s':i.interval||'month';description.append(node('p',i.amount===null?'See Stripe billing':money(i.amount*(i.quantity||1))+' / '+interval));row.append(description,cardLabel(sub.card));panel.append(row)}
 const overdue=(u.renewals||[]).filter(r=>r.subscription_id===sub.id);for(const r of overdue){const warning=node('p',(r.state==='overdue'||Date.now()>=Date.parse(r.deadline)?'Grace period expired — service may be suspended after review.':'Payment unsuccessful — grace period ends '+new Date(r.deadline).toLocaleString())+' Update your card in the billing portal.');warning.className='billing-warning';panel.append(warning)}if(!overdue.length&&['past_due','unpaid','incomplete'].includes(sub.status))panel.append(node('p','Payment needs attention. Update your card in the billing portal.'));a.append(panel)}
 const b=node('button','Manage billing / subscriptions');b.className='button';b.onclick=async()=>{b.disabled=true;try{const r=await call('portal',{customer:billing.customer});location.assign(r.url)}catch(e){msg(e.message);b.disabled=false}};a.append(b);root.append(a)}

 }}
 if($('#confirmation')){const id=new URLSearchParams(location.search).get('session_id');if(!id){msg('No payment session supplied.');return}const s=await call('confirm',{id});if(!s.paid){msg('Payment not confirmed.');return}$('#confirmation').classList.add('confirmed');$('#confirmation').textContent='✓';$('#headline').textContent=s.test?'Test payment confirmed':'Payment confirmed';msg((s.test?'Test mode — no Discord role granted.':s.provider==='google'?(s.verified?'Payment confirmed. Verified Client role active on your registered Discord.':'Payment confirmed. Your billing is available in your Google account.'):s.verified?'Your Verified Client role is active.':'Payment confirmed. Role assignment pending; contact support or reload.')+(s.subscription?' Monthly billing is managed in your dashboard.':''));cart=[];save()}
 }catch(e){msg(e.message);if(!catalogReady){const root=$('#products')||$('#cart');if(root){root.replaceChildren(node('p','Services could not be loaded. Refresh the page to try again.'));}}}}
if(document.querySelector('.login-options')){const next=new URLSearchParams(location.search).get('next');if(next&&(/^\/quote\?token=[A-Za-z0-9_.-]+$/.test(next)||['/cart','/cashier','/staff','/builder','/projects','/owner','/loa'].includes(next)))for(const link of document.querySelectorAll('.login-options a')){const url=new URL(link.href);url.searchParams.set('next',next);link.href=url.toString()}}
if($('#category')){const initial=new URLSearchParams(location.search).get('category');let saved={};try{saved=JSON.parse(sessionStorage.getItem('nx_store_view')||'{}')}catch{}const category=initial||saved.category;if(['all','development','hosting','maintenance'].includes(category))$('#category').value=category;if(typeof saved.query==='string')$('#search-products').value=saved.query;const redraw=()=>{const url=new URL(location.href);url.searchParams.set('category',$('#category').value);history.replaceState(null,'',url);try{sessionStorage.setItem('nx_store_view',JSON.stringify({category:$('#category').value,query:$('#search-products').value}))}catch{}draw()};$('#category').onchange=redraw;$('#search-products').oninput=redraw}if($('#checkout'))$('#checkout').onclick=async()=>{if(cart.length&&!cartError(cart))location.assign('/projects#cart-order')};render();

