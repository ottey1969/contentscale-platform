'use strict';
const {parse,serialize} = require('parse5');
const {fetchPublicGrowthHtml,validateUrl} = require('./growth-public-html-reader.cjs');
const {readLiveWordPressInventory} = require('./growth-wordpress-inventory.cjs');
const {inspectWordPressPublication} = require('./growth-wordpress-publication.cjs');
const {automaticSuggestions,outgoingSuggestions} = require('./growth-wordpress-links.cjs');

const PACKAGES = Object.freeze({
 basic:{pages:5,links:5},standard:{pages:15,links:12},premium:{pages:30,links:25}
});

function contentHtml(html) {
 const stack = [parse(html)];
 let main;
 while (stack.length) {
  const node = stack.pop();
  if (node.tagName === 'article') return serialize(node);
  if (node.tagName === 'main' && !main) main = node;
  for (const child of (node.childNodes || []).slice().reverse()) stack.push(child);
 }
 return main ? serialize(main) : html;
}

async function auditCustomerLinks({site,priority,tier,inventory=readLiveWordPressInventory,readHtml=fetchPublicGrowthHtml}) {
 const limits = Object.hasOwn(PACKAGES,tier) && PACKAGES[tier];
 if (!limits || typeof site !== 'string' || site.length>2048 || !Array.isArray(priority) || !priority.length ||
     priority.length>Math.min(5,limits.pages-1)) throw Error('WORDPRESS_CLIENT_AUDIT_INPUT');
 const origin = validateUrl(site).origin;
 const targets = priority.map(value=>{
  if (typeof value !== 'string' || value.length>2048) throw Error('WORDPRESS_CLIENT_AUDIT_INPUT');
  const candidate = validateUrl(value);
  if (candidate.origin !== origin) throw Error('WORDPRESS_CLIENT_AUDIT_SCOPE');
  return candidate.href;
 });
 const urls = new Set(targets);

 const exhausted = new Set();
 let collectionsRead = 0;
 let discoveryIncomplete = false;
 for (const page of [1,2]) {
  for (const kind of ['pages','posts']) {
   if (urls.size >= limits.pages) break;
   if (exhausted.has(kind)) continue;
   let collection;
   try { collection = await inventory({siteUrl:origin,kind,page}); }
   catch {
    exhausted.add(kind);
    discoveryIncomplete = true;
    continue;
   }
   collectionsRead++;
   if (!collection.may_have_next_page) exhausted.add(kind);
   for (const item of collection.items) {
    const url = validateUrl(item.url);
    if (url.origin !== origin) throw Error('WORDPRESS_CLIENT_AUDIT_SCOPE');
    urls.add(url.href);
    if (urls.size >= limits.pages) break;
   }
  }
 }
 if (!collectionsRead) throw Error('WORDPRESS_INVENTORY_READ_FAILED');
 const queue = [...urls];
 const pages = [];
 for (let i=0; i<queue.length; i+=5) {
  const observed = await Promise.all(queue.slice(i,i+5).map(async url=>{
   try {
    const result = await readHtml(url,{redirects:0,limit:1500000});
    if (result.status !== 200 || result.final_url !== url || result.truncated) return {url,status:'unavailable'};
    const rendered = contentHtml(result.html);
    const outgoing = inspectWordPressPublication(rendered,url).outgoing_internal_links;
    return {url,status:'checked',rendered,outgoing};
   } catch { return {url,status:'unavailable'}; }
  }));
  pages.push(...observed);
 }
 const checked = pages.filter(page=>page.status==='checked');
 const proposals = [];
 const candidates = [...new Set(targets)].map(target=>{
  if (!checked.some(page=>page.url===target)) return [];
  const sources = checked.filter(page=>page.url!==target && !page.outgoing.includes(target));
  return automaticSuggestions(sources,target,'',limits.links,{client:true});
 });
 // Interleave destination pages so the first supplied priority cannot fill the whole package.
 for (let rank=0; rank<limits.links && proposals.length<limits.links; rank++) {
  for (const group of candidates) {
   if (group[rank]) proposals.push(group[rank]);
   if (proposals.length===limits.links) break;
  }
 }
 // Outgoing (owner 2026-12-03): links from each priority page to other audited pages of the site, also within the package.
 const outgoingGroups = [...new Set(targets)].map(source=>{
  const page = checked.find(item=>item.url===source);
  return page ? outgoingSuggestions(page,checked.filter(item=>item.url!==source),limits.links,{client:true}) : [];
 });
 const outgoing_proposals = [];
 for (let rank=0; rank<limits.links && outgoing_proposals.length<limits.links; rank++) {
  for (const group of outgoingGroups) {
   if (group[rank]) outgoing_proposals.push(group[rank]);
   if (outgoing_proposals.length===limits.links) break;
  }
 }
 return {site:origin,tier,limits,discovery_incomplete:discoveryIncomplete,priority:[...new Set(targets)],proposals,outgoing_proposals,
  pages:pages.map(({rendered,...page})=>({
   ...page,incoming_from_audited_pages:checked.filter(source=>source.outgoing.includes(page.url)).map(source=>source.url)
  }))};
}
module.exports = {PACKAGES,auditCustomerLinks,contentHtml};
