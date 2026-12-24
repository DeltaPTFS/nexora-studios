const test=require('node:test'),assert=require('node:assert/strict');
const {recipient}=require('../lib/email-routing');
const now=Date.parse('2026-12-24T20:00:00Z');
const row={test:true,owner_id:'google_test',email:'customer@example.com',order_number:'NX-'+ 'A'.repeat(32)};
const cfg={order:row.order_number,recipient:row.email,until:'2026-12-25T00:00:00Z'};
const env={NEXORA_TEST_EMAIL:'sandbox@example.com',NEXORA_EMAIL_TEST_OVERRIDE:JSON.stringify(cfg)};
test('exact verified sandbox order uses saved recipient; live routing remains unchanged',()=>{
 assert.equal(recipient(row,env,now),row.email);
 assert.equal(recipient({...row,test:false},env,now),row.email);
});
test('all other orders, identities, emails and invalid or expired overrides retain sandbox recipient',()=>{
 for(const r of [{...row,order_number:'NX-'+'B'.repeat(32)},{...row,owner_id:'123456789012345678'},{...row,email:'other@example.com'},{...row,email:null}])assert.equal(recipient(r,env,now),env.NEXORA_TEST_EMAIL);
 for(const override of [undefined,'bad',JSON.stringify({...cfg,until:'2026-12-24T19:00:00Z'}),JSON.stringify({...cfg,until:'2026-12-27T00:00:00Z'}),JSON.stringify({...cfg,recipient:'other@example.com'})])assert.equal(recipient(row,{...env,NEXORA_EMAIL_TEST_OVERRIDE:override},now),env.NEXORA_TEST_EMAIL);
});
