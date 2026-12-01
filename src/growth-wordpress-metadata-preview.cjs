'use strict';

const {createHash} = require('node:crypto');

const limits = Object.freeze({title:200, description:500, focus_keyword:200});

function parseMetadataProposal(body) {
 if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
 const keys = Object.keys(body);
 if (!keys.length || keys.some(key => !Object.hasOwn(limits,key))) return null;

 const proposal = {};
 for (const [key,max] of Object.entries(limits)) {
  if (!Object.hasOwn(body,key)) continue;
  const value = body[key];
  if (typeof value !== 'string' || value.length > max || /[<>\u0000-\u001f\u007f]/u.test(value) || !value.trim()) return null;
  proposal[key] = value.trim();
 }
 return proposal;
}

function buildMetadataPreview({proposal,audit,revision,clientId,pageId,profileId,sourceSha256}) {
 const changes = Object.fromEntries(Object.entries(proposal)
  .filter(([key,value]) => audit.rank_math[key] !== value)
  .map(([key,value]) => [key,{before:audit.rank_math[key],after:value}]));
 const evidence = {
  version:1, client_id:clientId, page_id:pageId, profile_id:profileId, source_sha256:sourceSha256,
  wordpress_revision:revision, stored_rank_math:audit.rank_math, changes
 };
 return {
  status:Object.keys(changes).length ? 'REVIEW_REQUIRED' : 'NO_CHANGE',
  wordpress_revision:revision, changes,
  review_sha256:createHash('sha256').update(JSON.stringify(evidence)).digest('hex')
 };
}

module.exports = {parseMetadataProposal,buildMetadataPreview};
