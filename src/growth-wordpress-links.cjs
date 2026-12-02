'use strict';

const {createHash,createHmac} = require('node:crypto');
const {parseFragment} = require('parse5');
const {readLiveWordPressInventory} = require('./growth-wordpress-inventory.cjs');
const {fingerprintWordPressRevision} = require('./growth-wordpress-revision.cjs');
const {inspectWordPressPublication} = require('./growth-wordpress-publication.cjs');

const NL_ORIGIN = 'https://nl.contentscale.site';

const STOP_WORDS = new Set('aan als bij dat de den der deze die dit door een en er gaat het hoe hun in is je jouw met naar nog of om ons ook op over te tot uit van voor wat we wel wordt zijn zo'.split(' '));
const CONNECTORS = new Set(['de','deze','een','en','het','in','met','of','op','over','te','van','voor','zonder']);

function paragraphs(html) {
 let heading = '';
 const result = [];
 const text = node => node.nodeName === '#text' ? node.value : (node.childNodes || []).map(text).join('');
 function visit(node) {
  if (/^h[1-6]$/.test(node.tagName || '')) heading = text(node).trim().slice(0,200);
  if (node.tagName === 'p' && node.childNodes.every(child => child.nodeName === '#text')) {
   const paragraph = text(node).trim();
   if (paragraph.length <= 600) result.push({heading,paragraph});
  }
  for (const child of node.childNodes || []) visit(child);
 }
 visit(parseFragment(html));
 return result;
}

function placement(sections, anchor) {
 const matches = sections.filter(({paragraph})=>paragraph.includes(anchor));
 if (matches.length !== 1 || matches[0].paragraph.split(anchor).length !== 2) {
  throw Error('WORDPRESS_LINK_ANCHOR_NOT_UNIQUE');
 }
 return matches[0];
}

function automaticSuggestions(sources, target, query, limit) {
 const slug = new URL(target).pathname.split('/').filter(Boolean).at(-1) || '';
 const topic = new Set(((typeof query === 'string' && query.trim()) || slug)
  .toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter(word=>word.length >= 2 && !STOP_WORDS.has(word)) || []);
 const aiOverview = /(?:^|-)ai-(?:overview|overzicht)(?:-|$)/i.test(slug);
 if (aiOverview) {
  topic.add('ai');
  topic.add('overview');
  topic.delete('overzicht');
  topic.delete('overzichten');
  topic.delete('overviews');
 }
 const topicWord = value => {
  const word = value.toLowerCase();
  return aiOverview && ['overzicht','overzichten','overviews'].includes(word) ? 'overview' : word;
 };
 if (topic.size < 2) return [];
 const ranked = [];
 for (const item of sources) {
  const sections = paragraphs(item.rendered);
  const candidates = new Map();
  for (const {paragraph} of sections) {
   for (const phrase of paragraph.matchAll(/[\p{L}\p{N}]+(?:[ \t-]+[\p{L}\p{N}]+)*/gu)) {
    const words = [...phrase[0].matchAll(/[\p{L}\p{N}]+/gu)];
    for (const [start,first] of words.entries()) {
     const firstWord = topicWord(first[0]);
     if (!topic.has(firstWord)) continue;
     const covered = new Set([firstWord]);
     for (const last of words.slice(start+1,start+5)) {
      const word = topicWord(last[0]);
      if (CONNECTORS.has(word)) continue;
      if (!topic.has(word)) break;
      covered.add(word);
      if (covered.size < 2) continue;
      const anchor = phrase[0].slice(first.index,last.index+last[0].length);
      if (anchor.length <= 160) candidates.set(anchor,covered.size);
     }
    }
   }
  }
  const best = [...candidates].sort(([a,x],[b,y])=>y-x || a.length-b.length)
   .find(([anchor])=>sections.reduce((count,{paragraph})=>count+paragraph.split(anchor).length-1,0) === 1);
  if (!best) continue;
  const [anchor,score] = best;
  ranked.push({score,proposal:{source:item.url,target,anchor,...placement(sections,anchor)}});
 }
 return ranked.sort((a,b)=>b.score-a.score).slice(0,limit).map(({proposal})=>proposal);
}

function fingerprintLinkReview(kind, postId, proposal, rendered) {
 return createHash('sha256').update(JSON.stringify([kind,postId,proposal,rendered])).digest('hex');
}

async function readNlWordPressLinks({target,query,kind,page,source,anchor,suggestionLimit = 3,fetchImpl,readPublication}) {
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
 let review_sha256;
 let source_post_id;
 if (wantsProposal) {
  const item = sources.find(item=>item.url === source);
  if (!item) throw Error('WORDPRESS_LINK_SOURCE_NOT_IN_BATCH');
  if (incoming.includes(source)) throw Error('WORDPRESS_LINK_ALREADY_LINKED');
  proposal = {source,target,anchor:anchor.trim(),...placement(paragraphs(item.rendered),anchor.trim())};
  source_post_id = item.id;
  review_sha256 = fingerprintLinkReview(kind,source_post_id,proposal,item.rendered);
 }
 return {outgoing:publication.outgoing_internal_links,incoming,sources:sources.map(item=>item.url),
  checked:inventory.items.length,may_have_next_page:inventory.may_have_next_page,...(proposal ? {proposal,review_sha256,source_post_id} : {suggestions:automaticSuggestions(sources.filter(item=>!incoming.includes(item.url)),target,query,suggestionLimit === 5 ? 5 : 3)})};
}

function prepareNlWordPressLink(post, proposal) {
 const source = new URL(proposal.source);
 const target = new URL(proposal.target);
 if (source.origin !== NL_ORIGIN || target.origin !== NL_ORIGIN || source.href === target.href ||
     target.username || target.password || target.hash || target.href !== proposal.target) throw Error('WORDPRESS_LINK_SCOPE');
 const revision = fingerprintWordPressRevision(post,proposal.source);
 if (!revision.valid || !['page','post'].includes(post.type) || revision.status !== 'publish' ||
     /elementor/i.test(post.template || '')) throw Error('WORDPRESS_LINK_RAW_UNSUPPORTED');
 const raw = post.content.raw;
 if (Buffer.byteLength(raw) > 512 * 1024) throw Error('WORDPRESS_LINK_RAW_UNSUPPORTED');
 if (inspectWordPressPublication(raw,proposal.source).outgoing_internal_links.includes(proposal.target)) {
  throw Error('WORDPRESS_LINK_ALREADY_LINKED');
 }
 // WordPress can render an in-word straight apostrophe as a curly apostrophe.
 const comparableText = value=>value.trim().replace(/(\p{L})’(?=\p{L})/gu,"$1'");
 const reviewedParagraph = comparableText(proposal.paragraph);
 const fragment = parseFragment(raw,{sourceCodeLocationInfo:true});
 const containers = new Set(['article','aside','div','footer','header','main','section']);
 const nodes = [...fragment.childNodes];
 const matches = [];
 while (nodes.length) {
  const node = nodes.pop();
  if (containers.has(node.tagName)) nodes.push(...node.childNodes);
  if (node.tagName === 'p' && node.childNodes.length === 1 &&
      node.childNodes[0].nodeName === '#text' && comparableText(node.childNodes[0].value) === reviewedParagraph) {
   matches.push(node);
  }
 }
 if (matches.length !== 1 || !proposal.anchor || /[\[\]]/.test(proposal.paragraph)) {
  throw Error('WORDPRESS_LINK_RAW_PLACEMENT');
 }
 const {startTag,endTag} = matches[0].sourceCodeLocation;
 if (!endTag) throw Error('WORDPRESS_LINK_RAW_PLACEMENT');
 if (raw.includes('<!-- wp:')) {
  const markers = /<!--\s*\/?wp:[\s\S]*?-->/g;
  const previous = [...raw.slice(0,startTag.startOffset).matchAll(markers)].at(-1)?.[0];
  const next = raw.slice(endTag.endOffset).match(markers)?.[0];
  const customHtml = previous === '<!-- wp:html -->' && next === '<!-- /wp:html -->';
  const standardParagraph = /<!-- wp:paragraph -->\s*$/.test(raw.slice(0,startTag.startOffset)) &&
   /^\s*<!-- \/wp:paragraph -->/.test(raw.slice(endTag.endOffset));
  if (!customHtml && !standardParagraph) throw Error('WORDPRESS_LINK_RAW_PLACEMENT');
 }

 const paragraph = raw.slice(startTag.endOffset,endTag.startOffset);
 const escape = value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const anchor = escape(proposal.anchor);
 if (paragraph.split(anchor).length !== 2 || proposal.paragraph.split(proposal.anchor).length !== 2) {
  throw Error('WORDPRESS_LINK_RAW_PLACEMENT');
 }
 const href = escape(proposal.target).replaceAll('"','&quot;');
 const replaced = paragraph.replace(anchor,()=>'<a href="'+href+'">'+anchor+'</a>');
 const children = parseFragment(replaced).childNodes;
 const link = children.find(node=>node.tagName === 'a');
 const linkText = link?.childNodes.map(node=>node.value).join('');
 if (linkText !== proposal.anchor ||
     comparableText(children.map(node=>node === link ? linkText : node.value).join('')) !== reviewedParagraph) {
  throw Error('WORDPRESS_LINK_RAW_PLACEMENT');
 }
 const updated_raw = raw.slice(0,startTag.endOffset)+replaced+raw.slice(endTag.startOffset);
 const offset = Buffer.byteLength(raw.slice(0,startTag.endOffset)+paragraph.slice(0,paragraph.indexOf(anchor)));
 return {backup:{revision,raw},updated_raw,offset,anchor_html:anchor};
}

async function dispatchNlWordPressLink({connection,proof,operation,modifiedGmt}, env = process.env) {
 const secret = env.WP_CONNECT_STAGING_METADATA_SECRET;
 if (env.WP_CONNECT_ENABLE_NL_LINK_WRITES !== 'true' || connection.siteUrl !== NL_ORIGIN+'/' ||
     typeof secret !== 'string' || Buffer.byteLength(secret) < 32 || !['apply','rollback'].includes(operation)) {
  throw Error('WORDPRESS_LINK_WRITE_DISABLED');
 }
 const {revision,raw} = proof.backup;
 const plan = prepareNlWordPressLink({
  id:revision.post_id,link:revision.url,type:'page',status:revision.status,modified_gmt:revision.modified_gmt,content:{raw}
 },proof.proposal);
 const updatedHash = createHash('sha256').update(plan.updated_raw).digest('hex');
 if (plan.backup.revision.raw_sha256 !== revision.raw_sha256 || updatedHash !== proof.updated_sha256) {
  throw Error('WORDPRESS_LINK_BACKUP_INVALID');
 }
 const id = revision.post_id;
 const body = JSON.stringify({
  source:revision.url,target:proof.proposal.target,modified_gmt:modifiedGmt,review_sha256:proof.review_sha256,
  before_sha256:revision.raw_sha256,after_sha256:updatedHash,offset:plan.offset,anchor_html:plan.anchor_html
 });
 const timestamp = String(Math.floor(Date.now()/1000));
 const signature = createHmac('sha256',secret).update(['nl-link',timestamp,operation,id,body].join('\n')).digest('hex');
 const fetchJson = connection.fetchImpl || require('./growth-wordpress-https.cjs').fetchGrowthWordPressJson;
 const response = await fetchJson(NL_ORIGIN+'/wp-json/contentscale-connect/v1/nl-link-'+operation+'/'+id,{
  method:'POST',body,headers:{
   'Content-Type':'application/json',Accept:'application/json',
   Authorization:'Basic '+Buffer.from(connection.username+':'+connection.applicationPassword).toString('base64'),
   'X-ContentScale-Timestamp':timestamp,'X-ContentScale-Signature':signature
  }
 });
 if (response.status === 409) throw Error('WORDPRESS_LINK_REVISION_CONFLICT');
 if (!response.ok || response.status !== 201) throw Error('WORDPRESS_LINK_WRITE_UNVERIFIED');
 const result = await response.json();
 const status = operation === 'apply' ? 'APPLIED' : 'ROLLED_BACK';
 const raw_sha256 = operation === 'apply' ? updatedHash : revision.raw_sha256;
 if (result?.status !== status || result.post_id !== id || result.raw_sha256 !== raw_sha256 ||
     !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(result.modified_gmt)) {
  throw Error('WORDPRESS_LINK_WRITE_UNVERIFIED');
 }
 return {status,post_id:id,raw_sha256,modified_gmt:result.modified_gmt};
}

module.exports = {automaticSuggestions,NL_ORIGIN,readNlWordPressLinks,prepareNlWordPressLink,fingerprintLinkReview,dispatchNlWordPressLink};
