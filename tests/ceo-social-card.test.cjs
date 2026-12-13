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

// Since #708 (2026-12-13) the share card is one JPEG per language (public/ceo-assets/share-{en,nl,es}.jpg, 1200×628).
// Same guard as for the old PNG: every card must be a complete, decodable image of the declared size.
function decodeJpeg(jpg){
 assert.equal(jpg.readUInt16BE(0),0xFFD8,'a JPEG file (SOI)');
 assert.equal(jpg.readUInt16BE(jpg.length-2),0xFFD9,'the image data is complete (EOI at the end)');
 let i=2,size=null,scan=false;
 while(i<jpg.length-2&&!scan){
  assert.equal(jpg[i],0xFF,'segment marker at '+i);const m=jpg[i+1],l=jpg.readUInt16BE(i+2);
  assert.ok(i+2+l<=jpg.length,'segment '+m.toString(16)+' fits in the file');
  if(m>=0xC0&&m<=0xC2)size={width:jpg.readUInt16BE(i+7),height:jpg.readUInt16BE(i+5)};
  if(m===0xDA)scan=true;i+=2+l;
 }
 assert.ok(scan,'image data present');assert.ok(size,'frame header present');
 return size;
}

test('the /ceo share cards are complete 1200×628 JPEGs, and the page points to the one of its language',()=>{
 for(const lang of ['en','nl','es'])assert.deepEqual(decodeJpeg(fs.readFileSync(path.join(ROOT,'public','ceo-assets','share-'+lang+'.jpg'))),{width:1200,height:628},lang);
 const src=fs.readFileSync(path.join(ROOT,'src','index.js'),'utf8');
 assert.match(src,/const shareImage='https:\/\/app\.contentscale\.site'\+imageBase\+'share-'\+t\.html\+'\.jpg';/);
 assert.match(src,/<meta property="og:image" content="\$\{shareImage\}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="628">/);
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
