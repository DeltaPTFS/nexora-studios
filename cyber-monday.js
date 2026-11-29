(()=>{'use strict';
const start=Date.parse('2026-11-28T00:00:00-05:00'),end=Date.parse('2026-12-01T00:00:00-05:00');const active=()=>Date.now()>=start&&Date.now()<end;const key='nx_cyber_monday_2026';let redeemed=false;
try{if(active()&&new URLSearchParams(location.search).get('offer')==='cyber-monday-2026')sessionStorage.setItem(key,'1');redeemed=sessionStorage.getItem(key)==='1';}catch{redeemed=new URLSearchParams(location.search).get('offer')==='cyber-monday-2026'}
const banner=document.getElementById('cyber-banner'),bonus=document.getElementById('cyber-bonus');let shown=false,hideTimer=null;
function close(){if(!banner||banner.hidden)return;clearTimeout(hideTimer);if(banner.contains(document.activeElement))document.querySelector('header .brand')?.focus({preventScroll:true});banner.classList.remove('cyber-visible');banner.classList.add('cyber-leaving');banner.inert=true;setTimeout(()=>{banner.hidden=true;},350);}
function render(){if(bonus)bonus.hidden=!(active()&&redeemed);if(!banner)return;if(!active()){close();return;}if(shown)return;shown=true;banner.hidden=false;banner.inert=false;requestAnimationFrame(()=>requestAnimationFrame(()=>{banner.classList.add('cyber-visible');hideTimer=setTimeout(close,5000);}));}
render();window.addEventListener('pageshow',render);window.addEventListener('pagehide',()=>{if(shown)close()});if(bonus)setInterval(render,60000);
})();