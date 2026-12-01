'use strict';

const {fetchPublicGrowthHtml} = require('./growth-public-html-reader.cjs');

function inspectWordPressPublication(html, url) {
 const {parse} = require('parse5');
 const origin = new URL(url).origin;
 const canonical = [];
 const hreflang = [];
 const social = {};
 const links = new Set();
 const stack = [parse(html)];

 while (stack.length) {
  const node = stack.pop();
  if (node.childNodes) {
   for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]);
  }
  if (!['a','link','meta'].includes(node.tagName)) continue;
  const attrs = Object.fromEntries(node.attrs.map(({name,value}) => [name,value]));
  if (node.tagName !== 'a' && node.parentNode?.tagName !== 'head') continue;
  if (node.tagName === 'meta') {
   const field = (attrs.property || attrs.name || '').toLowerCase();
   if (/^(og|twitter):[a-z0-9:_-]+$/.test(field) && attrs.content !== undefined) {
    (social[field] ??= []).push(attrs.content);
   }
   continue;
  }
  if (!attrs.href?.trim()) continue;
  let target;
  try { target = new URL(attrs.href,url); } catch { continue; }
  if (!['https:','http:'].includes(target.protocol) || target.username || target.password) continue;

  if (node.tagName === 'link') {
   const rel = (attrs.rel || '').toLowerCase().split(/\s+/);
   if (rel.includes('canonical')) canonical.push(target.href);
   if (rel.includes('alternate') && attrs.hreflang?.trim()) {
    hreflang.push({language:attrs.hreflang.trim().toLowerCase(),url:target.href});
   }
  } else if (target.origin === origin) {
   target.hash = '';
   if (target.href !== url) links.add(target.href);
  }
 }

 return {
  canonical, canonical_matches:canonical.length === 1 && canonical[0] === url,
  hreflang, social, outgoing_internal_links:[...links]
 };
}

async function readWordPressPublication(url, readHtml = fetchPublicGrowthHtml) {
 try {
  const page = await readHtml(url, {redirects:0, limit:1500000});
  if (page.final_url !== url || page.status !== 200 || page.truncated) return {status:'unverified'};
  return {status:'observed', ...inspectWordPressPublication(page.html,url)};
 } catch {
  return {status:'unverified'};
 }
}

module.exports = {inspectWordPressPublication,readWordPressPublication};
