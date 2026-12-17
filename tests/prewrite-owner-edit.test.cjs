'use strict';
const test=require('node:test'),assert=require('node:assert/strict'), express=require('express');
const {registerFreePrewrite}=require('../src/free-prewrite.cjs');
const {sign}=require('../src/owner-session.cjs');
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const make=async t=>{
  const old=process.env.GROWTH_FREE_ADMIN_KEY, secret=randomBytes(24).toString('hex');
  process.env.GROWTH_FREE_ADMIN_KEY=secret;
  const exp=Date.now()+60000,cookie=exp+'.'+sign(secret,exp);
  const row={id:120,status:'failed',language:'en',region:'us',keyword:'Example',public_site:null,created_at:new Date(),
    brief_json:{language:'en',content_decision:{recommended_treatment:'CREATE_NEW_PAGE'},meta_package:{seo_title:'Old title',url_slug:'example'},
    ai_quality_check:{ready_for_generation:false,missing:['evidence_research']},paa_questions:[{q:'Why?',a:'Original'}]}};
  const app=express();app.use(express.json());app.use(express.static(path.join(__dirname,'../public')));
  const generated=[];
  registerFreePrewrite(app,{connect:async()=>({release(){},query:async sql=>({rows:
    sql.includes('AS active')?[{daily:0,active:0}]:sql.includes('INSERT INTO prewrite_briefs')?[{id:121}]:[]})}),
    query:async(sql,args)=>{
    if(sql.includes('SELECT id,created_at'))return {rows:[{...row,...row.brief_json}]};
    if(sql.includes('FROM prewrite_briefs WHERE id=$1')&&Number(args[0])===120)return {rows:[structuredClone(row)]};
    if(sql.includes('UPDATE prewrite_briefs SET brief_json=')){
      assert.match(sql,/client_id IS NULL/);
      assert.match(sql,/public_access_hash IS NOT NULL/);
      assert.match(sql,/brief_json=\$3::jsonb/);
      row.brief_json=JSON.parse(args[1]);return {rowCount:1};
    }
    return {rows:[]};
  }},{generate:async data=>generated.push(data),aiEnv:{}});
  const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  t.after(()=>{server.close();if(old===undefined)delete process.env.GROWTH_FREE_ADMIN_KEY;else process.env.GROWTH_FREE_ADMIN_KEY=old;});
  const base='http://127.0.0.1:'+server.address().port;
  const request=(route,body,auth=true)=>fetch(base+'/api/free-pre-write/'+route,{headers:{...(auth?{cookie:'gf_admin='+cookie}:{}),'Content-Type':'application/json','X-Owner-Edit':'1'},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
  return {row,cookie,base,request,generated};
};
test('owner edits are restricted, conflict-safe and never clear quality failures',async t=>{
  const {row,request}=await make(t);
  const url='owner/briefs/120/edit';
  const r=await (await request('result?owner_id=120')).json();
  assert.ok(r.owner_edit?.version);
  const body={version:r.owner_edit.version,changes:{'meta_package.seo_title':'New title'}};
  assert.equal((await request(url,body,false)).status,404);
  assert.equal((await request(url,{...body,changes:{'ai_quality_check.ready_for_generation':'true'}})).status,400);
  assert.equal((await request(url,body)).status,200);
  assert.equal(row.brief_json.meta_package.seo_title,'New title');
  assert.equal(row.brief_json.ai_quality_check.ready_for_generation,false);
  assert.equal((await request(url,body)).status,409);
  row.status='published';
  assert.equal((await request(url,body)).status,409);
});
let chromium;try{({chromium}=require('playwright'));}catch{}
test('owner list opens editor, saves on the same URL and retains the quality warning',{skip:!chromium,timeout:30000},async t=>{
  const {row,base,cookie}=await make(t);
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const page=await browser.newPage();
  page.setDefaultTimeout(4500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.context().addCookies([{name:'gf_admin',value:cookie,url:base}]);
  await page.goto(base+'/owner/pre-write');
  await page.getByRole('link',{name:'Edit',exact:true}).click();
  const title=page.locator('#owner-edit [name="meta_package.seo_title"]');
  assert.equal(await title.inputValue(),'Old title');
  await title.fill('Updated title');
  await page.locator('#owner-edit button[type=submit]').click();
  await page.getByText('Changes saved.',{exact:true}).waitFor();
  assert.equal(row.brief_json.meta_package.seo_title,'Updated title');
  assert.equal(await title.inputValue(),'Updated title');
  assert.ok(await page.locator('#not-passed').isVisible());
  assert.equal(await page.locator('#approve').isVisible(),false);
  assert.match(page.url(),/owner_id=120$/);
  assert.deepEqual(errors,[]);
});
test('owner correction controls work on a direct report link without a private key',{skip:!chromium,timeout:30000},async t=>{
  const {base,cookie}=await make(t);
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const page=await browser.newPage();
  page.setDefaultTimeout(3500);
  await page.context().addCookies([{name:'gf_admin',value:cookie,url:base}]);
  await page.goto(base+'/free-pre-write/r?lang=en&owner_id=120');
  await page.locator('#owner-edit summary').click();
  assert.ok(await page.locator('#intent-adjust').isVisible());
  assert.equal(await page.locator('#intent-adjust [name=refined-seed]').inputValue(),'Example');
  assert.equal(await page.locator('#publish').isVisible(),false);
});
test('only the signed-in owner can start a correction by id without the original private key',async t=>{
  const {base,cookie,generated}=await make(t);
  const create=(signedIn,ownerRevisionId)=>fetch(base+'/api/free-pre-write',{method:'POST',headers:{
    'Content-Type':'application/json',Authorization:'Bearer '+randomBytes(32).toString('hex'),
    ...(signedIn?{cookie:'gf_admin='+cookie}:{})
  },body:JSON.stringify({ownerRevisionId,keyword:'Example',region:'us',language:'en',intentOverride:'commercial'})});
  assert.equal((await create(false,120)).status,400);
  assert.equal((await create(true,999)).status,400);
  assert.equal((await create(true,120)).status,202);
  assert.equal(generated.length,1);
  assert.equal(generated[0].intentOverride,'commercial');
  assert.equal(generated[0].seedRevision.original_seed,'Example');
});
test('existing research-only brief: optional island question stays visible without rewriting the report',{skip:!chromium,timeout:30000},async t=>{
  const {base,cookie,row,request}=await make(t);
  const q='Which is the nicest Cape Verde island?';
  row.keyword='mindelo cape verde things to do';
  const check=row.brief_json.ai_quality_check;
  Object.assign(check,{missing:['paa_answers'],unanswered_questions:[q],paa_answers:false});
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const page=await browser.newPage();
  page.setDefaultTimeout(3500);
  await page.context().addCookies([{name:'gf_admin',value:cookie,url:base}]);
  await page.goto(base+'/free-pre-write/r?lang=en&owner_id=120');
  await page.locator('#owner-edit').waitFor();
  assert.ok(await page.locator('#not-passed').isHidden());
  assert.match(await page.locator('#brief-readable').innerText(),/Optional.*\n.*nicest Cape Verde island/i);
  assert.equal(row.status,'failed');
  assert.equal(check.ready_for_generation,false);
  check.unanswered_questions.push('How safe is Mindelo?');
  const report=await (await request('result?owner_id=120')).json();
  assert.deepEqual(report.not_passed.missing,['paa_answers']);
  assert.deepEqual(report.brief.ai_quality_check.unanswered_questions,['How safe is Mindelo?']);
});
