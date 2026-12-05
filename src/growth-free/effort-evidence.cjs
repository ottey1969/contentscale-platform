'use strict';
// Evidence of effort (owner 2026-12-05: "total human effort / content effort — dan kunnen ze zien wie knipt en plakt").
// Google's quality raters judge the effort, originality and skill behind the main content, and the 2024 documentation
// leak names a contentEffort attribute. Nobody outside Google knows that score, so this module only COUNTS what is
// visible on the page: a named author, links to sources on other sites, own versus stock images, dates, interactive
// parts; and how much of the text stands word for word on a ranking page (sequences of 8 words). No score is invented.
const {parse}=require('parse5');
const {contentHtml}=require('../growth-wordpress-client-link-audit.cjs');

const COPY_THRESHOLD=0.3,SHINGLE=8,MIN_SHINGLES=30;
const STOCK=/(?:shutterstock|istockphoto|istock|gettyimages|unsplash|pexels|pixabay|adobestock|stock\.adobe|depositphotos|dreamstime|123rf|freepik)/i;

function walk(node,fn){fn(node);for(const c of node.childNodes||[])walk(c,fn)}
const attr=(n,k)=>((n.attrs||[]).find(a=>a.name===k)||{}).value;
const textOf=n=>n.nodeName==='#text'?n.value:(n.childNodes||[]).map(textOf).join(' ');

function jsonLd(doc){
 const out=[];
 walk(doc,n=>{if(n.tagName==='script'&&/ld\+json/i.test(attr(n,'type')||'')){try{const v=JSON.parse(textOf(n));(Array.isArray(v)?v:[v]).forEach(x=>{out.push(x);(x&&x['@graph']||[]).forEach(g=>out.push(g))})}catch{}}});
 return out;
}
function effortSignals(html,url){
 const raw=String(html||''),doc=parse(raw),main=parse(contentHtml(raw)),host=new URL(url).hostname.replace(/^www\./,'');
 const ld=jsonLd(doc);
 const authorOf=a=>Array.isArray(a)?authorOf(a[0]):a&&typeof a==='object'?a.name:a;
 let name=ld.map(x=>authorOf(x&&x.author)).find(x=>typeof x==='string'&&x.trim())||null;
 if(!name)walk(doc,n=>{if(!name&&n.tagName==='meta'&&attr(n,'name')==='author'&&(attr(n,'content')||'').trim())name=attr(n,'content').trim()});
 let byline=false;walk(main,n=>{if(/(^|\s)(author|byline)(\s|$|-)/i.test(attr(n,'class')||'')||attr(n,'rel')==='author'||attr(n,'itemprop')==='author')byline=true});
 const dateOf=k=>{const v=ld.map(x=>x&&x[k]).find(x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}/.test(x));return v?v.slice(0,10):null};
 let external=0;const images={own:0,stock:0};let interactive=0;
 walk(main,n=>{
  if(n.tagName==='a'){try{const h=new URL(attr(n,'href')||'',url);if(/^https?:$/.test(h.protocol)&&h.hostname.replace(/^www\./,'')!==host)external++}catch{}}
  if(n.tagName==='img'){const src=attr(n,'src')||attr(n,'data-src')||'';if(src)(STOCK.test(src)?images.stock++:images.own++)}
  if(n.tagName==='form')interactive++;
  else if(['input','select','textarea'].includes(n.tagName)&&!hasFormAncestor(n)&&!['hidden','submit','button'].includes((attr(n,'type')||'text').toLowerCase()))interactive++;
 });
 return {author:{found:!!(name||byline),name:name?String(name).slice(0,120):null},external_sources:external,images,
  dates:{published:dateOf('datePublished'),modified:dateOf('dateModified')},interactive};
}
function hasFormAncestor(n){for(let p=n.parentNode;p;p=p.parentNode)if(p.tagName==='form')return true;return false}

function words(text){return String(text||'').toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').match(/[\p{L}\p{N}]+/gu)||[]}
function shingles(text){const w=words(text),s=new Set();for(let i=0;i+SHINGLE<=w.length;i++)s.add(w.slice(i,i+SHINGLE).join(' '));return s}
// The share of the page's 8-word sequences that also appear on ONE ranking page (the highest share over all pages).
function copyOverlap(ownText,otherTexts){
 const own=shingles(ownText);
 if(own.size<MIN_SHINGLES||!otherTexts.length)return null;
 let max=0;
 for(const t of otherTexts){const other=shingles(t);let same=0;for(const s of own)if(other.has(s))same++;max=Math.max(max,same/own.size)}
 return {pages_compared:otherTexts.length,max_share:Math.round(max*1000)/1000,threshold:COPY_THRESHOLD};
}
module.exports={effortSignals,copyOverlap,COPY_THRESHOLD,STOCK};
