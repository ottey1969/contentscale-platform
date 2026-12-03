'use strict';
// Owner 2026-12-03: "ja" to links on Elementor pages. The link goes into `_elementor_data` as an exact text operation on
// the stored JSON; the Node dispatcher is tested against the real plugin route (PHP) with stand-ins for WordPress.
const test=require('node:test'),assert=require('node:assert/strict');
const {execFileSync,spawnSync}=require('node:child_process');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {phpJsonEscape,prepareElementorLink}=require('../src/growth-wordpress-elementor.cjs');
const {fingerprintWordPressRevision}=require('../src/growth-wordpress-revision.cjs');
const links=require('../src/growth-wordpress-links.cjs');

const php=spawnSync('php',['-v']).status===0;
const ORIGIN='https://roof.example';
const SOURCE=ORIGIN+'/services/',TARGET=ORIGIN+'/roof-inspection/';
const PARAGRAPH='Book a roof inspection before the winter storms – it’s free.';
const sha=v=>createHash('sha256').update(v).digest('hex');

// Real Elementor-shaped data, encoded by PHP json_encode exactly as Elementor stores it (wp_json_encode, no flags).
function elementorData(extra=[]){
 const tree=[{id:'a1b2c3d',elType:'section',settings:{},elements:[{id:'e4f5a6b',elType:'column',settings:{_column_size:100},elements:[
  {id:'h1h1h1h',elType:'widget',widgetType:'heading',settings:{title:'Roof inspection in Lodi, NJ'},elements:[]},
  {id:'t7e8x9t',elType:'widget',widgetType:'text-editor',settings:{editor:'<p>We repair roofs across Bergen County.</p>\n<p>'+PARAGRAPH.replace('it’s','it’s')+'</p>'},elements:[]},
  ...extra]}]}];
 if(!php)return JSON.stringify(tree).replaceAll('/','\\/');
 return execFileSync('php',['-r','echo json_encode(json_decode(stream_get_contents(STDIN), true));'],{input:JSON.stringify(tree),encoding:'utf8'});
}
const post=data=>({id:41,link:SOURCE,type:'page',status:'publish',modified_gmt:'2026-12-01T09:00:00',elementor_data:data});
const proposal={source:SOURCE,target:TARGET,anchor:'roof inspection',heading:'',paragraph:PARAGRAPH};
const prepare=data=>prepareElementorLink(post(data),proposal,ORIGIN,{fingerprint:fingerprintWordPressRevision});

test('the JSON escaping matches PHP json_encode exactly',{skip:!php&&'php not installed'},()=>{
 const samples=['plain','say "hi" \\ back / slash','é ñ ü – — ’ “ ”','emoji 🚀 here','line\nbreak\ttab\r','<a href="https://x.example/?a=1&amp;b=2">x</a>','  ','del\x7f','\x01\x1f'];
 const fromPhp=JSON.parse(execFileSync('php',['-r','$a=json_decode(stream_get_contents(STDIN),true);echo json_encode(array_map(function($s){return substr(json_encode($s),1,-1);},$a));'],
  {input:JSON.stringify(samples),encoding:'utf8'}));
 assert.deepEqual(samples.map(phpJsonEscape),fromPhp);
});

test('the link is placed in the one Text Editor widget that holds the paragraph; nothing else changes',()=>{
 const data=elementorData();
 const plan=prepare(data);
 assert.equal(plan.backup.builder,'elementor');assert.equal(plan.backup.widget_id,'t7e8x9t');
 assert.equal(plan.backup.raw,data);
 const before=JSON.parse(data),after=JSON.parse(plan.updated_raw);
 const editor=t=>t[0].elements[0].elements[1].settings.editor;
 assert.equal(editor(after),editor(before).replace('roof inspection','<a href="'+TARGET+'">roof inspection</a>'));
 after[0].elements[0].elements[1].settings.editor=editor(before);
 assert.deepEqual(after,before,'the rest of the page is identical');
 assert.equal(plan.updated_sha256,sha(plan.updated_raw));
 assert.equal(Buffer.from(data).subarray(plan.offset,plan.offset+Buffer.byteLength(phpJsonEscape('roof inspection'))).toString(),'roof inspection');
});

test('refused: paragraph in two widgets, paragraph inside a link, already linked, missing paragraph',()=>{
 const copy={id:'c0p1e2d',elType:'widget',widgetType:'text-editor',settings:{editor:'<p>'+PARAGRAPH+'</p>'},elements:[]};
 assert.throws(()=>prepare(elementorData([copy])),/WORDPRESS_LINK_RAW_PLACEMENT/);
 const inLink={id:'l1n2k3a',elType:'widget',widgetType:'text-editor',settings:{editor:'<p><a href="https://x.example/">Call us for a roof inspection today.</a></p>'},elements:[]};
 assert.throws(()=>prepareElementorLink(post(elementorData([inLink])),{...proposal,paragraph:'Call us for a roof inspection today.'},ORIGIN,{fingerprint:fingerprintWordPressRevision}),/WORDPRESS_LINK_RAW_PLACEMENT/);
 const linked={id:'l4n5k6b',elType:'widget',widgetType:'text-editor',settings:{editor:'<p>See <a href="'+TARGET+'">inspections</a>.</p>'},elements:[]};
 assert.throws(()=>prepare(elementorData([linked])),/WORDPRESS_LINK_ALREADY_LINKED/);
 assert.throws(()=>prepareElementorLink(post(elementorData()),{...proposal,paragraph:'Not on the page roof inspection.'},ORIGIN,{fingerprint:fingerprintWordPressRevision}),/WORDPRESS_LINK_RAW_PLACEMENT/);
 assert.throws(()=>prepareElementorLink(post(elementorData()),{...proposal,target:'https://other.example/x/'},ORIGIN,{fingerprint:fingerprintWordPressRevision}),/WORDPRESS_LINK_SCOPE/);
});

const SECRET='a'.repeat(64);
function elementorSite(state,{secretOnSite=SECRET,host='roof.example',appPassword='uuid-1'}={}){
 return async(url,{method,body,headers})=>{
  assert.equal(method,'POST');
  const m=/^https:\/\/roof\.example\/wp-json\/contentscale-connect\/v1\/(link-elementor-(?:apply|rollback))\/41$/.exec(url);
  assert.ok(m,'Elementor route: '+url);
  assert.ok(headers['X-ContentScale-Signature']);
  const input={mode:'write',post:{ID:41,post_type:'page',post_status:'publish',link:SOURCE,post_modified_gmt:state.modified.replace('T',' ')},
   meta:{_elementor_data:state.data,_elementor_edit_mode:'builder',_elementor_element_cache:'cached'},options:state.options||{},
   route:'/contentscale-connect/v1/'+m[1]+'/41',body,secret:secretOnSite,signed_secret:SECRET,paired_user:3,current_user:3,
   app_password_uuid:appPassword,host};
  const out=JSON.parse(execFileSync('php',[path.join(__dirname,'php','elementor-harness.php'),JSON.stringify(input)],{encoding:'utf8'}));
  const first=out.results[0];
  if(first.error)return {ok:false,status:first.status};
  assert.equal(out.results[1].status,409,'the same signed request cannot be replayed');
  assert.ok(out.cleared.includes('_elementor_element_cache')&&out.cleared.includes('litespeed_purge_post'),'Elementor and page caches cleared');
  state.data=out.meta._elementor_data;state.options=out.options;state.modified=out.modified.replace(' ','T');
  return {ok:true,status:first.status,json:async()=>first.data};
 };
}

test('Node dispatcher and the plugin Elementor route: apply, restore, wrong secret, other host, other password refused',{skip:!php&&'php not installed'},async()=>{
 const data=elementorData();
 const plan=prepare(data);
 const proof={proposal,review_sha256:'c'.repeat(64),backup:plan.backup,updated_sha256:plan.updated_sha256};
 const state={data,modified:'2026-12-01T09:00:00'};
 const connection={siteUrl:ORIGIN+'/',username:'editor',applicationPassword:'app pass',fetchImpl:elementorSite(state)};
 const applied=await links.dispatchSiteWordPressLink({origin:ORIGIN,secret:SECRET,connection,proof,operation:'apply',modifiedGmt:'2026-12-01T09:00:00'});
 assert.equal(applied.status,'APPLIED');assert.equal(state.data,plan.updated_raw);
 assert.match(JSON.parse(state.data)[0].elements[0].elements[1].settings.editor,/<a href="https:\/\/roof\.example\/roof-inspection\/">roof inspection<\/a>/);
 const restored=await links.dispatchSiteWordPressLink({origin:ORIGIN,secret:SECRET,connection,proof,operation:'rollback',modifiedGmt:applied.modified_gmt});
 assert.equal(restored.status,'ROLLED_BACK');assert.equal(state.data,data,'exactly the backed-up JSON again');
 for(const opts of [{secretOnSite:'d'.repeat(64)},{host:'another.example'},{appPassword:'other-uuid'}]){
  const other={data,modified:'2026-12-01T09:00:00'};
  await assert.rejects(links.dispatchSiteWordPressLink({origin:ORIGIN,secret:SECRET,proof,operation:'apply',modifiedGmt:'2026-12-01T09:00:00',
   connection:{...connection,fetchImpl:elementorSite(other,opts)}}),/WORDPRESS_LINK_WRITE_UNVERIFIED/,JSON.stringify(opts));
  assert.equal(other.data,data);
 }
 // A page changed in Elementor after the backup: nothing is written.
 const changed={data:data.replace('Bergen County','Passaic County'),modified:'2026-12-01T09:00:00'};
 await assert.rejects(links.dispatchSiteWordPressLink({origin:ORIGIN,secret:SECRET,proof,operation:'apply',modifiedGmt:'2026-12-01T09:00:00',
  connection:{...connection,fetchImpl:elementorSite(changed)}}),/WORDPRESS_LINK_REVISION_CONFLICT/);
 assert.match(changed.data,/Passaic County/);assert.doesNotMatch(changed.data,/roof-inspection/);
});

test('the plugin tells the builder and hands the exact stored JSON only to the paired user',{skip:!php&&'php not installed'},()=>{
 const data=elementorData();
 const run=extra=>JSON.parse(execFileSync('php',[path.join(__dirname,'php','elementor-harness.php'),JSON.stringify({mode:'source',
  post:{ID:41,post_type:'page',post_status:'publish',link:SOURCE,post_modified_gmt:'2026-12-01 09:00:00'},
  meta:{_elementor_data:data,_elementor_edit_mode:'builder'},secret:SECRET,paired_user:3,current_user:3,app_password_uuid:'uuid-1',host:'roof.example',...extra})],{encoding:'utf8'})).results[0];
 const ok=run({});
 assert.deepEqual([ok.status,ok.data.builder,ok.data.elementor_data===data,ok.data.data_sha256,ok.data.modified_gmt],[200,'elementor',true,sha(data),'2026-12-01T09:00:00']);
 assert.equal(run({current_user:4}).status,403);
 assert.equal(run({app_password_uuid:'other'}).status,403);
 assert.equal(run({meta:{_elementor_data:'',_elementor_edit_mode:''}}).data.builder,'classic');
});
