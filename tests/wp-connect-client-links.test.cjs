'use strict';
// Owner 2026-12-03: "doen, werk ze allemaal af" — 1. links placed on every connected client site (pairing code, no
// passwords shared), 2. proposals for outgoing links from a page. The NL route stays exactly as it was.
// Here the Node dispatcher talks to the real plugin write core (PHP), with stand-ins for the WordPress functions.
const test=require('node:test'),assert=require('node:assert/strict');
const {execFileSync,spawnSync}=require('node:child_process');
const path=require('node:path');
const {createHash}=require('node:crypto');
const links=require('../src/growth-wordpress-links.cjs');

const ORIGIN='https://client.example';
const SOURCE=ORIGIN+'/services/';
const TARGET=ORIGIN+'/internal-linking-audit/';
const SECRET='a'.repeat(64);
const PARAGRAPH='Our internal linking audit shows which pages need links.';
const RAW='<!-- wp:paragraph -->\n<p>'+PARAGRAPH+'</p>\n<!-- /wp:paragraph -->';
const php=spawnSync('php',['-v']).status===0;
const post=()=>({id:41,link:SOURCE,type:'page',status:'publish',modified_gmt:'2026-12-01T09:00:00',content:{raw:RAW}});
const proposal={source:SOURCE,target:TARGET,anchor:'internal linking audit',heading:'',paragraph:PARAGRAPH};

test('a client site gets the same backup and placement as the NL site, only on its own origin',()=>{
 const plan=links.prepareWordPressLink(post(),proposal,ORIGIN);
 assert.equal(plan.backup.raw,RAW);
 assert.equal(plan.updated_raw,RAW.replace('internal linking audit','<a href="'+TARGET+'">internal linking audit</a>'));
 assert.throws(()=>links.prepareWordPressLink(post(),{...proposal,target:'https://other.example/x/'},ORIGIN),/WORDPRESS_LINK_SCOPE/);
 assert.throws(()=>links.prepareWordPressLink(post(),proposal,'https://nl.contentscale.site'),/WORDPRESS_LINK_SCOPE/);
 assert.throws(()=>links.prepareNlWordPressLink(post(),proposal),/WORDPRESS_LINK_SCOPE/);
});

test('English and Spanish client pages get suggestions; outgoing proposals point to other pages of the site',()=>{
 const sources=[{url:SOURCE,rendered:'<h2>Services</h2><p>'+PARAGRAPH+'</p><p>We also offer a content audit for the whole website.</p>'}];
 const incoming=links.automaticSuggestions(sources,TARGET,'',3,{client:true});
 assert.deepEqual(incoming.map(p=>p.anchor),['internal linking audit']);
 const es=links.automaticSuggestions([{url:ORIGIN+'/es/servicios/',rendered:'<p>Hacemos una auditoría de enlaces internos para tu web.</p>'}],
  ORIGIN+'/es/auditoria-de-enlaces-internos/','',3,{client:true});
 assert.deepEqual(es.map(p=>p.anchor),['auditoría de enlaces internos']);
 const out=links.outgoingSuggestions(sources[0],[{url:TARGET},{url:ORIGIN+'/content-audit/'},{url:SOURCE}],5,{client:true});
 assert.deepEqual(out.map(p=>[p.target,p.anchor]),[[TARGET,'internal linking audit'],[ORIGIN+'/content-audit/','content audit']]);
 // A destination the page already links to is not proposed again.
 const linked={url:SOURCE,rendered:'<p>See <a href="'+TARGET+'">this</a>. '+PARAGRAPH+'</p>'};
 assert.deepEqual(links.outgoingSuggestions(linked,[{url:TARGET}],5,{client:true}),[]);
});

function pluginSite(state,{secretOnSite=SECRET,host='client.example'}={}){
 return async(url,{method,body,headers})=>{
  assert.equal(method,'POST');
  const m=/^https:\/\/client\.example\/wp-json\/contentscale-connect\/v1\/(link-(?:apply|rollback))\/(\d+)$/.exec(url);
  assert.ok(m,'generic link route on the site itself: '+url);
  assert.ok(!url.includes('app-pass'),'no credential in the address');
  assert.match(headers.Authorization,/^Basic /);
  const input={post:{ID:41,post_type:'page',post_status:'publish',post_name:'services',post_parent:0,link:SOURCE,
   post_content:state.content,post_modified_gmt:state.modified.replace('T',' ')},host,label:'cs-link',secret:secretOnSite,
   signed_secret:SECRET,options:state.options||{},route:'/contentscale-connect/v1/'+m[1]+'/'+m[2],rollback_route:'/link-rollback/',body,user_can:true};
  // The harness signs with the secret the dispatcher used and checks it with the site's own secret.
  const signature=headers['X-ContentScale-Signature'];
  input.signed_secret=signature&&secretOnSite===SECRET?SECRET:'b'.repeat(64);
  const out=JSON.parse(execFileSync('php',[path.join(__dirname,'php','link-write-harness.php'),JSON.stringify(input)],{encoding:'utf8'}));
  const first=out.results[0];
  if(first.error)return {ok:false,status:first.status};
  // The same signed request cannot be replayed.
  assert.equal(out.results[1].status,409);
  state.content=out.content;state.options=out.options;state.modified='2026-12-03T10:00:00';
  return {ok:true,status:first.status,json:async()=>first.data};
 };
}

test('Node dispatcher and the plugin write core: apply, replay refused, restore, wrong secret and other hosts refused',{skip:!php&&'php not installed'},async()=>{
 const plan=links.prepareWordPressLink(post(),proposal,ORIGIN);
 const proof={proposal,review_sha256:'c'.repeat(64),backup:plan.backup,updated_sha256:createHash('sha256').update(plan.updated_raw).digest('hex')};
 const state={content:RAW,modified:'2026-12-01T09:00:00'};
 const connection={siteUrl:ORIGIN+'/',username:'editor',applicationPassword:'app-pass word',fetchImpl:pluginSite(state)};
 const applied=await links.dispatchSiteWordPressLink({origin:ORIGIN,secret:SECRET,connection,proof,operation:'apply',modifiedGmt:'2026-12-01T09:00:00'});
 assert.equal(applied.status,'APPLIED');
 assert.equal(state.content,plan.updated_raw);
 const restored=await links.dispatchSiteWordPressLink({origin:ORIGIN,secret:SECRET,connection,proof,operation:'rollback',modifiedGmt:applied.modified_gmt});
 assert.equal(restored.status,'ROLLED_BACK');
 assert.equal(state.content,RAW);
 // A request signed with another secret is refused and changes nothing.
 const other={content:RAW,modified:'2026-12-01T09:00:00'};
 await assert.rejects(links.dispatchSiteWordPressLink({origin:ORIGIN,secret:SECRET,proof,operation:'apply',modifiedGmt:'2026-12-01T09:00:00',
  connection:{...connection,fetchImpl:pluginSite(other,{secretOnSite:'d'.repeat(64)})}}),/WORDPRESS_LINK_WRITE_UNVERIFIED/);
 assert.equal(other.content,RAW);
 // The plugin only accepts link targets on its own host.
 await assert.rejects(links.dispatchSiteWordPressLink({origin:ORIGIN,secret:SECRET,proof,operation:'apply',modifiedGmt:'2026-12-01T09:00:00',
  connection:{...connection,fetchImpl:pluginSite(other,{host:'another.example'})}}),/WORDPRESS_LINK_WRITE_UNVERIFIED/);
 assert.equal(other.content,RAW);
 // The dispatcher refuses without a proper per-site secret.
 await assert.rejects(links.dispatchSiteWordPressLink({origin:ORIGIN,secret:'short',connection,proof,operation:'apply',modifiedGmt:'x'}),/WORDPRESS_LINK_WRITE_DISABLED/);
});

test('the plugin files are valid PHP and the NL route still uses its own secret, host and claim keys',{skip:!php&&'php not installed'},()=>{
 const dir=path.join(__dirname,'..','wordpress','contentscale-connect');
 for(const f of ['contentscale-connect.php','link-write-core.php','nl-link-write.php','site-pairing.php'])
  assert.equal(spawnSync('php',['-l',path.join(dir,f)]).status,0,f);
 const fs=require('node:fs');
 const nl=fs.readFileSync(path.join(dir,'nl-link-write.php'),'utf8');
 assert.match(nl,/contentscale_link_write_core\(\$request, is_string\(\$secret\) \? \$secret : '', 'nl\.contentscale\.site',\s*'nl-link', '\/nl-link-rollback\/', 'contentscale_nl_link'\)/);
 const pairing=fs.readFileSync(path.join(dir,'site-pairing.php'),'utf8');
 // The password travels in the request body to ContentScale, never in an address.
 assert.match(pairing,/'application_password' => \$password/);
 assert.doesNotMatch(pairing,/add_query_arg\([^)]*password/);
 assert.match(pairing,/rest_get_authenticated_app_password\(\) !== \(string\) \(\$pairing\['uuid'\]/);
});
