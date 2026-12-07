'use strict';
// Search Console export for the test planner (owner 2026-12-06): the ZIP from Performance → Export → "Download CSV"
// (Dutch or English: Pagina's.csv / Pages.csv, Zoekopdrachten.csv / Queries.csv). It is added to an existing plan
// without reading the site again. The export has no page per question, so a question is matched to a page by its words
// (title, H1 and address of the page); the plan says so next to every question it changes.
const zlib=require('node:zlib');
const R=require('./rules.cjs');

// Minimal ZIP reader (stored and deflate entries; the central directory gives sizes and offsets).
function readZip(buf){
 const b=Buffer.from(buf);let eocd=-1;
 for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(b.readUInt32LE(i)===0x06054b50){eocd=i;break}
 if(eocd<0)throw Error('GSC_ZIP_INVALID');
 const count=b.readUInt16LE(eocd+10);let p=b.readUInt32LE(eocd+16);const files={};
 for(let n=0;n<count;n++){
  if(b.readUInt32LE(p)!==0x02014b50)throw Error('GSC_ZIP_INVALID');
  const method=b.readUInt16LE(p+10),csize=b.readUInt32LE(p+20),nlen=b.readUInt16LE(p+28),elen=b.readUInt16LE(p+30),clen=b.readUInt16LE(p+32),off=b.readUInt32LE(p+42);
  const name=b.slice(p+46,p+46+nlen).toString('utf8');p+=46+nlen+elen+clen;
  if(b.readUInt32LE(off)!==0x04034b50)throw Error('GSC_ZIP_INVALID');
  const start=off+30+b.readUInt16LE(off+26)+b.readUInt16LE(off+28),data=b.slice(start,start+csize);
  if(csize>5e6)throw Error('GSC_ZIP_TOO_LARGE');
  if(method===0)files[name]=data.toString('utf8');else if(method===8)files[name]=zlib.inflateRawSync(data).toString('utf8');
 }
 return files;
}

const plain=t=>String(t||'').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
function csvRows(text){
 const lines=String(text||'').replace(/^﻿/,'').split(/\r?\n/).filter(l=>l.trim());
 const split=l=>{const out=[];let cur='',q=false;for(const ch of l){if(ch==='"')q=!q;else if(ch===','&&!q){out.push(cur);cur=''}else cur+=ch}out.push(cur);return out.map(s=>s.trim())};
 return {head:lines.length?split(lines[0]).map(plain):[],rows:lines.slice(1).map(split)};
}
const int=s=>Number(String(s||'').replace(/[^\d]/g,''))||0;
const dec=s=>{const v=Number(String(s||'').replace(/[^\d.,]/g,'').replace(',','.'));return Number.isFinite(v)&&v>0?v:null};

// Pages and queries from the export (CSV files from the ZIP, or a single uploaded CSV).
function parseExport(files){
 const pages=new Map(),queries=[];let sawPages=false,sawQueries=false,pageFilter=null;
 for(const [name,text] of Object.entries(files)){
  const {head,rows}=csvRows(text);const col=re=>head.findIndex(h=>re.test(h));
  // Filters.csv: an export made with a page filter ("Page" / "Pagina" = the address) holds the queries of that page only.
  if(/filter/.test(plain(name))){for(const r of rows){if(/^(page|pagina|pagine|seite|url)\b/i.test(String(r[0]||'').trim())){const m=String(r[1]||'').match(/https?:\/\/\S+/);if(m)pageFilter=m[0]}}continue}
  const ic=col(/click|klik/),ii=col(/impression|vertoning|impresion/),ip=col(/position|positie|posicion/);
  const iu=col(/page|pagina/),iq=col(/quer|zoekopdracht|consulta/);
  if(ii<0)continue;
  if(iu>=0&&rows.some(r=>/^https?:/.test(r[iu]||''))){sawPages=true;
   for(const r of rows){if(!/^https?:/.test(r[iu]||''))continue;const k=R.pageKey(r[iu]);if(k)pages.set(k,{clicks:ic>=0?int(r[ic]):0,impressions:int(r[ii]),position:ip>=0?dec(r[ip]):null})}}
  else if(iq>=0&&!/countr|land|device|apparat|date|datum|filter|appearance|weergave/.test(plain(name))){sawQueries=true;
   for(const r of rows){const q=String(r[iq]||'').trim();if(q)queries.push({query:q,clicks:ic>=0?int(r[ic]):0,impressions:int(r[ii]),position:ip>=0?dec(r[ip]):null})}}
 }
 if(!sawPages&&!sawQueries)throw Error('GSC_EXPORT_EMPTY');
 return {pages,queries,page_filter:pageFilter,has:{pages:sawPages,queries:sawQueries}};
}

const STOP=new Set('de het een en van in op te voor met is wat hoe je jouw uw bij aan of als dat die dit zijn kan om naar ook niet the a an and of in on to for with is what how your you el la los las un una y del en para con es que como su por'.split(' '));
const tokens=t=>new Set((plain(t).match(/[\p{L}\p{N}]+/gu)||[]).filter(w=>w.length>=2&&!STOP.has(w)));
// The question of a page from the export: among the queries whose words are (nearly) all in the page's own words, the one
// with the most impressions. One query belongs to one page.
function matchQueries(pages,queries){
 const out=new Map(),used=new Set();
 const cands=[];
 for(const p of pages){const pt=tokens(p.words);
  let slug=new Set();try{slug=tokens(new URL(p.url).pathname.replace(/[-/_]/g,' '))}catch{}
  for(const q of queries){const qt=[...tokens(q.query)];if(!qt.length||!q.impressions)continue;
   const hit=qt.filter(w=>pt.has(w)).length;const share=hit/qt.length;
   // One content word ("wat is geo") only when it is the page's own topic in its slug and the question has more words.
   const single=qt.length===1&&slug.has(qt[0])&&slug.size<=3&&plain(q.query).split(/\s+/).length>=2;
   if((hit>=2&&share>=0.66)||single)cands.push({url:p.url,query:q,score:share*Math.log10(10+q.impressions)})}}
 cands.sort((a,b)=>b.score-a.score||b.query.impressions-a.query.impressions);
 for(const c of cands){if(out.has(c.url)||used.has(plain(c.query.query)))continue;out.set(c.url,c.query);used.add(plain(c.query.query))}
 return out;
}

module.exports={readZip,parseExport,matchQueries,csvRows};
