'use strict';

const {parseFragment} = require('parse5');
const {readLiveWordPressInventory} = require('./growth-wordpress-inventory.cjs');
const {inspectWordPressPublication} = require('./growth-wordpress-publication.cjs');

const NL_ORIGIN = 'https://nl.contentscale.site';

function placement(html, anchor) {
 let heading = '';
 const matches = [];
 const text = node => node.nodeName === '#text' ? node.value : (node.childNodes || []).map(text).join('');
 function visit(node) {
  if (/^h[1-6]$/.test(node.tagName || '')) heading = text(node).trim().slice(0,200);
  if (node.tagName === 'p' && node.childNodes.every(child => child.nodeName === '#text')) {
   const paragraph = text(node).trim();
   const index = paragraph.indexOf(anchor);
   if (index !== -1 && paragraph.length <= 600) {
    matches.push(paragraph.indexOf(anchor,index+1) === -1 ? {heading,paragraph} : null);
   }
  }
  for (const child of node.childNodes || []) visit(child);
 }
 visit(parseFragment(html));
 if (matches.length !== 1 || !matches[0]) throw Error('WORDPRESS_LINK_ANCHOR_NOT_UNIQUE');
 return matches[0];
}

async function readNlWordPressLinks({target,kind,page,source,anchor,fetchImpl,readPublication}) {
 const url = new URL(target);
 if (url.origin !== NL_ORIGIN || url.href !== target || url.username || url.password || url.hash) {
  throw Error('WORDPRESS_LINK_SCOPE');
 }
 const wantsProposal = source !== undefined || anchor !== undefined;
 if (wantsProposal && (typeof source !== 'string' || source === target || typeof anchor !== 'string' ||
     !anchor.trim() || anchor.length > 160)) throw Error('WORDPRESS_LINK_PROPOSAL_INVALID');
 const [publication, inventory] = await Promise.all([
  readPublication(target),
  readLiveWordPressInventory({siteUrl:NL_ORIGIN,kind,page,includeContent:true,fetchImpl})
 ]);
 if (publication.status !== 'observed') throw Error('WORDPRESS_LINK_TARGET_UNVERIFIED');
 const sources = inventory.items.filter(item=>item.url !== target);
 const incoming = sources.filter(item=>inspectWordPressPublication(item.rendered,item.url).outgoing_internal_links.includes(target))
  .map(item=>item.url);
 let proposal;
 if (wantsProposal) {
  const item = sources.find(item=>item.url === source);
  if (!item) throw Error('WORDPRESS_LINK_SOURCE_NOT_IN_BATCH');
  if (incoming.includes(source)) throw Error('WORDPRESS_LINK_ALREADY_LINKED');
  proposal = {source,target,anchor:anchor.trim(),...placement(item.rendered,anchor.trim())};
 }
 return {outgoing:publication.outgoing_internal_links,incoming,sources:sources.map(item=>item.url),
  checked:inventory.items.length,may_have_next_page:inventory.may_have_next_page,...(proposal ? {proposal} : {})};
}

module.exports = {NL_ORIGIN,readNlWordPressLinks};
