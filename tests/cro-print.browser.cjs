'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const {audit} = require('../src/cro-audit.cjs');

test('inventory scope, registration advice and A4 output in all report languages', async t => {
  const result = await audit('example.org', async url => ({
    final_url: url,
    html: '<h1>Example</h1><main><a href="https://join.example.org/' + 'a'.repeat(300) +
      '">Sign up</a><a href="/contact">Contact</a></main>' +
      (url.endsWith('contact') ? '<form><input type=email required></form>' :
        Array.from({length:22}, (_,i)=>'<a href="/product-long-name-example-'+i+'">Product</a>').join('')),
  }), 30);
  const browser = await require('puppeteer').launch({
    executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
    args: ['--no-sandbox'],
  });
  t.after(()=>browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(require.resolve('../src/cro-audit.html')).href);
  await page.evaluate(()=>window.displayInventory({
    start:'https://example.org/en/',validMaps:0,
    items:['en','ar','en/contact'].map(s=>({url:'https://example.org/'+s+'/',sources:['Link'],type:'Page',commercial:true})),
  }));
  await page.select('#localeScope','en');
  assert.deepEqual(await page.$$eval('#choices input:checked',els=>els.map(e=>e.getAttribute('aria-label'))),
    ['https://example.org/en/','https://example.org/en/contact/']);
  await page.evaluate(r=>window.show({...r,omit:[]}),result);
  await page.setViewport({width:710,height:1000});
  await page.emulateMediaType('print');
  for (const [lang,word] of [['EN','registration'],['ES','registro'],['NL','registratie']]) {
    await page.select('#lang',lang);
    const text = await page.$eval('#report',e=>e.innerText);
    assert.ok(text.includes(word) && text.includes('sign_up'));
    assert.ok(!text.includes('a'.repeat(100)));
    assert.deepEqual(await page.$$eval('.sheet table',els=>els.map(el=>el.scrollWidth<=el.parentElement.clientWidth+1)),Array(6).fill(true));
    const pdf = await page.pdf({preferCSSPageSize:true});
    assert.equal(Buffer.from(pdf).subarray(0,5).toString(),'%PDF-');
  }
  await page.emulateMediaType('screen');
  await page.click('#report tbody input');
  await page.emulateMediaType('print');
  assert.equal(await page.$eval('#report tbody tr',e=>getComputedStyle(e).display),'none');
  assert.deepEqual(errors,[]);
});
