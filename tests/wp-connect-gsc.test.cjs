'use strict';
// Owner 2026-12-03: links where they move rankings (Search Console positions 5–20) and proof per link (before/after).
const test=require('node:test'),assert=require('node:assert/strict');
const gsc=require('../src/wp-connect-gsc.cjs');
const ORIGIN='https://client.example';

test('a Search Console property must belong to the connected site',()=>{
 assert.equal(gsc.propertyForSite('sc-domain:client.example',ORIGIN),'sc-domain:client.example');
 assert.equal(gsc.propertyForSite('sc-domain:client.example',ORIGIN.replace('client.','www.client.')),'sc-domain:client.example');
 assert.equal(gsc.propertyForSite('https://client.example',ORIGIN),'https://client.example/');
 assert.equal(gsc.propertyForSite('https://www.client.example/',ORIGIN),'https://www.client.example/');
 for(const bad of ['sc-domain:example','sc-domain:other.example','https://other.example/','http://client.example/','https://client.example/?x=1','client.example',''])
  assert.equal(gsc.propertyForSite(bad,ORIGIN),null,bad);
});

test('opportunities: per page the query with most impressions on positions 5–20, only this site, only real numbers',()=>{
 const rows=[
  {query:'internal linking audit',url:ORIGIN+'/audit/',clicks:4,impressions:420,position:8.34},
  {query:'link audit',url:ORIGIN+'/audit/',clicks:1,impressions:90,position:12},
  {query:'audit',url:ORIGIN+'/audit/#top',clicks:30,impressions:900,position:2.1},     // already top: not an opportunity
  {query:'roof repair cost',url:ORIGIN+'/roof/',clicks:0,impressions:60,position:19.6},
  {query:'roof',url:ORIGIN+'/roof/',clicks:0,impressions:15,position:9},               // too few impressions
  {query:'deep',url:ORIGIN+'/deep/',clicks:0,impressions:500,position:34},             // too far down
  {query:'other',url:'https://other.example/x/',clicks:0,impressions:999,position:7},  // other site
  {query:'broken',url:ORIGIN+'/b/',clicks:null,impressions:80,position:7}              // incomplete row
 ];
 assert.deepEqual(gsc.opportunitiesFromRows(rows,ORIGIN),[
  {url:ORIGIN+'/audit/',query:'internal linking audit',position:8.3,query_impressions:420,query_clicks:4,page_impressions:1410,page_clicks:35},
  {url:ORIGIN+'/roof/',query:'roof repair cost',position:19.6,query_impressions:60,query_clicks:0,page_impressions:75,page_clicks:0}]);
});

test('the last final 28-day range ends 3 days ago',()=>{
 assert.deepEqual(gsc.lastFinalRange(new Date('2026-12-03T10:00:00Z')),{startDate:'2026-11-03',endDate:'2026-11-30'});
});

test('proof per link: the before period is read once final, the after period later; a missing row is no data, not zero',async()=>{
 const applied='2026-11-01T09:00:00Z';
 const calls=[];
 const reader=async(property,page,opts)=>{
  calls.push([property,page,opts.startDate,opts.endDate,opts.withQueries]);
  if(opts.startDate==='2026-10-04')return {clicks:3,impressions:200,position:11.26,topQueries:[{query:'Internal Linking Audit',clicks:1,impressions:80,position:9.04}]};
  return {clicks:null,impressions:null,position:null,topQueries:[]};
 };
 const early=gsc.measurementPlan(applied,new Date('2026-11-02T00:00:00Z'));
 assert.deepEqual(early.final,[]);
 const first=await gsc.measureLink({appliedAt:applied,property:'sc-domain:client.example',pageUrl:ORIGIN+'/audit/',query:'internal linking audit',
  token:'t',now:new Date('2026-11-05T00:00:00Z'),reader});
 assert.deepEqual(first.before.page,{clicks:3,impressions:200,position:11.3});
 assert.deepEqual(first.before.query,{query:'Internal Linking Audit',clicks:1,impressions:80,position:9});
 assert.equal(first.after,undefined);
 assert.equal(first.after_available_on,'2026-12-03');
 const second=await gsc.measureLink({measurement:first,appliedAt:applied,property:'sc-domain:client.example',pageUrl:ORIGIN+'/audit/',
  query:'internal linking audit',token:'t',now:new Date('2026-12-03T00:00:00Z'),reader});
 assert.deepEqual(second.after,{start:'2026-11-02',end:'2026-11-29',page:null,query:null,measured_at:'2026-12-03T00:00:00.000Z'});
 assert.equal(calls.length,2,'a measured period is not read again');
 assert.deepEqual(calls.map(c=>[c[2],c[3]]),[['2026-10-04','2026-10-31'],['2026-11-02','2026-11-29']]);
});
