const test=require('node:test'),assert=require('node:assert/strict');
const {classify,delaySeconds,expired}=require('../lib/email-queue');
test('Resend refusals pending, ambiguous outage retries, bad data fails',()=>{for(const code of [401,403,404,429])assert.equal(classify(code),'pending');for(const code of [408,409,425,500,502,503,504])assert.equal(classify(code),'ambiguous');assert.equal(classify(422),'failed');});
test('retry backoff is bounded and ambiguity expires before provider key retention',()=>{assert.equal(delaySeconds(1),60);assert.equal(delaySeconds(2),120);assert.equal(delaySeconds(100),3600);const now=Date.now();assert.equal(expired(null,now),false);assert.equal(expired(new Date(now-22*3600000),now),false);assert.equal(expired(new Date(now-23*3600000),now),true);});
