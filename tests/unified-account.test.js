const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module');
const load=Module._load,queries=[];let linked=true;
const g='google_testAccount',d='123456789012345678',email='client@example.com';
const sql={query:async(q,args)=>{queries.push({q,args});if(q.includes('FROM nx_discord_links'))return linked?[{google_id:g,discord_id:d}]:[];if(q.includes('FROM nx_billing_contacts'))return [{email,customer_name:'Client'}];return []}};
Module._load=function(n,...a){if(n==='./discord-links')return {enabled:()=>true};if(n==='./staff')return {db:()=>sql};return load.call(this,n,...a)};
const account=require('../lib/unified-account');Module._load=load;
test('both verified sign-ins resolve the same customer identity, keep staff auth native',async()=>{
 let discord={id:d,name:'GRAH',issuedAt:100},google={id:g,provider:'google',name:'Client',email,issuedAt:101};
 const a=await account.resolve(discord),b=await account.resolve(google);
 assert.deepEqual(a.ids,b.ids);assert.equal(a.customer.id,g);assert.equal(a.customer.email,email);assert.equal(b.customer.id,g);assert.equal(discord.id,d);assert.equal(discord.provider,undefined);
 assert.equal(account.sameSession(discord,account.binding(discord)),true);assert.equal(account.sameSession({...discord,issuedAt:102},account.binding(discord)),false);assert.equal(account.sameSession(google,account.binding(discord)),false);assert.equal(account.sameSession({id:d},{id:d}),false);
 await account.remember(google);assert.deepEqual(queries.at(-1).args,[g,email,'Client']);const n=queries.length;await account.remember(discord);assert.equal(queries.length,n);
 linked=false;const standalone=await account.resolve(discord);assert.deepEqual(standalone.ids,[d]);assert.equal(standalone.customer.id,d);
});
test('Resend errors are explanatory and never expose raw private provider message',async()=>{
 const explain=require('../lib/resend-error').explain;const r=await explain({status:403,json:async()=>({message:'You can only send testing emails to your own email address private@example.com'})});assert.match(r,/verify your own sending domain/i);assert.doesNotMatch(r,/private@example/);assert.match(await explain({status:404,json:async()=>({})}),/404/);
});
