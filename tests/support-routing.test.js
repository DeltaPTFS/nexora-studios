'use strict';
const assert=require('node:assert/strict'),crypto=require('node:crypto'),Module=require('node:module'),old=Module._load;
const secret='local-test-only-12345678901234567890',actor='123456789012345678',id='12345678-1234-1234-1234-123456789abc';
let roles=[],queries=[];
const q={query:async(sql,args)=>{queries.push({sql,args});return []}};
const c={E:{NEXORA_BOT_BRIDGE_SECRET:secret,NEXORA_STAFF_DATABASE_URL:'test'},member:async()=>({user:{id:actor},roles}),fail:(res,status,message)=>res.status(status).json({error:message})};
Module._load=function(n,...args){if(n==='../lib/common')return c;if(n==='../lib/staff')return {enabled:()=>true,db:()=>q};if(n==='../lib/owner')return {FOUNDER_ROLE:'1575708568110501958',enabled:()=>true,check:async()=>true};return old.call(this,n,...args)};
const api=require('../api/support');
async function invoke(action,extra={}){
 queries=[];const b={actor,messageId:'123456789012345679',action,...extra},stamp=String(Date.now()),sig=crypto.createHmac('sha256',secret).update('POST\n/support\n'+stamp+'\n'+JSON.stringify(b)).digest('hex');
 const res={code:200,data:null,setHeader(){},status(n){this.code=n;return this},json(v){this.data=v;return this}};
 await api({method:'POST',query:{bridge:'ticket'},headers:{'x-nexora-time':stamp,'x-nexora-signature':sig},body:b},res);return res;
}
(async()=>{
 roles=['1575712283819245618'];assert.equal((await invoke('queue')).code,200);assert.deepEqual(queries[0].args[2],['general','careers']);assert.match(queries[0].sql,/category=ANY/);
 roles=['1575710149950177341'];await invoke('claim',{id});assert.deepEqual(queries[0].args[2],['billing','orders','partnerships']);assert.match(queries[0].sql,/category=ANY/);
 roles=['1575711781945475183'];await invoke('read',{id});assert.deepEqual(queries[0].args[2],['technical']);assert.match(queries[0].sql,/category=ANY/);
 roles=['1575712283819245618'];assert.equal((await invoke('claim',{id,category:'billing'})).code,403);assert.equal(queries.length,0);assert.equal((await invoke('claim',{id,category:'careers'})).code,403);assert.match(queries[0].sql,/SELECT category/);
 roles=['1575708568110501958'];await invoke('queue');assert.equal(queries[0].args[2].length,6);
 roles=['unrelated'];assert.equal((await invoke('queue')).code,403);assert.equal(queries.length,0);
 assert.equal((await invoke('open',{category:'orders',body:'Professional description of order'})).code,400);assert.equal(queries.length,0);
 console.log('PASS: department scope checked for queue, claim and read; founder access, unrelated denied, website-only orders');
})().catch(e=>{console.error(e);process.exitCode=1});
