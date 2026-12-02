'use strict';

const {fetchGrowthWordPressJson} = require('./growth-wordpress-https.cjs');
const {inspectWordPressPublication} = require('./growth-wordpress-publication.cjs');
const LIMIT = 25;

function summarizeWordPressInventory(rows, target) {
 const origin = new URL(target).origin;
 const pages = [];
 const incoming_internal_links = [];
 let snapshotsChecked = 0;

 for (const row of rows.slice(0,LIMIT)) {
  const postId = Number(row.wordpress_post_id);
  if (!row.eligible || row.url !== row.wordpress_url || !Number.isSafeInteger(postId) || postId <= 0) continue;
  if (!row.url.startsWith(origin+'/')) continue;
  pages.push({url:row.url,post_id:postId});
  if (row.url === target || !row.html_content) continue;
  snapshotsChecked++;
  const publication = inspectWordPressPublication(row.html_content,row.url);
  if (publication.outgoing_internal_links.includes(target)) incoming_internal_links.push(row.url);
 }

 return {pages,incoming_internal_links,snapshots_checked:snapshotsChecked,limit_reached:rows.length>LIMIT,
  scope:'reviewed_tracker_mappings',links_source:'saved_tracker_snapshots'};
}

async function readWordPressInventory(pool, {clientId,profileId,url}) {
 const origin = new URL(url).origin;
 const result = await pool.query(`
  SELECT p.url, m.wordpress_url, m.wordpress_post_id,
         CASE WHEN octet_length(p.html_content) <= 150000 THEN p.html_content END AS html_content,
         TRUE AS eligible
  FROM tracker_pages p
  JOIN growth_wordpress_page_mapping m ON m.tracker_client_id = p.tracker_client_id AND m.tracker_page_id = p.id
  WHERE p.tracker_client_id = $1 AND p.profile_id = $2 AND starts_with(p.url,$3)
    AND m.wordpress_url = p.url AND m.reviewed_by IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM tracker_case_studies cs WHERE cs.tracker_client_id = p.tracker_client_id
      AND cs.tracker_page_id = p.id AND cs.status = 'active')
    AND NOT EXISTS (SELECT 1 FROM tracker_pages other WHERE other.url = p.url AND other.id <> p.id)
  ORDER BY p.id
  LIMIT $4
 `,[clientId,profileId,origin+'/',LIMIT+1]);
 return summarizeWordPressInventory(result.rows,url);
}

async function readLiveWordPressInventory({siteUrl,kind,page,includeContent = false,fetchImpl = fetchGrowthWordPressJson}) {
 if (!['posts','pages'].includes(kind) || !Number.isSafeInteger(page) || page < 1 || page > 1000) {
  throw Error('WORDPRESS_INVENTORY_REQUEST_INVALID');
 }
 const origin = new URL(siteUrl).origin;
 const params = new URLSearchParams({
  status:'publish',per_page:String(LIMIT),page:String(page),orderby:'id',order:'asc',_fields:includeContent ? 'id,link,type,status,content.rendered' : 'id,link,type,status'
 });
 const response = await fetchImpl(origin+'/wp-json/wp/v2/'+kind+'?'+params,{headers:{Accept:'application/json'},...(includeContent ? {limit:1500000} : {})});
 if (!response.ok) throw Error('WORDPRESS_INVENTORY_READ_FAILED');
 const payload = await response.json();
 if (!Array.isArray(payload) || payload.length > LIMIT) throw Error('WORDPRESS_INVENTORY_RESPONSE_INVALID');
 const type = kind === 'posts' ? 'post' : 'page';
 const ids = new Set();
 const items = payload.map(post => {
  if (!Number.isSafeInteger(post?.id) || post.id <= 0 || ids.has(post.id) ||
      post.type !== type || post.status !== 'publish' || typeof post.link !== 'string') {
   throw Error('WORDPRESS_INVENTORY_RESPONSE_INVALID');
  }
  const url = new URL(post.link);
  if (url.origin !== origin || url.username || url.password || url.hash) throw Error('WORDPRESS_INVENTORY_RESPONSE_INVALID');
  ids.add(post.id);
  const rendered = post.content?.rendered;
  if (includeContent && typeof rendered !== 'string') throw Error('WORDPRESS_INVENTORY_RESPONSE_INVALID');
  return {id:post.id,url:url.href,type,status:'publish',...(includeContent ? {rendered} : {})};
 });
 return {items,page,page_size:LIMIT,may_have_next_page:items.length===LIMIT,scope:'public_wordpress_collection'};
}

module.exports = {readWordPressInventory,summarizeWordPressInventory,readLiveWordPressInventory};
