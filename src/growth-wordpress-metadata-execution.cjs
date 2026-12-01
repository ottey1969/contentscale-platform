'use strict';

const {createHash} = require('node:crypto');

async function hasWordPressApproval(pool,{source,key,snapshot,report}) {
 const serialized = JSON.stringify(report);
 const isGrowth = source.kind === 'free-growth';
 const {rows} = isGrowth
  ? await pool.query(`SELECT TRUE AS approved FROM growth_free_checks
    WHERE id=$1 AND status='DONE' AND url=$2 AND access_key=$3 AND EXISTS (
     SELECT 1 FROM jsonb_array_elements(COALESCE(publication_history,'[]'::jsonb)) entry
     WHERE entry->'report'->'wp_connect' IS NOT NULL AND entry->'report'=$4::jsonb
    )`,[source.id,report.url,key,serialized])
  : await pool.query(`SELECT TRUE AS approved FROM prewrite_briefs
    WHERE id=$1 AND client_id IS NULL AND status IN ('open','approved')
     AND public_access_hash=$2 AND brief_json=$3::jsonb AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(COALESCE(implementation_reports,'[]'::jsonb)) entry
      WHERE entry->'report'->'wp_connect' IS NOT NULL AND entry->'report'=$4::jsonb
     )`,[source.id,createHash('sha256').update(key).digest('hex'),JSON.stringify(snapshot),serialized]);
 return rows[0]?.approved === true;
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

module.exports = {hasWordPressApproval,buildStagingExecutionPlan};
