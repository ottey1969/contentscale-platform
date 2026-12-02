'use strict';

const {createHash,createHmac} = require('node:crypto');

async function hasWordPressApproval(pool,{source,key,snapshot,report}) {
 const serialized = JSON.stringify(report);
 const isGrowth = source.kind === 'free-growth';
 const {rows} = isGrowth
  ? await pool.query(`SELECT TRUE AS approved FROM growth_free_checks
    WHERE id=$1 AND status='DONE' AND url=$2 AND access_key=$3 AND EXISTS (
     SELECT 1 FROM jsonb_array_elements(COALESCE(publication_history,'[]'::jsonb)) entry
     WHERE entry->'report'->'wp_connect' IS NOT NULL AND entry->'report'=$4::jsonb
    )`,[source.id,source.report_url || report.url,key,serialized])
  : await pool.query(`SELECT TRUE AS approved FROM prewrite_briefs
    WHERE id=$1 AND client_id IS NULL AND status IN ('open','approved')
     AND public_access_hash=$2 AND brief_json=$3::jsonb AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(implementation_reports,'[]'::jsonb)) entry
      WHERE entry->'report'->'wp_connect' IS NOT NULL AND entry->'report'=$4::jsonb
     )`,[source.id,createHash('sha256').update(key).digest('hex'),JSON.stringify(snapshot),serialized]);
 return rows[0]?.approved === true;
}

async function findAppliedStagingReport(pool,{source,key,snapshot,url,profileId,adminId,reviewHash}) {
 const isGrowth = source.kind === 'free-growth';
 const sourceQuery = isGrowth
  ? `SELECT publication_history AS history FROM growth_free_checks WHERE id=$1 AND url=$2 AND access_key=$3 AND status='DONE'`
  : `SELECT implementation_reports AS history FROM prewrite_briefs WHERE id=$1 AND brief_json=$2::jsonb
     AND public_access_hash=$3 AND client_id IS NULL AND status IN ('open','approved')`;
 const sourceParams = isGrowth ? [source.id,source.report_url || url,key]
  : [source.id,JSON.stringify(snapshot),createHash('sha256').update(key).digest('hex')];
 const {rows} = await pool.query(`SELECT entry->'report' AS report FROM (${sourceQuery}) source_row
   CROSS JOIN LATERAL jsonb_array_elements(COALESCE(source_row.history,'[]'::jsonb)) entry
   WHERE entry->'report'->>'url'=$4 AND entry->'report'->'wp_connect'->>'review_sha256'=$5
     AND entry->'report'->'wp_connect'->>'profile_id'=$6 AND entry->'report'->'wp_connect'->>'approved_by'=$7
     AND entry->'report'->'wp_connect'->>'status'='STAGING_APPLIED' LIMIT 1`,
  [...sourceParams,url,reviewHash,String(profileId),String(adminId)]);
 return rows[0]?.report || null;
}

function buildStagingExecutionPlan(report) {
 const {backup,changes,review_sha256} = report.wp_connect;
 return {
  status:'READY_FOR_STAGING_REVIEW',review_sha256,revision:backup.revision,
  fields:Object.fromEntries(Object.entries(changes).map(([field,change])=>{
   const state = backup.rank_math_storage[field];
   const expected = state === 'absent' ? {state} : {state,value:backup.rank_math[field]};
   return [field,{expected,proposed:change.after}];
  }))
 };
}

const TEST_ORIGIN = 'https://nl.contentscale.site';
function isConfiguredTestDraft(origin,postId,env = process.env) {
 return origin === TEST_ORIGIN && Number.isSafeInteger(postId) && postId > 0 &&
  env.WP_CONNECT_TEST_DRAFT_ID === String(postId);
}

function createStagingDispatch(connection, plan, env = process.env, operation = 'apply') {
 if (!['apply','rollback'].includes(operation)) throw Error('WORDPRESS_STAGING_DISABLED');
 const origin = new URL(connection.siteUrl).origin;
 const secret = env.WP_CONNECT_STAGING_METADATA_SECRET;
 const allowed = origin === TEST_ORIGIN
  ? isConfiguredTestDraft(origin,plan.revision.post_id,env) && plan.revision.status === 'draft'
  : origin.startsWith('https://') && env.WP_CONNECT_STAGING_ORIGIN === origin;
 if (!allowed ||
     typeof secret !== 'string' || Buffer.byteLength(secret) < 32) {
  throw Error('WORDPRESS_STAGING_DISABLED');
 }
 const fields = Object.entries(plan.fields);
 if (!['draft','publish'].includes(plan.revision.status) || fields.length !== 1 || fields[0][1].expected.state !== 'present' ||
     !fields[0][1].expected.value || fields[0][1].expected.value === '0' || fields[0][1].proposed === '0') {
  throw Error('WORDPRESS_STAGING_FIELD_UNSUPPORTED');
 }
 const [field] = fields[0];
 const status = operation === 'rollback' ? 'ROLLED_BACK' : 'APPLIED';
 const body = JSON.stringify(plan);
 const postId = plan.revision.post_id;
 const fetchJson = connection.fetchImpl || require('./growth-wordpress-https.cjs').fetchGrowthWordPressJson;
 return async () => {
  const timestamp = String(Math.floor(Date.now()/1000));
  const signature = createHmac('sha256',secret).update(timestamp+'\n'+operation+'\n'+postId+'\n'+body).digest('hex');
  const response = await fetchJson(origin+'/wp-json/contentscale-connect/v1/staging-'+operation+'/'+postId,{
   method:'POST', body, headers:{
    Accept:'application/json','Content-Type':'application/json',
    Authorization:'Basic '+Buffer.from(connection.username+':'+connection.applicationPassword).toString('base64'),
    'X-ContentScale-Timestamp':timestamp,'X-ContentScale-Signature':signature
   }
  });
  if (!response.ok || response.status !== 201) throw Error('WORDPRESS_STAGING_WRITE_UNVERIFIED');
  const result = await response.json();
  if (result?.status !== status || result.post_id !== postId || result.field !== field) {
   throw Error('WORDPRESS_STAGING_WRITE_UNVERIFIED');
  }
  return {status,post_id:postId,field};
 };
}

module.exports = {hasWordPressApproval,findAppliedStagingReport,buildStagingExecutionPlan,createStagingDispatch,isConfiguredTestDraft};
