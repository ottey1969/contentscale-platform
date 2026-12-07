'use strict';
// Owner 2026-12-06: "gsc gaat niet automatisch, ik download de zip": the Search Console export (ZIP from Performance →
// Export) is added to an existing plan without reading the site again.
const test=require('node:test'),assert=require('node:assert/strict');
const zlib=require('node:zlib');
const GX=require('../src/growth-tests/gsc-export.cjs');

// A real ZIP (deflate) as Search Console makes it, built here byte by byte.
function zip(files){
 const locals=[],centrals=[];let off=0;
 for(const [name,text] of Object.entries(files)){
  const n=Buffer.from(name,'utf8'),raw=Buffer.from(text,'utf8'),data=zlib.deflateRawSync(raw);
  const lh=Buffer.alloc(30);lh.writeUInt32LE(0x04034b50,0);lh.writeUInt16LE(20,4);lh.writeUInt16LE(0x0800,6);lh.writeUInt16LE(8,8);lh.writeUInt32LE(data.length,18);lh.writeUInt32LE(raw.length,22);lh.writeUInt16LE(n.length,26);
  const ch=Buffer.alloc(46);ch.writeUInt32LE(0x02014b50,0);ch.writeUInt16LE(20,4);ch.writeUInt16LE(20,6);ch.writeUInt16LE(0x0800,8);ch.writeUInt16LE(8,10);ch.writeUInt32LE(data.length,20);ch.writeUInt32LE(raw.length,24);ch.writeUInt16LE(n.length,28);ch.writeUInt32LE(off,42);
  locals.push(lh,n,data);centrals.push(ch,n);off+=lh.length+n.length+data.length;
 }
 const cd=Buffer.concat(centrals),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(Object.keys(files).length,8);end.writeUInt16LE(Object.keys(files).length,10);end.writeUInt32LE(cd.length,12);end.writeUInt32LE(off,16);
 return Buffer.concat([...locals,cd,end]);
}
const NL={
 'Zoekopdrachten.csv':'Populairste zoekopdrachten,Klikken,Vertoningen,CTR,Positie\ngratis seo check,0,"1.240",0%,"38,2"\nwat is internationale seo,0,310,0%,"52,1"\nseo,0,9000,0%,80\ninternationale seo bureau,0,40,0%,61',
 "Pagina's.csv":"Populairste pagina's,Klikken,Vertoningen,CTR,Positie\nhttps://nl.contentscale.site/seo-check/,0,\"2.010\",0%,\"41,5\"\nhttps://nl.contentscale.site/internationale-seo/,0,400,0%,55",
 'Landen.csv':'Land,Klikken,Vertoningen,CTR,Positie\nNederland,0,2000,0%,40',
 'Apparaten.csv':'Apparaat,Klikken,Vertoningen,CTR,Positie\nMobiel,0,1500,0%,40'};
module.exports={zip,NL};

test('the Search Console ZIP (Dutch file and column names) is read: pages and questions, other files ignored',()=>{
 const files=GX.readZip(zip(NL));assert.deepEqual(Object.keys(files).sort(),['Apparaten.csv','Landen.csv',"Pagina's.csv",'Zoekopdrachten.csv']);
 const e=GX.parseExport(files);
 assert.deepEqual(e.pages.get('https://nl.contentscale.site/seo-check'),{clicks:0,impressions:2010,position:41.5});
 assert.equal(e.queries.length,4,'countries and devices are not read as questions');
 assert.deepEqual(e.queries[0],{query:'gratis seo check',clicks:0,impressions:1240,position:38.2});
 assert.throws(()=>GX.readZip(Buffer.from('not a zip')),/GSC_ZIP_INVALID/);
 assert.throws(()=>GX.parseExport({'x.csv':'a,b\n1,2'}),/GSC_EXPORT_EMPTY/);
});

test('questions are matched to pages by their words; one question belongs to one page; a single word is never enough',()=>{
 const e=GX.parseExport(GX.readZip(zip(NL)));
 const m=GX.matchQueries([{url:'https://nl.contentscale.site/seo-check/',words:'gratis seo check analyseer je website voor google seo check'},
  {url:'https://nl.contentscale.site/internationale-seo/',words:'internationale seo de gids voor 2026 voor nl internationale seo'}],e.queries);
 assert.equal(m.get('https://nl.contentscale.site/seo-check/').query,'gratis seo check');
 assert.equal(m.get('https://nl.contentscale.site/internationale-seo/').query,'wat is internationale seo',"'seo' alone (9000 impressions) is not a match");
});

test('short words such as "ai" count; a one-word topic matches when it is the page slug (live 2026-12-07)',()=>{
 const qs=[{query:'ai content',clicks:0,impressions:576,position:40},{query:'google ai content richtlijnen',clicks:0,impressions:1,position:40},
  {query:'wat is geo',clicks:0,impressions:30,position:50},{query:'generative engine optimization geo',clicks:0,impressions:1,position:60},{query:'seo',clicks:0,impressions:9000,position:80}];
 const m=GX.matchQueries([{url:'https://nl.contentscale.site/ai-content-en-google/',words:'ai content en google wat telt wat riskant ai content en google'},
  {url:'https://nl.contentscale.site/wat-is-geo/',words:'wat is geo generative engine optimization wat is geo'},
  {url:'https://nl.contentscale.site/seo-check/',words:'gratis seo check seo check'}],qs);
 assert.equal(m.get('https://nl.contentscale.site/ai-content-en-google/').query,'ai content');
 assert.equal(m.get('https://nl.contentscale.site/wat-is-geo/').query,'wat is geo');
 assert.equal(m.has('https://nl.contentscale.site/seo-check/'),false,"'seo' alone is not the slug's topic");
});
