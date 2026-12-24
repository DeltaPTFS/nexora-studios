// Only fixed diagnostic messages are returned, never provider payloads or addresses.
async function explain(response){
 let body={};try{body=await response.json()}catch{}
 const code=String(body?.name||body?.code||'').toLowerCase(),msg=String(body?.message||'').toLowerCase();
 if(response.status===403){
  if(/only send testing emails|own email address|resend\.dev/.test(msg))return 'Resend 403: test sender can only email the Resend account owner. Verify your own sending domain, then update NEXORA_EMAIL_FROM.';
  if(/domain.*(not verified|not found|verify)|verify.*domain/.test(msg))return 'Resend 403: sending domain is not verified. Verify it in Resend and use an address on that domain.';
  if(/restricted|api key|permission/.test(msg)||code==='restricted_api_key')return 'Resend 403: API key does not have sending permission for this domain. Check the sending key and sender.';
  return 'Resend 403: sender or recipient not authorized. Check the verified sending domain and key in Resend Logs.';
 }
 if(response.status===404)return 'Resend 404: provider resource not found. Verify the sender domain and API key in the same Resend workspace.';
 if(response.status===401)return 'Resend 401: API key rejected.';
 if(response.status===429)return 'Resend 429: rate limited. Try again later.';
 return 'Resend rejected request (HTTP '+response.status+').';
}
module.exports={explain};
