'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createWordPressSeoAuditReader} = require('../src/wp-connect-audit.cjs');
const siteUrl = 'https://contentscale.site/';
const url = siteUrl + 'content-scaling/';
const config = {siteUrl, username:'editor', applicationPassword:'test-only'};
const data = {id:12,url,status:'publish',rank_math:{title:'Example',description:'',focus_keyword:'example'}};
test('reads only the expected origin and returns missing SEO fields', async()=>{
 const read=createWordPressSeoAuditReader({...config,fetchImpl:async(endpoint,options)=>{
  assert.equal(endpoint,siteUrl+'wp-json/contentscale-connect/v1/audit/12');
  assert.equal(options.method,'GET');assert.equal(options.redirect,'error');
  return {ok:true,json:async()=>data};
 }});
 assert.deepEqual(await read({postId:12,url}),{...data,missing:['description']});
});
test('rejects foreign origin and invalid IDs without sending credentials',async()=>{
 const read=createWordPressSeoAuditReader({...config,fetchImpl:async()=>{assert.fail('unexpected fetch');}});
 await assert.rejects(read({postId:12,url:'https://example.org/'}));
 await assert.rejects(read({postId:0,url}));
});
test('rejects wrong identity or malformed response',async()=>{
 for(const result of [{...data,id:13},{...data,url:siteUrl+'other/'},{...data,rank_math:{}}]){
  const read=createWordPressSeoAuditReader({...config,fetchImpl:async()=>({ok:true,json:async()=>result})});
  await assert.rejects(read({postId:12,url}));
 }
});
test('does not expose unknown response fields',async()=>{
 const read=createWordPressSeoAuditReader({...config,fetchImpl:async()=>({ok:true,json:async()=>({...data,secret:'never',rank_math:{...data.rank_math,secret:'never'}})})});
 assert.deepEqual(await read({postId:12,url}),{...data,missing:['description']});
});
