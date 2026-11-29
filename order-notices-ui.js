(()=>{'use strict';
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
window.NexoraOrderNotice=function(row,send){
 const n=row.notice;if(!n)return document.createDocumentFragment();
 const panel=el('div');panel.className='order-notice-panel';
 panel.style.cssText='display:grid;gap:12px;padding:16px;margin:16px 0 0;border:1px solid #33465b;border-radius:10px;background:#101923';
 const heading=el('h3','Customer notifications');heading.style.margin='0';panel.append(heading);
 const note=el('p',n.test?'Sandbox: delivery is restricted to configured test recipients.':'Send to the verified recipient recorded for this order.');note.style.margin='0';panel.append(note);
 const label=el('label','Notification type'),select=el('select');select.setAttribute('aria-label','Notification type');
 const placeholder=el('option','Choose a notification…');placeholder.value='';select.append(placeholder);
 for(const choice of n.choices||[]){const opt=el('option',choice.label);opt.value=choice.value;select.append(opt)}label.append(select);panel.append(label);
 const messageLabel=el('label','Message to customer'),message=el('textarea'),hint=el('small','');message.rows=5;message.maxLength=1000;message.placeholder='Explain the update and any next steps for the customer…';message.style.cssText='display:block;width:100%;box-sizing:border-box;resize:vertical';hint.style.cssText='display:block;color:#a8b6c8;margin-top:6px';messageLabel.append(message,hint);panel.append(messageLabel);
 const formatLabel=el('label','Email format'),format=el('select');for(const [value,caption] of [['full','Full order details (recommended)'],['brief','Brief update']]){const option=el('option',caption);option.value=value;format.append(option)}formatLabel.append(format);panel.append(formatLabel);
 const methods=el('div');methods.style.cssText='display:flex;flex-wrap:wrap;gap:14px';
 const inputs={};for(const [key,caption] of [['email','Email'],['discord','Discord DM']]){const lab=el('label');lab.style.cssText='display:flex;gap:8px;align-items:center;font-weight:500';const cb=el('input');cb.type='checkbox';cb.disabled=!n[key];cb.checked=key==='email'&&n[key];inputs[key]=cb;lab.append(cb,document.createTextNode(caption));methods.append(lab)}panel.append(methods);
 if(!n.discord){const p=el('p',!n.discordLinked?'Discord DM unavailable: customer must link Discord from their Google account.':!n.discordEnabled?'Discord account verified. Founder can enable notifications for this existing order.':'Discord DM unavailable: sandbox recipient not configured.');p.style.cssText='font-size:13px;margin:0;color:#a8b6c8';panel.append(p)}
 const button=el('button','Send notification');button.type='button';button.className='button small';const status=el('p','');status.setAttribute('role','status');status.style.cssText='margin:0;font-size:13px';
 const channels=()=>Object.keys(inputs).filter(k=>inputs[k].checked&&!inputs[k].disabled);
 const requires=()=>!!(n.choices||[]).find(x=>x.value===select.value)?.requiresMessage;let busy=false;
 const refresh=()=>{message.required=requires();hint.textContent=(requires()?'Required: explain this notification. ':'Optional: add details. ')+message.value.length+'/1000 characters. Included in the email or DM.';button.disabled=busy||!select.value||!channels().length||(requires()&&!message.value.trim())};select.onchange=refresh;message.oninput=refresh;Object.values(inputs).forEach(x=>x.onchange=refresh);refresh();
 button.onclick=async()=>{const event=select.value,delivery=channels();if(!event||!delivery.length||(requires()&&!message.value.trim())||!confirm('Send '+select.selectedOptions[0].textContent+' via '+delivery.map(x=>x==='email'?'email':'Discord DM').join(' and ')+'?'))return;busy=true;refresh();status.textContent='Sending…';try{const result=await send(event,delivery,message.value.trim(),format.value);status.textContent=result?.warning||'Notification request processed.'}catch(e){status.textContent=e.message||'Unable to send notification.'}finally{busy=false;refresh()}};
 panel.append(button,status);
 const history=el('details');history.append(el('summary','Recent notification history'));if(!(n.history||[]).length)history.append(el('p','No manual notifications yet.'));
 for(const h of n.history||[]){const p=el('p',(n.choices||[]).find(x=>x.value===h.event)?.label||h.event.replaceAll('_',' '));p.style.margin='10px 0 0';p.append(el('br'),document.createTextNode((h.channel==='email'?'Email':'Discord DM')+' · '+h.status+' · '+new Date(h.created_at).toLocaleString()),el('br'),document.createTextNode(h.detail||''));history.append(p)}panel.append(history);return panel;
};
})();