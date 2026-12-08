'use strict';
// The /ceo share card (og:image). On 2026-12-08 Facebook showed a white box: the PNG embedded in src/index.js had a
// broken data stream (correct header, image data shifted after about a third), so no platform could decode it.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),zlib=require('zlib');
const ROOT=path.join(__dirname,'..');

function decode(png){
 assert.equal(png.subarray(1,4).toString(),'PNG','a PNG file');
 const width=png.readUInt32BE(16),height=png.readUInt32BE(20),depth=png[24],type=png[25];
 const channels={2:3,6:4}[type];assert.ok(channels&&depth===8,'8-bit RGB or RGBA');
 let i=8;const idat=[];
 while(i<png.length){const l=png.readUInt32BE(i),t=png.toString('latin1',i+4,i+8);
  assert.equal(zlib.crc32(png.subarray(i+4,i+8+l))>>>0,png.readUInt32BE(i+8+l),'chunk '+t+' checksum');
  if(t==='IDAT')idat.push(png.subarray(i+8,i+8+l));i+=12+l}
 const raw=zlib.inflateSync(Buffer.concat(idat));
 assert.equal(raw.length,height*(1+width*channels),'the image data is complete');
 for(let r=0;r<height;r++)assert.ok(raw[r*(1+width*channels)]<=4,'row '+r+' has a valid filter');
 return {width,height};
}

test('the /ceo share card is a complete 1200×630 PNG, and the page points to it',()=>{
 const file=path.join(ROOT,'public','ceo-social-card.png');
 assert.deepEqual(decode(fs.readFileSync(file)),{width:1200,height:630});
 const src=fs.readFileSync(path.join(ROOT,'src','index.js'),'utf8');
 assert.match(src,/<meta property="og:image" content="https:\/\/app\.contentscale\.site\/ceo-social-card\.png">/);
 assert.doesNotMatch(src,/_pqsCeoSocialCardPng=Buffer\.from\(/,'no second (embedded) copy that could shadow the file');
});

test('fb:app_id on /ceo comes from FB_APP_ID (digits only); without it the tag is left out, never invented',()=>{
 const src=fs.readFileSync(path.join(ROOT,'src','index.js'),'utf8');
 const m=src.match(/const _ceoFbRaw=([^;]+);/);assert.ok(m,'one place decides the app id');
 const of=env=>new Function('process','const _ceoFbRaw='+m[1]+';return _ceoFbAppId')({env});
 assert.equal(of({FB_APP_ID:'1234567890123'}),'1234567890123');
 assert.equal(of({FB_APP_ID:'12"><script>'}),'');assert.equal(of({}),'');
 assert.match(src,/\$\{_ceoFbAppId\?'<meta property="fb:app_id" content="'\+_ceoFbAppId\+'">':''\}<meta property="og:type" content="website"><meta property="og:site_name" content="ContentScale">/);
});
