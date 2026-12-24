const test=require('node:test'),assert=require('node:assert/strict');
const {recipient}=require('../lib/email-routing');
test('customer email follows each order owner in both payment modes, not shared test inbox or staff actor',()=>{
 const a={owner_id:'google_accountA',email:'owner-a@example.com'};
 const b={owner_id:'google_accountB',email:'owner-b@example.com'};
 const oldInbox=process.env.NEXORA_TEST_EMAIL,oldOverride=process.env.NEXORA_EMAIL_TEST_OVERRIDE;
 process.env.NEXORA_TEST_EMAIL='wrong@example.com';
 process.env.NEXORA_EMAIL_TEST_OVERRIDE=JSON.stringify({recipient:'wrong@example.com'});
 try{for(const mode of [true,false]){
 assert.equal(recipient({...a,test:mode,actor:'staff'}),a.email);
 assert.equal(recipient({...b,test:mode,actor:'staff'}),b.email);
 }}finally{if(oldInbox===undefined)delete process.env.NEXORA_TEST_EMAIL;else process.env.NEXORA_TEST_EMAIL=oldInbox;if(oldOverride===undefined)delete process.env.NEXORA_EMAIL_TEST_OVERRIDE;else process.env.NEXORA_EMAIL_TEST_OVERRIDE=oldOverride;}
});
test('missing or invalid verified account email has no fallback',()=>{
 for(const row of [null,{}, {owner_id:'123456789012345678',email:'other@example.com'}, {owner_id:'google_accountA'}, {owner_id:'google_accountA',email:'bad'}, {owner_id:'google_accountA',email:'a@example.com\nb@example.com'}])assert.equal(recipient(row),null);
});
test('sandbox mail explicitly identifies simulation in subject, html and plaintext',()=>{
 const old=process.env.SITE_URL;process.env.SITE_URL='https://example.com';
 try{const {build}=require('../lib/mail-template');const sandbox=build({subject:'Order claimed',message:'An order was claimed.',test:true});const live=build({subject:'Order claimed',message:'An order was claimed.',test:false});
 assert.match(sandbox.subject,/^\[TEST\]/);assert.match(sandbox.html,/no real payment was processed or is due/);assert.match(sandbox.text,/no real payment was processed or is due/);assert.doesNotMatch(live.subject,/\[TEST\]/);assert.doesNotMatch(live.text,/no real payment was processed or is due/);
 }finally{if(old===undefined)delete process.env.SITE_URL;else process.env.SITE_URL=old;}
});
