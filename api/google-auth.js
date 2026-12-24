const crypto=require('node:crypto'),c=require('../lib/common');
const token=()=>crypto.randomBytes(32).toString('base64url');
async function verify(jwt,nonce){
 const parts=String(jwt||'').split('.');if(parts.length!==3)throw Error('Invalid ID token');
 const header=JSON.parse(Buffer.from(parts[0],'base64url')),p=JSON.parse(Buffer.from(parts[1],'base64url'));
 if(header.alg!=='RS256'||typeof header.kid!=='string')throw Error('Invalid signing algorithm');
 const r=await fetch('https://www.googleapis.com/oauth2/v3/certs');if(!r.ok)throw Error('Google keys unavailable');
 const jwk=(await r.json()).keys.find(k=>k.kid===header.kid&&k.kty==='RSA');
 if(!jwk||!crypto.verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),crypto.createPublicKey({key:jwk,format:'jwk'}),Buffer.from(parts[2],'base64url')))throw Error('Invalid signature');
 if(!['https://accounts.google.com','accounts.google.com'].includes(p.iss)||p.aud!==c.E.GOOGLE_CLIENT_ID||(p.azp&&p.azp!==c.E.GOOGLE_CLIENT_ID)||!Number.isFinite(p.exp)||p.exp<=Date.now()/1000||p.nonce!==nonce||typeof p.sub!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(p.sub))throw Error('Invalid identity');
 return p;
}
const nextPath=v=>typeof v==='string'&&v.length<6500&&(/^\/quote\?token=[A-Za-z0-9_.-]+$/.test(v)||['/cart','/cashier','/staff','/builder','/projects','/owner','/loa'].includes(v))?v:'/account';
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
 try{
 if(req.method!=='GET')return c.fail(res,405,'Method not allowed');
 if(!c.E.GOOGLE_CLIENT_ID||!c.E.GOOGLE_CLIENT_SECRET||!c.E.SITE_URL||!(c.E.SESSION_SECRET?.length>=32))return c.fail(res,503,'Google sign-in is not configured yet.');
 const redirect=c.origin()+'/api/google-auth';
 if(req.query.start==='1'){
 const current=await c.authorizedSession(req),unified=require('../lib/unified-account');if(req.query.switch!=='1'&&current?.provider==='google'&&current.email)return res.redirect(303,nextPath(req.query.next));const pair=current&&!current.provider&&require('../lib/discord-links').enabled()?unified.binding(current):null;
 const state=token(),nonce=token(),verifier=token();
 res.setHeader('Set-Cookie',c.set('nx_google_state',c.seal({state,nonce,verifier,next:nextPath(req.query.next),pair,exp:Date.now()+600000}),600));
 const q=new URLSearchParams({client_id:c.E.GOOGLE_CLIENT_ID,redirect_uri:redirect,response_type:'code',scope:'openid email profile',state,nonce,code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',prompt:'select_account'});
 return res.redirect(302,'https://accounts.google.com/o/oauth2/v2/auth?'+q);
 }
 const s=c.unseal(c.cookie(req,'nx_google_state'));res.setHeader('Set-Cookie',c.set('nx_google_state','',0));
 if(req.query.error)return res.redirect(303,'/login?google=cancelled');
 if(!s||s.state!==req.query.state||typeof req.query.code!=='string')return c.fail(res,400,'Invalid sign-in state');
 const body=new URLSearchParams({client_id:c.E.GOOGLE_CLIENT_ID,client_secret:c.E.GOOGLE_CLIENT_SECRET,code:req.query.code,code_verifier:s.verifier,redirect_uri:redirect,grant_type:'authorization_code'});
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});if(!r.ok)throw Error('Google token request failed');
 const p=await verify((await r.json()).id_token,s.nonce);
 const name=typeof p.name==='string'?p.name.slice(0,100):'Google customer';
 const identity={id:'google_'+p.sub,provider:'google',name,...(p.email_verified===true&&typeof p.email==='string'&&p.email.length<=254?{email:p.email}:{}),issuedAt:Date.now(),exp:Date.now()+2592000000};if(String(c.E.NEXORA_OWNER_ENABLED||'').trim().toLowerCase()==='true'&&!await require('../lib/owner').check(identity)){res.setHeader('Set-Cookie',[c.set('nx_google_state','',0),c.set('nx_session','',0)]);return c.fail(res,403,'This website account is banned. Contact support.')}const unified=require('../lib/unified-account');if(s.pair){const current=await c.authorizedSession(req);if(!unified.sameSession(current,s.pair))return res.redirect(303,'/account?link=expired');if(!unified.verified(identity))return res.redirect(303,'/account?link=unverified');if(!await require('../lib/discord-links').link(identity.id,current.id))return res.redirect(303,'/account?link=conflict');await unified.remember(identity);try{await require('../lib/discord-links').verifyHistory(identity.id)}catch{}return res.redirect(303,'/account?link=linked');}await unified.remember(identity);res.setHeader('Set-Cookie',[c.set('nx_google_state','',0),c.set('nx_session',c.seal(identity),2592000)]);
 return res.redirect(303,nextPath(s.next));
 }catch{return c.fail(res,503,'Google sign-in temporarily unavailable')}
};

