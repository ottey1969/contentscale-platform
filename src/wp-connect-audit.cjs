'use strict';
const {fetchGrowthWordPressJson} = require('./growth-wordpress-https.cjs');
const socialFields = [
 'facebook_title', 'facebook_description', 'facebook_image', 'twitter_title',
 'twitter_description', 'twitter_image', 'twitter_use_facebook'
];
// Accept credentials only from an already-authorized, canonical WordPress connection.
// This module is not an HTTP route and must not receive arbitrary client origins.
function createWordPressSeoAuditReader({siteUrl,username,applicationPassword,fetchImpl=fetchGrowthWordPressJson}={}){
 const base=new URL(siteUrl);
 if(base.protocol!=='https:'||base.username||base.password||base.port||base.pathname!=='/'||base.search||base.hash||
 typeof username!=='string'||!username.trim()||username.includes(':')||typeof applicationPassword!=='string'||!applicationPassword.trim()||
 typeof fetchImpl!=='function')throw Error('WP_CONNECT_CONFIGURATION_REQUIRED');
 const fields=['title','description','focus_keyword'];
 return async function read({postId,url}={}){
  if(!Number.isSafeInteger(postId)||postId<=0||typeof url!=='string')throw Error('WP_CONNECT_IDENTITY_REQUIRED');
  const target=new URL(url);
  if(target.origin!==base.origin||target.username||target.password||target.hash)throw Error('WP_CONNECT_IDENTITY_REQUIRED');
  const response=await fetchImpl(base.origin+'/wp-json/contentscale-connect/v1/audit/'+postId,{
   method:'GET',redirect:'error',signal:AbortSignal.timeout(12000),
   headers:{Authorization:'Basic '+Buffer.from(username+':'+applicationPassword).toString('base64'),Accept:'application/json'}
  });
  if(!response.ok)throw Error('WP_CONNECT_READ_FAILED');
  const result=await response.json();
  if(result?.id!==postId||result.url!==url||!['publish','draft','pending','private','future'].includes(result.status)||
   !fields.every(key=>typeof result.rank_math?.[key]==='string'))throw Error('WP_CONNECT_RESPONSE_INVALID');
  const rank_math=Object.fromEntries(fields.map(key=>[key,result.rank_math[key]]));
  const audit = {id:postId,url,status:result.status,rank_math,missing:fields.filter(key=>!rank_math[key].trim())};
  if (result.rank_math_storage !== undefined) {
   if (!fields.every(key => ['absent','present','unsupported'].includes(result.rank_math_storage?.[key]) &&
    (result.rank_math_storage[key] !== 'absent' || rank_math[key] === ''))) throw Error('WP_CONNECT_RESPONSE_INVALID');
   audit.rank_math_storage = Object.fromEntries(fields.map(key => [key,result.rank_math_storage[key]]));
  }
  if (result.canonical !== undefined) {
   if (typeof result.canonical !== 'string') throw Error('WP_CONNECT_RESPONSE_INVALID');
   audit.canonical = result.canonical;
  }
  if (result.social !== undefined) {
   if (!socialFields.every(key => typeof result.social?.[key] === 'string')) throw Error('WP_CONNECT_RESPONSE_INVALID');
   audit.social = Object.fromEntries(socialFields.map(key => [key,result.social[key]]));
  }
  return audit;
 };
}
module.exports={createWordPressSeoAuditReader};
