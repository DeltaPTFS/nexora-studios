const $=s=>document.querySelector(s);
let cart=[];try{cart=JSON.parse(localStorage.getItem('nx_cart')||'[]');if(!Array.isArray(cart))cart=[]}catch{}
const save=()=>{localStorage.setItem('nx_cart',JSON.stringify(cart));if($('#count'))$('#count').textContent=cart.length?'('+cart.length+')':''};save();
const call=async(action,body)=>{const r=await fetch('/api/shop?action='+action,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});const d=await r.json();if(!r.ok)throw Error(d.error||'Request failed');return d};
const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
function msg(s){if($('#message'))$('#message').textContent=s}
function node(tag,text){const el=document.createElement(tag);el.textContent=text;return el}
let items=[];
function cartError(ids){const a=ids.map(id=>items.find(i=>i.id===id));if(a.some(i=>!i||!i.available))return 'Remove unavailable services from your cart.';for(const k of ['development','hosting','maintenance'])if(a.filter(i=>i.kind===k).length>1)return 'Choose one '+k+' option per checkout.';const d=a.find(i=>i.kind==='development'),h=a.find(i=>i.kind==='hosting');if(d&&h&&d.hosting!==h.id)return 'Choose hosting that matches your project.';if(d?.id==='design'&&a.length>1)return 'Design is a standalone service.';return ''}
function draw(){
 const root=$('#products')||$('#cart');if(!root)return;
 root.replaceChildren();
 if($('#products'))for(const [kind,title] of [['development','Development · one-time'],['hosting','Hosting · monthly'],['maintenance','Maintenance · optional monthly']]){
 const filter=$('#category')?.value||'all',query=($('#search-products')?.value||'').trim().toLowerCase();const matches=items.filter(x=>x.kind===kind&&(filter==='all'||filter===kind)&&(!query||(x.name+' '+x.description).toLowerCase().includes(query)));if(!matches.length)continue;const section=document.createElement('div');section.className='grid product-group';const heading=node('h3',title);heading.style.gridColumn='1 / -1';section.append(heading);section.style.gridColumn='1 / -1';
 for(const i of matches)section.append(card(i,true));root.append(section)
 }else for(const id of cart){const i=items.find(x=>x.id===id)||{id,name:'Unavailable service',description:'Remove this item to continue.'};root.append(card(i,false))}
 if($('#products')&&!root.children.length)root.append(node('p','No services match your search.'));const chosen=items.filter(i=>cart.includes(i.id)&&i.available),once=chosen.filter(i=>!i.monthly).reduce((a,i)=>a+i.amount,0),monthly=chosen.filter(i=>i.monthly).reduce((a,i)=>a+i.amount,0);
 if($('#store-lines')){const r=$('#store-lines');r.replaceChildren();if(!chosen.length)r.append(node('p','Your cart is empty.'));for(const i of chosen){const p=node('p',i.name+' — '+money(i.amount)+(i.monthly?'/mo':'')),b=node('button','Remove');b.className='remove-line';b.onclick=()=>{cart=cart.filter(id=>id!==i.id);save();draw()};p.append(b);r.append(p)}}
 if($('#total'))$('#total').textContent=money(once+monthly);
 if($('#once'))$('#once').textContent=money(once);
 if($('#monthly'))$('#monthly').textContent=money(monthly)+'/month';
 if($('#checkout')){$('#checkout').disabled=!cart.length||!!cartError(cart);msg(cart.length?cartError(cart):'Your cart is empty.')}
}
function card(i,store){const a=document.createElement('article'),b=node('button',store?(cart.includes(i.id)?'Added to cart':'Add to cart'):'Remove');b.className='button';b.disabled=store&&(!i.available||cart.includes(i.id));a.className='product-card';const price=node('p',i.available?money(i.amount)+(i.monthly?' / month':' one-time'):'Unavailable');price.className='product-price';a.append(node('h3',i.name),node('p',i.description),price,b);
 b.onclick=()=>{if(store){let next=[...cart,i.id];const err=cartError(next);if(err){msg(err);return}cart=next;msg(i.name+' added.')}else cart=cart.filter(x=>x!==i.id);save();draw()};return a}
async function render(){try{
 if($('#products')||$('#cart')){items=await call('catalog');draw()}
 if($('#account')){
 const u=await call('account');if($('#staff-link'))$('#staff-link').hidden=!u.cashier;$('#account').textContent='Welcome, '+u.name;msg(u.provider==='google'?'Signed in with Google · Discord role not linked':u.verified===null?'Client role status unavailable':u.verified?'Verified Client':'Community Member · no verified client role');
 const root=$('#billing');if(root){root.replaceChildren();if(!u.billingAvailable)root.append(node('p','Billing information temporarily unavailable.'));if(!u.billing.length&&u.billingAvailable)root.append(node('p','No billing account found. Start a project in the store.'));
 for(const billing of u.billing){const a=document.createElement('article');for(const s of billing.subscriptions){a.append(node('h3',s.status.replaceAll('_',' ')+(s.cancelAtPeriodEnd?' · cancels at period end':'')));for(const i of s.items)a.append(node('p',i.name+' · '+money(i.amount)+'/month'));if(['past_due','unpaid','incomplete'].includes(s.status))a.append(node('p','Payment needs attention. Update your card in the billing portal.'))}
 const b=node('button','Manage billing / subscriptions');b.className='button';b.onclick=async()=>{b.disabled=true;try{const r=await call('portal',{customer:billing.customer});location.assign(r.url)}catch(e){msg(e.message);b.disabled=false}};a.append(b);root.append(a)}
 }}
 if($('#confirmation')){const id=new URLSearchParams(location.search).get('session_id');if(!id){msg('No payment session supplied.');return}const s=await call('confirm',{id});if(!s.paid){msg('Payment not confirmed.');return}$('#confirmation').classList.add('confirmed');$('#confirmation').textContent='✓';$('#headline').textContent=s.test?'Test payment confirmed':'Payment confirmed';msg((s.test?'Test mode — no Discord role granted.':s.provider==='google'?'Payment confirmed. Your billing is available in your Google account.':s.verified?'Your Verified Client role is active.':'Payment confirmed. Role assignment pending; contact support or reload.')+(s.subscription?' Monthly billing is managed in your dashboard.':''));cart=[];save()}
 }catch(e){msg(e.message)}}
if(document.querySelector('.login-options')){const next=new URLSearchParams(location.search).get('next');if(next&&(/^\/quote\?token=[A-Za-z0-9_.-]+$/.test(next)||['/cart','/cashier'].includes(next)))for(const link of document.querySelectorAll('.login-options a')){const url=new URL(link.href);url.searchParams.set('next',next);link.href=url.toString()}}
if($('#category')){const initial=new URLSearchParams(location.search).get('category');if(['development','hosting','maintenance'].includes(initial))$('#category').value=initial;$('#category').onchange=draw;$('#search-products').oninput=draw}if($('#checkout'))$('#checkout').onclick=async()=>{const b=$('#checkout');b.disabled=true;try{const s=await call('checkout',{items:cart});location.assign(s.url)}catch(e){msg(e.message);b.disabled=false}};render();
