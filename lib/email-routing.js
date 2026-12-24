// Email belongs to the verified Google order owner, not to the current staff actor.
// Payment mode affects labeling and payment processing, never the customer address.
const validEmail=x=>typeof x==='string'&&x.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x);
function recipient(row){
 return /^google_[a-zA-Z0-9_-]{1,100}$/.test(row?.owner_id||'')&&validEmail(row?.email)?row.email:null;
}
module.exports={recipient};
