const test = require('node:test'),
  assert = require('node:assert/strict');
const { audit, register } = require('../src/cro-audit.cjs');
const request = require('supertest'),
  express = require('express');
const read = async (url) => ({
  final_url: url,
  html: url.endsWith('/')
    ? '<h1>Shop</h1><a href="/contact">Contact</a><a href="https://other.example/book">Book</a><script>gtag("config","G-12345678")</script>'
    : '<form><input required><input type=hidden required value=secret></form>',
});
test('follows internal action once, no values or scripts disclosed', async () => {
  const r = await audit('example.org', read);
  assert.equal(r.pages.length, 2);
  assert.deepEqual(r.pages[1].forms, [1]);
  assert.deepEqual(r.pages[0].tags, ['GA4']);
  assert.doesNotMatch(JSON.stringify(r), /secret|12345678/);
});
test('invalid targets never reach transport', async () => {
  for (const url of [
    'javascript:alert(1)',
    'http://localhost',
    'https://127.0.0.1',
    'https://a:b@example.org',
    'https://example.org/?token=x',
  ])
    await assert.rejects(
      audit(url, () => assert.fail()),
      /URL/,
    );
});
test('owner gate and partial coverage', async () => {
  const app = express(),
    key = 'a'.repeat(32),
    exp = String(Date.now() + 60000);
  register(app, key, async (url) => ({
    ...(await read(url)),
    truncated: true,
  }));
  await request(app).get('/owner/cro').expect(404);
  await request(app)
    .post('/api/owner/cro')
    .send({ url: 'example.org' })
    .expect(404);
  const r = await request(app)
    .post('/api/owner/cro')
    .set(
      'Cookie',
      'gf_admin=' +
        exp +
        '.' +
        require('../src/owner-session.cjs').sign(key, exp),
    )
    .send({ url: 'example.org' })
    .expect(200);
  assert.equal(r.body.pages[0].partial, true);
});
test('reports unavailable links separately and caps the sample', async () => {
  const r = await audit('example.org', async (url) => {
    if (url.endsWith('/'))
      return {
        final_url: url,
        html: [1, 2, 3, 4]
          .map((i) => '<a href="/contact/' + i + '">Contact</a>')
          .join(''),
      };
    throw Object.assign(Error(), { code: 'HTTP_404' });
  });
  assert.equal(r.failed.length, 3);
  assert.equal(r.failed[0].status, 'HTTP_404');
});
test('expanded sample follows nested service pages and separates external sign-up', async () => {
  const r = await audit(
    'example.org/en/',
    async (url) => ({
      final_url: url,
      html:
        '<a href="https://facebook.com/example">Facebook</a><a href="https://join.example.org/">Sign up</a><a href="/en/logout">Logout</a>' +
        (url.endsWith('/en/')
          ? '<a href="/en/services">Services</a>'
          : url.endsWith('services')
            ? Array.from(
                { length: 30 },
                (_, i) => '<a href="/en/product/' + i + '">Product</a>',
              ).join('')
            : ''),
    }),
    10,
  );
  assert.equal(r.pages.length, 10);
  assert.equal(r.pages[0].actions.length, 1);
  assert.equal(r.pages[0].actions[0].internal, false);
  assert.ok(
    r.pages.every(
      (p) =>
        p.url.startsWith('https://example.org/en/') &&
        !p.url.includes('logout'),
    ),
  );
  assert.equal(r.remaining, 22);
});

test('report counts unique destinations including one external handoff across languages', async () => {
  const result = await audit(
    'example.org',
    async (url) => ({
      final_url: url,
      html: '<a href="/contact">Contact</a><a href="https://join.example.org/">Sign up</a>',
    }),
    20,
  );
  const html = require('fs').readFileSync(
    require.resolve('../src/cro-audit.html'),
    'utf8',
  );
  const script = html.split('<script>')[1].split('</script>')[0];
  for (const selectedIndex of [0, 1, 2]) {
    const nodes = {};
    const createElement = (tag) => ({
      tag,
      children: [],
      append(el) {
        this.children.push(el);
      },
      replaceChildren() {
        this.children = [];
      },
      classList: { toggle() {} },
    });
    const getElementById = (id) => (nodes[id] ??= createElement());
    nodes.lang = { value: ['NL', 'EN', 'ES'][selectedIndex], selectedIndex };
    const document = {
      createElement,
      getElementById,
      documentElement: {},
      querySelector: getElementById,
    };
    require('vm').runInNewContext(script + ';data=result;render()', {
      document,
      URL,
      result: { ...result, omit: [] },
    });
    assert.deepEqual(
      nodes.summary.children[0].children.map(
        (el) => el.children[0].textContent,
      ),
      [2, 2, 0, 0],
    );
    const flatten = (el) => [el, ...el.children.flatMap(flatten)];
    const all = flatten(nodes.report);
    assert.equal(all.filter((el) => el.tag === 'table').length, 6);
    assert.equal(all.filter((el) => el.tag === 'thead').length, 6);
    const evidence = all.filter((el) =>
      String(el.textContent).includes('join.example.org'),
    );
    assert.equal(evidence.length, 1);
  }
});

test('discovery combines nested maps with internal links and enforces owner selection', async () => {
  const app = express(),
    key = 'c'.repeat(32),
    exp = String(Date.now() + 60000);
  const cookie =
    'gf_admin=' +
    exp +
    '.' +
    require('../src/owner-session.cjs').sign(key, exp);
  const seen = [];
  const read = async (url) => {
    seen.push(url);
    const path = new URL(url).pathname;
    const html =
      {
        '/robots.txt':
          'User-agent: *\nDisallow: /private\nSitemap: https://example.org/index.xml',
        '/index.xml':
          '<sitemapindex><sitemap><loc>https://example.org/sub.xml</loc></sitemap></sitemapindex>',
        '/sub.xml':
          '<urlset>' +
          ['prices', 'prices', 'private', 'blog/news', 'login', 'x?token=a']
            .map((x) => '<url><loc>https://example.org/' + x + '</loc></url>')
            .join('') +
          '<url><loc>https://other.example/sign-up</loc></url></urlset>',
        '/': '<a href="/contact">Contact</a>',
        '/contact': '<a href="/prices"><span>Bekijk prijzen</span></a>',
      }[path] || '<h1>Price</h1>';
    return { final_url: url, html };
  };
  register(app, key, read);
  const path = '/api/owner/cro/jobs';
  const post = (body) =>
    request(app).post(path).set('Cookie', cookie).send(body);
  await request(app).post(path).send({ url: 'example.org' }).expect(404);
  const poll = async (id) => {
    for (let i = 0; i < 30; i++) {
      const { body } = await request(app)
        .get(path + '/' + id)
        .set('Cookie', cookie)
        .expect(200);
      if (body.state !== 'running') return body;
    }
    throw Error('unfinished');
  };
  const {
    body: { id },
  } = await post({ url: 'example.org' }).expect(202);
  await request(app)
    .get(path + '/' + id)
    .expect(404);
  const inventory = await poll(id);
  assert.equal(inventory.items.length, 4);
  const index = inventory.items.findIndex((x) => x.type === 'Prijzen');
  assert.ok(index >= 0);
  const price = inventory.items[index];
  assert.equal(price.mapUrl,'https://example.org/sub.xml');
  assert.equal(price.parent,'https://example.org/contact');
  assert.equal(price.anchor,'Bekijk prijzen');
  assert.equal(price.depth,2);
  assert.equal(inventory.items.find(x=>x.type==='Blog').depth,null);
  assert.equal(inventory.totals.both,1);
  assert.equal(inventory.totals.maps,2);
  assert.equal(inventory.totals.links,2);
  assert.equal(inventory.totals.duplicates,2);
  assert.equal(inventory.totals.excluded,4);
  assert.ok(inventory.checks.some(c=>c.kind==='Sitemap'&&c.added===2));
  assert.doesNotMatch(JSON.stringify(inventory),/token=a/);
  await post({ inventory: id, selection: [9999] }).expect(400);
  const run = await post({ inventory: id, selection: [index] }).expect(202);
  const result = await poll(run.body.id);
  assert.deepEqual(
    result.result.pages.map((p) => p.url),
    ['https://example.org/prices'],
  );
  assert.equal(result.done, 1);
  assert.ok(
    !seen.some((x) => /private|other.example|login|token|blog/.test(x)),
  );
});

test('missing sitemap falls back to internal paths and a refusal stops later batches', async () => {
  const app = express(),
    key = 'e'.repeat(32),
    exp = String(Date.now() + 60000);
  const cookie =
    'gf_admin=' +
    exp +
    '.' +
    require('../src/owner-session.cjs').sign(key, exp);
  const path = '/api/owner/cro/jobs';
  let refuse = false;
  const calls = [];
  register(app, key, async (url) => {
    if (refuse) calls.push(url);
    if (refuse || url.endsWith('.xml') || url.endsWith('.txt'))
      throw Object.assign(Error(), { code: refuse ? 'HTTP_429' : 'HTTP_404' });
    return {
      final_url: url,
      html: url.endsWith('/')
        ? '<a href="/diensten">Services</a>'
        : '<a href="/contact">Contact</a>',
    };
  });
  const run = async (payload) => {
    const {
      body: { id },
    } = await request(app)
      .post(path)
      .set('Cookie', cookie)
      .send(payload)
      .expect(202);
    for (let i = 0; i < 25; i++) {
      const { body } = await request(app)
        .get(path + '/' + id)
        .set('Cookie', cookie)
        .expect(200);
      if (body.state !== 'running') return body;
    }
    throw Error('unfinished');
  };
  const inventory = await run({ url: 'example.org' });
  assert.equal(inventory.validMaps, 0);
  assert.equal(inventory.checks.filter(c=>c.kind==='Sitemap'&&c.status==='HTTP_404').length,3);
  assert.equal(inventory.totals.links,2);
  assert.equal(inventory.totals.maps,0);
  assert.equal(inventory.items.length, 3);
  refuse = true;
  const scan = await run({ inventory: inventory.id, selection: [0, 1, 2] });
  assert.equal(scan.state, 'stopped');
  assert.equal(scan.refused, true);
  assert.equal(calls.length, 2);
});

test('CRO paths use unique internal edges, shortest routes and confirmed failures',async()=>{
 const pages={
  '/':'<a href="/info"><span>Meer informatie</span></a><a href="/info#top">Info</a><a href="/gone">Contact</a><a href="/denied">Help</a>',
  '/info':'<a href="/">Home</a><a href="/request"><img alt="Offerte"></a>',
  '/request':'<form><input required></form>'
 };
 const r=await audit('example.org',async url=>{
   const path=new URL(url).pathname;
   if(!pages[path])throw Object.assign(Error(),{code:path==='/gone'?'HTTP_410':'HTTP_403'});
   return {final_url:url,html:pages[path]};
 },10);
 const [home,info,goal]=r.pages;
 assert.equal(home.network.out,3);
 assert.equal(home.network.broken,1);
 assert.equal(home.network.distance,2);
 assert.equal(home.network.next,1);
 assert.equal(info.network.incoming.length,1);
 assert.equal(info.network.weak,0);
 assert.equal(goal.network.depth,2);
 assert.equal(goal.network.distance,0);
 assert.equal(goal.network.deadEnd,false);
 assert.match(JSON.stringify(home.network),/Meer informatie/);
 assert.match(JSON.stringify(info.network),/Offerte/);
});

test('search forms are not contact goals and an omitted start has no depth', async()=>{
 const r=await audit('example.org',async url=>({final_url:url,html:'<form role="search"><input type="search"></form>'}));
 assert.equal(r.pages[0].network.goal,null);
 const {attachPaths}=require('../src/cro-paths.cjs');
 const pages=['info','contact'].map(path=>({url:'https://example.org/'+path,forms:[],actions:[],linkLabels:new Map()}));
 attachPaths({pages,start:'https://example.org/',failed:[]},[{url:pages[1].url,sources:['Sitemap']}]);
 assert.equal(pages[1].network.noInbound,true);
 assert.equal(pages[0].network.noInbound,false);
 assert.equal(pages[1].network.depth,null);
});

test('CRO report keeps field types and CTA region without form values', async()=>{
 const r=await audit('example.org',async url=>({final_url:url,html:'<main><a href="https://join.example.org/">Sign up</a><form><input required type="email" value="secret"><input required disabled><input required type="hidden"><textarea required></textarea></form></main>'}));
 assert.deepEqual(r.pages[0].requiredTypes,[['email','textarea']]);
 assert.equal(r.pages[0].actions[0].region,'main');
 assert.doesNotMatch(JSON.stringify(r),/secret/);
});
test('inventory language scope limits presets even when search filters change',()=>{
 const html=require('fs').readFileSync(require.resolve('../src/cro-audit.html'),'utf8');
 const script=html.split('<script>')[1].split('</script>')[0];
 const nodes={mode:{value:'quick'},localeScope:{value:'en'}};
 const getElementById=id=>nodes[id]??={replaceChildren(){},append(){}};
 const result=require('vm').runInNewContext(script+`
 choices=()=>{};
 catalog={items:['/ar/','/en-gb/','/en/contact','/pricing'].map(path=>({url:'https://example.org'+path}))};
 preset(); [...chosen].join(',')`,{URL,document:{createElement:()=>({}),getElementById,querySelector:getElementById,documentElement:{}}});
 assert.equal(result,'1,2');
});

test('direct audit locks duplicate submissions and restores controls after failure',async()=>{
 const html=require('fs').readFileSync(require.resolve('../src/cro-audit.html'),'utf8');
 const nodes={};
 const el=()=>({append(){},replaceChildren(){},setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]}});
 const getElementById=id=>nodes[id]??=el();
 let calls=0;
 require('vm').runInNewContext(html.split('<script>')[1].split('</script>')[0],{
  document:{getElementById,querySelector:getElementById,createElement:el},
  fetch:async()=>{calls++;return {ok:false,status:429}},setTimeout(){},clearTimeout(){}
 });
 const submit=()=>nodes.scan.onsubmit({preventDefault(){}});
 const pending=submit();
 submit();
 assert.equal(calls,1);
 assert.equal(nodes.run['aria-busy'],'true');
 await pending;
 assert.equal(nodes.run.disabled,false);
 assert.equal(nodes.run['data-state'],'error');
 assert.notEqual(nodes.run['aria-busy'],'true');
});

test('direct audit respects the chosen language folder and excludes redirected translations',async()=>{
 const seen=[];
 const read=async url=>{
   seen.push(url);
   return {final_url:url.endsWith('redirect')?'https://example.org/ar/':url,
     html:'<a href="/ar/">Arabic</a><a href="/en-gb/contact">Contact</a><a href="/en/redirect">More</a>'};
 };
 const result=await audit('example.org/en/',read,4,'en');
 assert.deepEqual(result.pages.map(p=>p.url),['https://example.org/en/','https://example.org/en-gb/contact']);
 assert.ok(!seen.includes('https://example.org/ar/'));
 assert.equal(result.failed[0].status,'LANGUAGE_SCOPE');
 await assert.rejects(audit('example.org/ar/',read,4,'en'),/LANGUAGE_SCOPE/);
});

test('content route follows a contextual offer to contact even with a phone on the article',async()=>{
 const html={
  '/blog/tips':'<a href="tel:1">Call</a><nav><a href="/diensten">Menu</a></nav><main><a href="/diensten">Bekijk diensten</a></main>',
  '/diensten':'<a href="/blog/tips">Tips</a><a href="/contact">Contact</a>',
  '/contact':'<form><input required></form>',
 };
 const scan=()=>audit('example.org/blog/tips',async url=>({final_url:url,html:html[new URL(url).pathname]}));
 const result=await scan();
 const route=result.pages[0].contentRoute;
 assert.equal(route.label,'Bekijk diensten');
 assert.equal(route.region,'main');
 assert.deepEqual(route.steps.map(i=>new URL(result.pages[i].url).pathname),['/diensten','/contact']);
 assert.equal(route.goal,'form');
 html['/diensten']='<a href="/blog/tips">Tips</a>';
 assert.equal((await scan()).pages[0].contentRoute.goal,null);
 html['/blog/tips']='<a href="/contact">Contact</a>';
 assert.deepEqual((await scan()).pages[0].contentRoute.steps,[]);
});

test('CRO preset samples ten matching articles and preserves commercial pages',()=>{
 const html=require('fs').readFileSync(require.resolve('../src/cro-audit.html'),'utf8');
 const script=html.split('<script>')[1].split('</script>')[0];
 const nodes={mode:{value:'commercial'},localeScope:{value:'en'}};
 const getElementById=id=>nodes[id]??={replaceChildren(){},append(){}};
 const selected=require('vm').runInNewContext(script+`
 choices=()=>{};
 catalog={items:[{url:'https://example.org/ar/blog/',type:'Blog'},
 ...Array.from({length:12},(_,i)=>({url:'https://example.org/en/blog/'+i,type:'Blog'})),
 {url:'https://example.org/en/contact',commercial:true}]};
 preset(); [...chosen].join(',')`,{URL,document:{createElement:()=>({}),getElementById,querySelector:getElementById,documentElement:{}}});
 assert.equal(selected,'1,2,3,4,5,6,7,8,9,10,13');
});

test('CRO workspace and illustrations are private, with seven guided steps plus audit',async()=>{
 const app=express(),key='w'.repeat(32),exp=String(Date.now()+60000);
 register(app,key);
 const cookie='gf_admin='+exp+'.'+require('../src/owner-session.cjs').sign(key,exp);
 for(const path of ['/owner/cro/dashboard','/owner/cro/art.webp','/owner/cro/practice']){
   await request(app).get(path).expect(404);
   const res=await request(app).get(path).set('Cookie',cookie).expect(200);
   assert.match(res.headers['cache-control'],/no-store/);
   if(path.endsWith('dashboard')){
     assert.equal((res.text.match(/class="tile"/g)||[]).length,8);
     assert.match(res.text,/Visitor Behaviour/);
   }
 }
});

test('English workspace terminology is independent of report language',async()=>{
 const app=express(),key='v'.repeat(32),exp=String(Date.now()+60000);
 register(app,key);
 const cookie='gf_admin='+exp+'.'+require('../src/owner-session.cjs').sign(key,exp);
 const dashboard=await request(app).get('/owner/cro/dashboard').set('Cookie',cookie).expect(200);
 for(const term of ['CRO Dashboard','Tracking Health','Traffic &amp; Intent','Conversion Funnel','Recommendations','Testing &amp; Proof'])
   assert.ok(dashboard.text.includes(term),term);
 const auditPage=await request(app).get('/owner/cro').set('Cookie',cookie).expect(200);
 assert.match(auditPage.text,/lang="en"/);
 assert.match(auditPage.text,/<option selected>EN<\/option>/);
 assert.match(auditPage.text,/Sitemap &amp; internal links/);
});

test('landing signals separate the opening, decision and follow-up without retaining copy',async()=>{
  const result=await audit('example.org',async url=>({final_url:url,html:
    '<nav>Reviews</nav><main><h1>Bespaar tijd</h1><p>Gecertificeerd team. Bekijk de kosten.</p>'+
    '<button>Vraag een offerte aan</button><p>Je ontvangt een bevestiging. PrivateMarker</p>'+
    '<p hidden>Reviews</p><script>reviews</script><div aria-hidden="true">testimonials</div></main>'}));
  const s=result.pages[0].landing;
  assert.equal(s.benefit,true);
  assert.equal(s.authority,true);
  assert.equal(s.terms,true);
  assert.equal(s.proof,false);
  assert.equal(s.outcome,true);
  assert.equal(s.actions,1);
  assert.doesNotMatch(JSON.stringify(s),/PrivateMarker|Bespaar/);
});
test('terms below the action are not pre-action proof and hidden controls do not count',async()=>{
  const result=await audit('example.org',async url=>({final_url:url,truncated:true,html:
    '<main><button>Comprar</button><button disabled>Comprar</button><p>Precio y garantía</p>'+
    '<p>Opiniones de clientes</p><footer>Certificado</footer></main>'}));
  const s=result.pages[0].landing;
  assert.equal(s.terms,false);
  assert.equal(s.proof,true);
  assert.equal(s.authority,false);
  assert.equal(s.actions,1);
});

test('CRO copy review keeps profile scoped, separates preview and AI, and checks evidence', async t=>{
  const app=express(),key='a'.repeat(32),exp=String(Date.now()+60000);
  const cookie='gf_admin='+exp+'.'+require('../src/owner-session.cjs').sign(key,exp);
  const pool={query:async(sql,args)=>{
    assert.deepEqual(args,['nl.contentscale.site','NL']);
    return {rows:[{version:1,profile:{model:'Service',audience:'Teams',primary:'Demo',history:'private'}}]};
  }};
  require('../src/conversion-profile.cjs').register(app,pool,key);
  register(app,key,async url=>({final_url:url,html:'<nav>private</nav><main><h1>Improve your workflow</h1><p>For small teams. Call team@example.org</p><button>Book demo</button><textarea>private</textarea></main>'}));
  const send=(route,data)=>request(app).post('/api/owner/'+route).set('Cookie',cookie).set('sec-fetch-site','same-origin').set('x-cs-profile','1').send(data);
  await request(app).post('/api/owner/cro-copy').send({}).expect(404);
  await request(app).post('/api/owner/cro-copy').set('Cookie',cookie).send({}).expect(403);
  const profile=(await send('cro-profile',{site:'nl.contentscale.site'}).expect(200)).body;
  assert.deepEqual(profile,{model:'Service',audience:'Teams',primary:'Demo'});
  const preview=await send('cro-copy',{url:'https://nl.contentscale.site/'}).expect(200);
  assert.match(preview.body.copy,/Book demo/);
  assert.doesNotMatch(preview.body.copy,/private|team@example/);
  const old=global.fetch,oldKey=process.env.GEMINI_API_KEY;
  t.after(()=>{global.fetch=old;if(oldKey===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=oldKey});
  process.env.GEMINI_API_KEY='fake';
  const payload={...profile,copy:preview.body.copy,lang:'NL',review:true,history:'private'};
  const suggestions=['headline','offer','cta','objection'].map(kind=>({kind,source:'Book demo',why:'Too vague',draft:'Plan een gesprek',verify:'Check availability'}));
  global.fetch=async(url,options)=>{
    assert.doesNotMatch(options.body,/private|fake|team@example/);
    assert.match(options.body,/Teams/);
    return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify({suggestions,secret:'private'})}]}}]})};
  };
  const out=await send('cro-copy',payload).expect(200);
  assert.equal(out.body.suggestions.length,4);
  assert.doesNotMatch(out.text,/private|fake/);
  suggestions[0].source='made up';
  suggestions[1].draft='Save 90%';
  assert.equal((await send('cro-copy',payload).expect(200)).body.suggestions.length,2);
});

test('priorities separate evidence from drafts, respect scope and allow effort overrides',()=>{
  const {rankTests}=require('../src/cro-closer.js');
  const checks=Array.from({length:6},(_,i)=>[i!==1,'signal','test']);
  const rows=checks.map(()=>({score:null,evidence:'',action:''}));
  rows[0]={score:1,evidence:'Verified',action:'Name provider'};
  const input={checks,rows,drafts:[{kind:'cta',draft:'Try now'}],overrides:{}};
  const base=rankTests(input);
  assert.deepEqual(base.map(r=>r.id),[1,4]);
  assert.equal(base[1].confidence,1);
  assert.equal(rankTests({...input,manual:true})[0].id,0);
  const funnel=rankTests({...input,gap:4});
  assert.equal(funnel[0].id,4);
  assert.equal(rankTests({...input,gap:4,overrides:{4:{impact:1,effort:3}}})[0].id,1);
  assert.deepEqual(rankTests({...input,partial:true}),[]);
});
test('priority counts require an enabled project, validate each page type and scope the period',async t=>{
  const app=express(),key='x'.repeat(32),exp=String(Date.now()+60000);
  const cookie='gf_admin='+exp+'.'+require('../src/owner-session.cjs').sign(key,exp);
  const old=process.env.CS_SITE_CONVERSIONS;
  t.after(()=>{if(old===undefined)delete process.env.CS_SITE_CONVERSIONS;else process.env.CS_SITE_CONVERSIONS=old});
  const rows=[{page:'contact',starts:'20',attempts:'12',confirmed:'10'}];
  require('../src/conversion-profile.cjs').register(app,{query:async(sql,args)=>{
    assert.deepEqual(args,['nl.contentscale.site',30]);
    assert.match(sql,/site=\$1/);
    return {rows};
  }},key);
  const path='/api/owner/cro-priority';
  const run=(days=30,site='nl.contentscale.site')=>request(app).post(path).set('Cookie',cookie).set('sec-fetch-site','same-origin').set('x-cs-profile','1').send({site,days});
  await request(app).post(path).send({}).expect(404);
  process.env.CS_SITE_CONVERSIONS='false';
  assert.equal((await run()).body.state,'unavailable');
  process.env.CS_SITE_CONVERSIONS='true';
  await run(12).expect(400);
  await run(30,'fake.example').expect(400);
  assert.deepEqual((await run()).body,{state:'ok',counts:[20,12,10]});
  rows.push({page:'home',starts:'0',attempts:'0',confirmed:'1'});
  assert.equal((await run()).body.state,'invalid');
});

test('experiment comparisons distinguish relative lift, points, missing values and a zero baseline',()=>{
  const {comparePeriods}=require('../src/cro-closer.js');
  const data={from:'2026-01-01',to:'2026-01-07',start:'2026-01-08',end:'2026-01-14',
    before:'100',baseGoals:'4',after:'200',testGoals:'12'};
  const result=comparePeriods(data);
  assert.equal(result.before,4);
  assert.equal(result.after,6);
  assert.equal(result.points,2);
  assert.equal(result.lift,50);
  assert.equal(comparePeriods({...data,baseGoals:'0'}).lift,null);
  assert.equal(comparePeriods({...data,testGoals:'0'}).lift,-100);
  assert.equal(comparePeriods({...data,testGoals:''}).state,'pending');
  assert.equal(comparePeriods({...data,end:'2026-01-15'}).unequal,true);
  for(const edit of [{before:'0'},{after:'2'},{testGoals:'-1'},{baseGoals:'0.2'},{start:data.to},{end:'2026-02-30'}])
    assert.equal(comparePeriods({...data,...edit}).state,'invalid');
});

test('GA4 experiment periods use exact host and entry path, reject partial or thresholded imports',async()=>{
  const {measure}=require('../src/cro-experiments.cjs');
  const env={CS_CI_NL_GA4_PROPERTY:'123',CS_GA4_CLIENT_ID:'id',CS_GA4_CLIENT_SECRET:'secret',CS_GA4_REFRESH_TOKEN:'refresh'};
  const page=new URL('https://nl.contentscale.site/advies/');
  const periods={from:'2025-01-01',to:'2025-01-07',start:'2025-01-08',end:'2025-01-14'};
  const calls=[];
  let limited=false;
  const read=async(url,opts)=>{
    if(url.includes('oauth2'))return {ok:true,json:async()=>({access_token:'x'})};
    const body=JSON.parse(opts.body);
    calls.push(body);
    return {ok:true,json:async()=>({metadata:{subjectToThresholding:limited},
      rows:[{metricValues:[{value:'200'},{value:body.dateRanges[0].startDate===periods.from?'0':'0.06'}]}]})};
  };
  assert.deepEqual(await measure(page,'NL',periods,env,read),{before:'200',baseGoals:'0',after:'200',testGoals:'12'});
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0].dimensionFilter.andGroup.expressions.map(x=>x.filter.stringFilter.value),[page.hostname,page.pathname]);
  assert.deepEqual(calls[1].dateRanges,[{startDate:periods.start,endDate:periods.end}]);
  limited=true;
  await assert.rejects(measure(page,'NL',periods,env,read));
  await assert.rejects(measure(page,'NL',{...periods,to:periods.start},env,read));
});

test('scan CTAs count placements but deduplicate destinations without following them', async () => {
  const labels = ['Analyseer mijn site', 'Scan een pagina gratis →', 'Gratis ContentScore-scan',
    'Scan nu gratis', 'Scan a Page', 'Free SEO Scan', 'Escanea tu página gratis'];
  const calls = [];
  const result = await audit('example.org', async url => {
    calls.push(url);
    return {final_url:url, html:[...labels, 'AI Citation Tracker', 'AI-citaties', 'Scan history']
      .map((label,i)=>`<a href="https://app.example.org/${i===1?0:i}">${label}</a>`).join('')};
  });
  assert.deepEqual(calls,['https://example.org/']);
  const page=result.pages[0];
  assert.equal(page.landing.actions, labels.length);
  assert.deepEqual(page.actions.map(a=>a.label),labels.filter((_,i)=>i!==1));
  assert.ok(page.actions.every(a=>a.scan && !a.internal));
});

test('trial links and quantified customer proof are visible without treating trial articles as actions', async () => {
  const result = await audit('example.org',async url=>({final_url:url,html:
    '<p>Over 12,000 paying customers trust us.</p><a href="/register">Start free trial</a>' +
    '<a href="/blog">Free trial tips</a>'}));
  assert.deepEqual(result.pages[0].actions.map(a=>a.label),['Start free trial']);
  assert.equal(result.pages[0].landing.proof,true);
});

test('quantified adoption is a proof signal, a bare traffic count is not', async () => {
  for (const [copy,expected] of [['Trusted by 20,000+ websites',true],['20,000 websites scanned',false]]) {
    const result=await audit('example.org',async url=>({final_url:url,html:'<main><h2>'+copy+'</h2></main>'}));
    assert.equal(result.pages[0].landing.proof,expected);
  }
});

test('page strategy distinguishes customer goals from navigation, references and incidental words', async () => {
  for (const [html,model,intent,primary,secondary] of [
    ['<h1>Analytics software</h1><a href="/register">Start free trial</a><a href="/demo">View demo</a>', 'saas','trial','activation','demo'],
    ['<h1>24/7 emergency roof repair</h1><a href="tel:123">Call</a><h2>Free estimate</h2><form><input required></form>', 'local','urgent','call','quote'],
    ['<h1>Dakdekker</h1><a href="/offerte">Vraag een offerte aan</a>', 'local','compare','quote',null],
    ['<h1>Consultor GEO</h1><a href="#brief">Brief gratuito</a><a href="https://wa.me/123">WhatsApp</a><form><input required></form>', 'consulting','compare','brief','chat'],
    ['<h1>How to choose software</h1><footer><a href="/register">Start free trial</a></footer>', 'unknown','learn','read',null],
    ['<nav>Consultor GEO</nav><p>Private phrase</p>', 'unknown','unknown',null,null],
  ]) {
    const page=(await audit('example.org',async url=>({final_url:url,html:'<main>'+html+'</main>'}))).pages[0];
    assert.ok(page.strategy);
    assert.deepEqual([page.strategy.model,page.strategy.intent,page.strategy.primary,page.strategy.secondary],[model,intent,primary,secondary]);
    assert.ok(!JSON.stringify(page.strategy).includes('Private phrase'));
  }
});
test('self links, cited sources and license checks are not lead destinations', async () => {
  const page=(await audit('example.org/contact',async url=>({final_url:url,html:
    '<a href="#content">Skip to content</a><a href="https://other.org/precios-consultor">Source</a>'+
    '<a href="https://other.org/registration">License Registration Verification</a><a href="/citas-ia/">Caso de estudio</a>'}))).pages[0];
  assert.deepEqual(page.actions,[]);
});

test('Spanish appointment stays actionable alongside research links', async () => {
  const {pages}=await audit('example.org',async url=>({final_url:url,html:
    '<a href="/research">Consultar el caso de estudio</a><a href="/tool">Comprobación de citas</a>'+
    '<a href="/appointment">Pedir cita</a>'}));
  assert.deepEqual(pages[0].actions.map(a=>a.label),['Pedir cita']);
});
test('conflicting offers leave the primary goal open', async () => {
  const {pages}=await audit('example.org',async url=>({final_url:url,html:
    '<h1>Consultant software</h1><button>Start free trial</button><button>Free consultation</button>'}));
  assert.equal(pages[0].strategy.primary,null);
});

test('local intent separates contact choices, planned work and urgent service', async () => {
  for (const [heading,body,intent,primary] of [
    ['Roofing contact','24/7 emergency repair','mixed',null],
    ['Contact loodgieter','Spoed of gepland werk','mixed',null],
    ['Contacto fontanero','Urgencias y proyectos','mixed',null],
    ['Dakdekker offerte','Ook voor spoed','compare','quote'],
    ['Fontanero de urgencias','Contacto','urgent','call'],
    ['Roofing','We offer 24/7 emergency repairs','urgent','call'],
    ['Roofing','No emergency service','compare','quote'],
  ]) {
    const html='<main><h1>'+heading+'</h1><p>'+body+'</p><a href="tel:123">Call</a><a href="/quote">Free estimate</a></main>';
    const {strategy:s}=(await audit('example.org',async url=>({final_url:url,html}))).pages[0];
    assert.deepEqual([s.intent,s.primary],[intent,primary],heading);
    if(intent==='mixed') assert.deepEqual([s.secondary,s.routes],[null,['call','quote']]);
  }
});

test('shop stages require supporting evidence and exclude inactive controls',async()=>{
  for(const [body,intent,primary] of [
    ['<h1>Shoes</h1>£45<button>Add to basket</button>','product','addCart'],
    ['€35<button>In winkelwagen</button>','product','addCart'],
    ['25 €<input type="submit" value="Añadir al carrito">','product','addCart'],
    ['€20<button>Buy now</button>','product','beginCheckout'],
    ['£20<button>Add to basket</button>£35<button>Add to basket</button>','catalog','choose'],
    ['<h1>Mi carrito</h1><button>Finalizar compra</button>','basket','beginCheckout'],
    ['<h1>Winkelwagen</h1><a href="/checkout">Afrekenen</a>','basket','beginCheckout'],
    ['<h1>Checkout</h1><button>Place order</button>','payment','purchase'],
    ['<h1>Afrekenen</h1><button>Bestelling plaatsen</button>','payment','purchase'],
    ['<h1>Finalizar compra</h1><button>Realizar pedido</button>','payment','purchase'],
    ['£10 In stock','product','checkButton'],
    ['£10<button disabled>Add to cart</button>','product','checkButton'],
    ['€12<button aria-disabled="true">Comprar ahora</button>','product','checkButton'],
    ['<nav><button>Add to cart</button></nav>£30','unknown',null],
    ['<h1>Pricing</h1>€10<p>How to add to cart</p>','unknown',null],
    ['<h1>Your cart</h1>Empty','unknown',null],
  ]){
    const {pages}=await audit('example.org',async url=>({final_url:url,html:'<main>'+body+'</main>'}));
    const s=pages[0].strategy;
    if(primary==='checkButton') assert.equal(s.primary,null);
    assert.deepEqual([s.model,s.intent,s.primary??s.check??null],[primary?'shop':'unknown',intent,primary],body);
  }
});

async function storeProfile(body) {
  const {pages}=await audit('example.org',async url=>({final_url:url,html:'<main>'+body+'</main>'}));
  return pages[0].strategy;
}
test('distinct quick add cards identify a collection',async()=>{
  const s=await storeProfile(['a','b'].map(id=>'<article><a href="/products/'+id+'">€25</a><button>Quick add</button></article>').join(''));
  assert.equal(s.intent,'catalog');
  assert.ok(s.evidence.includes('quick'));
});
test('product with duplicated purchase buttons and recommendations keeps its variant step',async()=>{
  const s=await storeProfile('<section data-section-type="main-product">$50 20% off Free shipping Final sale<aside><button aria-label="Select size 9"></button><button aria-label="Select color red"></button></aside><button>Add to cart</button><button>Add to cart</button></section><section class="related-products"><button>Add to cart</button></section>');
  assert.deepEqual([s.intent,s.primary],['product','addCart']);
  for(const key of ['sizeChoice','colorChoice','discount','freeShipping','restrictedReturns']) assert.ok(s.evidence.includes(key),key);
});
test('recommendations cannot sell an unavailable main item',async()=>{
  const s=await storeProfile('<h1>Boot</h1>£45 Out of stock<button disabled>Add to cart</button><button>Notify me</button><section data-section-type="recommendations-carousel"><button>Add to cart</button><button>Add to cart</button></section>');
  assert.deepEqual([s.intent,s.primary],['product','notify']);
});
test('mixed size availability is never interpreted as global sellout',async()=>{
  const s=await storeProfile('€50<select name="size"><option disabled>38</option><option>39</option></select><button>In winkelwagen</button>');
  assert.ok(s.evidence.includes('mixedOptions'));
  assert.equal(s.primary,'addCart');
});

const schemaBlock=value=>'<script type="application/ld+json">'+JSON.stringify(value)+'</script>';
const coffeeSchema=schemaBlock({'@graph':[{'@type':['Product'],name:'private product',offers:{
  '@type':'AggregateOffer',lowprice:{sales:{value:10.5,currency:'EUR'}},highprice:{sales:{value:42,currency:'EUR'}}}}]});
test('metadata supports variants and price ranges without inventing an active button',async()=>{
  const s=await storeProfile(coffeeSchema+'<wp-variant-selector></wp-variant-selector>');
  assert.deepEqual([s.model,s.intent,s.primary,s.check],['shop','product',null,'checkButton']);
  assert.deepEqual(s.pricing,{low:10.5,high:42,currency:'EUR'});
  assert.ok(s.evidence.includes('variants'));
  assert.ok(!JSON.stringify(s).includes('private product'));
});
test('product tiles corroborate generic lists but article lists are not shops',async()=>{
  const list=schemaBlock({'@type':'ItemList',itemListElement:[{url:'/a'},{url:'/b'}]});
  assert.equal((await storeProfile(list)).model,'unknown');
  const s=await storeProfile(list+'<wp-product-grid><wp-product-tile></wp-product-tile><wp-product-tile></wp-product-tile></wp-product-grid>');
  assert.equal(s.intent,'catalog');
  assert.ok(s.evidence.includes('itemList'));
});
test('malformed metadata, reversed prices and mixed currencies do not leak into reports',async()=>{
  for(const offers of [{lowPrice:'42',highPrice:'10',priceCurrency:'EUR'},[{price:12,priceCurrency:'USD'},{price:20,priceCurrency:'EUR'}]]){
    const s=await storeProfile('<script type="application/ld+json">{</script>'+schemaBlock({'@type':'Product',offers}));
    assert.equal(s.pricing,undefined);
  }
});
test('verified rendering can supply an action but cannot switch pages',async()=>{
  for(const same of [true,false]){
    let calls=0;
    const r=await audit('example.org',async url=>({final_url:url,html:coffeeSchema}),4,'',async (url,options)=>{
      calls++;
      assert.equal(options.verifyDocument,true);
      return {status:'BROWSER_RENDERED_SAME_ORIGIN',live:{final_url:same?url:url+'other',html:'<main>€10<button>In winkelwagen</button></main>'}};
    });
    assert.equal(calls,1);
    assert.equal(r.pages[0].strategy.primary,same?'addCart':null);
    assert.equal(r.pages[0].strategy.pricing.high,42);
  }
});

test('an unavailable browser keeps static price evidence and an explicit limitation',async()=>{
  const r=await audit('example.org',async url=>({final_url:url,html:coffeeSchema}),4,'',async()=>{throw Error('offline');});
  const s=r.pages[0].strategy;
  assert.ok(s.evidence.includes('renderUnconfirmed'));
  assert.equal(s.pricing.low,10.5);
  assert.equal(s.primary,null);
});

test('shop choices use enabled options and a labelled range without assigning prices to packs',async()=>{
  const s=await storeProfile('Precio habitual €13,75 – €49,00<select><option>250 g</option><option>1 kg</option></select>'+
    '<select><option>Grano</option><option>Molido Espresso</option><option>Molido Moka</option><option disabled>Molido V60</option></select><button>Agregar al carrito</button>');
  assert.deepEqual(s.weights,[250,1000]);
  assert.equal(s.grinds,3);
  assert.deepEqual(s.displayRange,{low:13.75,high:49,currency:'EUR'});
});
test('shipping boundaries preserve geographic scope and inclusive versus strict language',async()=>{
  for(const [phrase,amount,strict,peninsula] of [
    ['Envíos nacionales gratis (península) por cualquier compra de café superior a 30€',30,true,true],
    ['Gratis verzending vanaf € 49,95',49.95,false,false],
    ['Free shipping on orders over £25',25,true,false],
  ]){
    const s=await storeProfile(phrase+' €10<button>Add to cart</button>€20<button>Add to cart</button>');
    assert.equal(s.shipping.amount,amount);
    assert.equal(s.shipping.strict,strict);
    assert.equal(s.shipping.peninsula,peninsula);
    assert.equal(s.shipping.coffeeOnly,phrase.includes("café"));
  }
});
test('no thresholds from unrelated offers, no prices from ambiguous currency or disabled choices',async()=>{
  const s=await storeProfile('Free shipping. Discounts over €50. €20 – £30<select><option>1 kg</option><option disabled>2 kg</option></select><button>Buy now</button>');
  assert.equal(s.shipping,undefined);
  assert.equal(s.weights,undefined);
  assert.equal(s.displayRange,undefined);
});
test('compare unit prices only for explicitly priced pack options in one currency',async()=>{
  const s=await storeProfile('€10<select><option>250 g - €10</option><option>1 kg - €32</option></select><button>Buy now</button>');
  assert.deepEqual(s.unitPrices,{currency:'EUR',perKg:[40,32]});
  const unrelated=await storeProfile('€10 Free shipping and discounts over €50 <button>Buy now</button>');
  assert.equal(unrelated.shipping,undefined);
});

test('grouped pack choices use selectable weights and European suffix prices',async()=>{
  const s=await storeProfile('€10<select><optgroup label="Packs"><option>1 kg – 32,00 €</option><option>250 g - €10</option><option aria-disabled="true">500 g - €12</option></optgroup><optgroup disabled><option>2 kg - €20</option></optgroup></select><button>Buy now</button>');
  assert.deepEqual(s.weights,[250,1000]);
  assert.deepEqual(s.unitPrices,{currency:'EUR',perKg:[40,32]});
});
test('grouped sizes distinguish inactive options from an empty placeholder',async()=>{
  const form=options=>storeProfile('€25<select aria-label="Size"><option value="">Choose</option>'+options+'</select><button>Add to cart</button>');
  const available='<optgroup label="Regular"><option>M</option></optgroup>';
  assert.ok(!(await form(available)).evidence.includes('mixedOptions'));
  for(const blocked of ['<optgroup disabled><option>L</option></optgroup>','<option aria-disabled="true">L</option>']){
    const s=await form(available+blocked);
    assert.ok(s.evidence.includes('mixedOptions'));
    assert.equal(s.primary,'addCart');
  }
});
test('suffix prices cannot imply a unit comparison across currencies or ambiguous weights',async()=>{
  for(const extra of ['1 kg - 30 £','1 kg - 30 €</option><option>1000 g - 29 €']){
    const s=await storeProfile('€10<select><option>250 g - 10 €</option><option>'+extra+'</option></select><button>Buy now</button>');
    assert.deepEqual(s.weights,[250,1000]);
    assert.equal(s.unitPrices,undefined);
  }
});

test('appointment CTAs distinguish booking from browsing and keep external calendars out of crawl',async()=>{
  for(const label of ['Schedule a call','Schedule a UX call','Book a call with our team','Plan een kennismaking','Plan een gesprek','Agenda una llamada']){
    const result=await audit('example.org',async url=>{
      assert.equal(url,'https://example.org/');
      return {final_url:url,html:'<main><h1>We build software for businesses</h1><a href="https://calendar.example.org/">'+label+'</a></main>'};
    });
    const p=result.pages[0];
    assert.equal(p.actions[0]?.booking,true,label);
    assert.equal(p.strategy.primary,'appointment');
    assert.equal(p.actions[0].provider,undefined);
    assert.equal(result.failed.length,0);
  }
  const read=async html=>(await audit('example.org',async url=>({final_url:url,html}),4)).pages[0];
  const p=await read('<main><a href="https://tidycal.com/team/intro">Choose time</a><a href="/book">Book a call</a></main>');
  assert.equal(p.actions[0].provider,'TidyCal');
  assert.equal(p.actions[1].booking,true);
  const other=await read('<main><a href="https://tidycal.com.other.org/">Read a book</a><a href="/schedule">Schedule</a></main>');
  assert.ok(!other.actions.some(a=>a.booking));
  const footer=await read('<main><h1>We build software for businesses</h1></main><footer><a href="/book">Schedule a call</a></footer>');
  assert.equal(footer.strategy.model,'agency');
  assert.equal(footer.strategy.primary,null);
  const both=await read('<nav><a href="/book">Schedule a call</a></nav><main><a href="/book">Schedule a call</a></main>');
  assert.equal(both.strategy.primary,'appointment');
  const shop=await read('<main>€25 in stock<button>Add to cart</button><a href="/book">Book a call</a></main>');
  assert.equal(shop.strategy.primary,'addCart');
});

test('booking position stays unverified if browser returns another page',async()=>{
  const html='<footer><a href="https://calendar.example.org/">Schedule a call</a></footer>';
  const r=await audit('example.org',async url=>({final_url:url,html}),4,'',async url=>({
    status:'BROWSER_RENDERED_SAME_ORIGIN',live:{final_url:url+'elsewhere',placement:{mobile:{state:'visible'}}}
  }));
  assert.equal(r.pages[0].placement,null);
});

test('visible choices use audited pages and redirects only, keeping private targets out',async()=>{
  const start='https://example.org/';
  const routes=[{label:'Design',href:start+'design'},{label:'Choose',kind:'list'},{label:'Help',href:start+'help?private=abcd'}];
  const result=await audit(start,async url=>url===start?
    {final_url:url,html:'<main><a href="/design">Design</a><a href="https://cal.com/demo">Book a call</a></main>'}:
    {final_url:start+'studio',html:'<h1>Design studio</h1><a href="https://cal.com/team">Schedule a call</a>'},
    4,'',async()=>({status:'BROWSER_RENDERED_SAME_ORIGIN',live:{final_url:start,placement:{mobile:{routes}}}}));
  assert.equal(result.attempts,2);
  assert.deepEqual(result.pages[0].placement.mobile.routes,[
    {label:'Design',page:2,overlap:'design',booking:'Schedule a call'},
    {label:'Choose',kind:'list'},{label:'Help',kind:'unchecked'}]);
  assert.ok(!JSON.stringify(result).includes('private=abcd'));
});
