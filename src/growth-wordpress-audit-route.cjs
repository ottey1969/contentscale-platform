'use strict';
const {wordpressCredentialStore}=require('./growth-wordpress-credentials.cjs');

const {hasWordPressApproval,findAppliedStagingReport,buildStagingExecutionPlan,createStagingDispatch,isConfiguredTestDraft} = require('./growth-wordpress-metadata-execution.cjs');
const {parseMetadataProposal,buildMetadataPreview} = require('./growth-wordpress-metadata-preview.cjs');
const {createHash} = require('node:crypto');
const {createGrowthWordPressEditReader} = require('./growth-wordpress-edit-reader.cjs');
const {fingerprintWordPressRevision} = require('./growth-wordpress-revision.cjs');
const {readWordPressInventory,readLiveWordPressInventory} = require('./growth-wordpress-inventory.cjs');
const {readWordPressPublication} = require('./growth-wordpress-publication.cjs');
const {createWordPressSeoAuditReader} = require('./wp-connect-audit.cjs');

function registerGrowthWordPressAuditRoute({app, pool, verifyGrowthAdmin, fetchImpl, readPublication = readWordPressPublication}) {
 const handleRead = mode => async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const deny = (status, issue) => res.status(status).json({success:false, issues:[issue], publication_allowed:false});
  if (req.engineUser?.isAdmin !== true || !req.engineUser.adminId) return deny(403, 'VERIFIED_ADMIN_REQUIRED');

  const stagingRollback = mode === 'metadata-staging-rollback';
  const stagingWrite = mode === 'metadata-staging-apply' || stagingRollback;
  const executionCheck = mode === 'metadata-execution-check' || stagingWrite;
  const approvalMode = mode === 'metadata-approve' || executionCheck;
  const previewMode = mode === 'metadata-preview' || approvalMode;
  const clientId = Number(req.params.clientId);
  const pageId = Number(req.params.pageId);
  const profileId = Number(req.params.profileId);
  const postId = Number(req.params.postId);
  const ids = previewMode ? [profileId,postId] : [clientId,pageId];
  if (!ids.every(id => Number.isSafeInteger(id) && id > 0)) return deny(400,previewMode ? 'WORDPRESS_IDENTITY_REQUIRED' : 'VALID_PAGE_AND_CLIENT_REQUIRED');

  const {url:previewUrl,source,...input} = req.body || {};
  const fields = {...input};
  const reviewHash = approvalMode ? fields.review_sha256 : undefined;
  if (approvalMode) {
   delete fields.review_sha256;
   if (!source || typeof reviewHash !== 'string' || !/^[a-f0-9]{64}$/.test(reviewHash)) {
    return deny(400,'WORDPRESS_APPROVAL_REQUIRES_REVIEW');
   }
  }
  let proposal = previewMode ? parseMetadataProposal(fields) : null;
  let provenance;
  let sourceKey;
  let briefSnapshot;
  let testDraft = false;
  if (previewMode) {
   if ((!proposal && source?.kind !== 'free-prewrite') || typeof previewUrl !== 'string' || previewUrl.length > 2048) {
    return deny(400,'WORDPRESS_METADATA_PROPOSAL_INVALID');
   }
   let target;
   try { target = new URL(previewUrl); } catch { return deny(400,'WORDPRESS_METADATA_PROPOSAL_INVALID'); }
   if (target.protocol !== 'https:' || target.href !== previewUrl || target.username || target.password || target.hash) {
    return deny(400,'WORDPRESS_METADATA_PROPOSAL_INVALID');
   }
   testDraft = source?.kind === 'test-draft';
   if (testDraft && !isConfiguredTestDraft(target.origin,postId)) {
    return deny(409,'WORDPRESS_TEST_DRAFT_NOT_CONFIGURED');
   }
   const hostname = target.hostname.replace(/\.$/,'');
   if (hostname === 'perfectroofingteam.com' || hostname.endsWith('.perfectroofingteam.com')) {
    return deny(409,'WORDPRESS_BASELINE_LOCK');
   }
  }

  if (previewMode && source !== undefined) {
   const token = /^Bearer ([A-Za-z0-9_-]{24,64})$/.exec(req.headers?.authorization || '')?.[1];
   if (!token || !source || !['free-prewrite','free-growth','test-draft'].includes(source.kind)) {
    return deny(400,'WORDPRESS_PROPOSAL_SOURCE_INVALID');
   }
   sourceKey = token;
   try {
    if (source.kind === 'free-prewrite') {
     if (Object.keys(fields).length) return deny(400,'WORDPRESS_PROPOSAL_SOURCE_INVALID');
     const brief = await require('./free-prewrite.cjs').metadataForWordPressPreview(pool,token,previewUrl);
     if (!brief) return deny(404,'WORDPRESS_PROPOSAL_SOURCE_NOT_FOUND');
     proposal = parseMetadataProposal(brief.fields);
     provenance = {kind:source.kind,id:brief.id};
     briefSnapshot = brief.snapshot;
    } else {
     if (typeof source.public_id !== 'string' || !/^[A-Za-z0-9_-]{12}$/.test(source.public_id) || token.length !== 24) {
      return deny(400,'WORDPRESS_PROPOSAL_SOURCE_INVALID');
     }
     const check = await require('./growth-free/store.cjs').getCheck(pool,source.public_id,token);
     if (!check || check.status !== 'DONE' || (testDraft
      ? check.url !== source.report_url || new URL(check.url).origin !== new URL(previewUrl).origin || check.url === previewUrl
      : check.url !== previewUrl)) {
      return deny(404,'WORDPRESS_PROPOSAL_SOURCE_NOT_FOUND');
     }
     provenance = {kind:'free-growth',id:check.id,...(testDraft ? {test_draft:true,report_url:check.url} : {})};
    }
   } catch {
    return deny(503,'WORDPRESS_PROPOSAL_SOURCE_UNAVAILABLE');
   }
   if (!proposal) return deny(409,'WORDPRESS_METADATA_PROPOSAL_INVALID');
  }

  const kind = req.query?.kind ?? 'pages';
  const cursor = req.query?.page ?? '1';
  if (mode === 'live-inventory' && (!['posts','pages'].includes(kind) ||
      typeof cursor !== 'string' || !/^[1-9]\d{0,3}$/.test(cursor) || Number(cursor) > 1000)) {
   return deny(400,'WORDPRESS_INVENTORY_REQUEST_INVALID');
  }

  let page;
  try {
   const match = previewMode
    ? await pool.query('SELECT cp.wp_url,cp.wp_user,cp.wp_app_password FROM content_profiles cp WHERE cp.id=$1',[profileId])
    : await pool.query(`
    SELECT p.url, p.profile_id, p.html_content, m.wordpress_url, m.wordpress_post_id, m.source_sha256,
           cp.wp_url, cp.wp_user, cp.wp_app_password,
           EXISTS (SELECT 1 FROM tracker_case_studies cs WHERE cs.tracker_client_id = p.tracker_client_id
            AND cs.tracker_page_id = p.id AND cs.status = 'active') AS locked,
           EXISTS (SELECT 1 FROM tracker_pages other WHERE other.url = p.url AND other.id <> p.id) AS duplicate
    FROM tracker_pages p
    JOIN tracker_clients c ON c.id = p.tracker_client_id AND c.status IS DISTINCT FROM 'deleted'
    JOIN content_profiles cp ON cp.id = p.profile_id
    JOIN growth_wordpress_page_mapping m ON m.tracker_client_id = p.tracker_client_id AND m.tracker_page_id = p.id
    WHERE p.tracker_client_id = $1 AND p.id = $2 AND m.reviewed_by IS NOT NULL
   `, [clientId,pageId]);
   page = match.rows.length === 1 ? match.rows[0] : null;
  } catch {
   return deny(503, 'WORDPRESS_MAPPING_CHECK_UNAVAILABLE');
  }

  if (previewMode && !page?.wp_app_password) return deny(409,'WORDPRESS_PROFILE_CONNECTION_REQUIRED');
  if (!previewMode && (!page || page.duplicate || page.wordpress_url !== page.url)) return deny(409, 'REVIEWED_WORDPRESS_MAPPING_REQUIRED');
  if (!previewMode && page.locked) return deny(409, 'CASE_STUDY_LOCK');
  if (!previewMode && (typeof page.html_content !== 'string' ||
      createHash('sha256').update(page.html_content).digest('hex') !== page.source_sha256)) {
   return deny(409, 'TRACKER_SOURCE_CHANGED_REVIEW_REQUIRED');
  }

  try {
   const connection = {
    siteUrl:page.wp_url, username:page.wp_user,
    applicationPassword:wordpressCredentialStore().open(page.wp_app_password,page), fetchImpl
   };
   const identity = previewMode ? {postId,url:previewUrl} : {postId:Number(page.wordpress_post_id), url:page.url};
   if (previewMode && new URL(identity.url).origin !== new URL(page.wp_url).origin) {
    return deny(409,'WORDPRESS_PROFILE_DOMAIN_MISMATCH');
   }
   if (mode === 'content' || previewMode) {
    const post = await createGrowthWordPressEditReader(connection)(identity);
    const revision = fingerprintWordPressRevision(post,identity.url);
    if (testDraft && (post.type !== 'page' || revision.status !== 'draft')) return deny(409,'WORDPRESS_TEST_DRAFT_REQUIRED');
    if (!revision.valid || !['page','post'].includes(post.type)) return deny(409,'WORDPRESS_REVISION_NOT_VERIFIED');
    if (!proposal) return res.json({success:true, content:{type:post.type,raw:post.content.raw,revision}, publication_allowed:false});

    const audit = await createWordPressSeoAuditReader(connection)(identity);
    if (audit.status !== revision.status) return deny(409,'WORDPRESS_REVISION_NOT_VERIFIED');
    const preview = buildMetadataPreview({
     proposal,audit,revision,profileId,source:provenance
    });
    if (approvalMode) {
     if (!stagingRollback && (preview.status !== 'REVIEW_REQUIRED' || preview.review_sha256 !== reviewHash)) {
      return deny(409,'WORDPRESS_PREVIEW_CHANGED');
     }
     if (!stagingRollback && !Object.keys(preview.changes).every(key => ['present','absent'].includes(audit.rank_math_storage?.[key]))) {
      return deny(409,'WORDPRESS_BACKUP_STATE_UNSUPPORTED');
     }
     let report = {
      schema:require('./implementation-report.cjs').VERSION,url:identity.url,status:'not_published',
      published_at:null,published_on:null,verified:false,change_types:['technical_seo'],
      summary:'Rank Math proposal approved. No WordPress changes made.',
      wp_connect:{
       status:'APPROVED',review_sha256:reviewHash,approved_by:req.engineUser.adminId,profile_id:profileId,
       changes:preview.changes,backup:{revision,rank_math:audit.rank_math,rank_math_storage:audit.rank_math_storage}
      }
     };
     const save = entry => provenance.kind === 'free-growth'
      ? require('./growth-free/store.cjs').recordImplementationReport(pool,provenance.id,entry,{url:provenance.report_url || identity.url,key:sourceKey})
      : require('./free-prewrite.cjs').recordWordPressApproval(pool,{
       id:provenance.id,key:sourceKey,snapshot:briefSnapshot,report:entry
      });
     if (executionCheck) {
      try {
       if (stagingRollback) {
        report = await findAppliedStagingReport(pool,{
         source:provenance,key:sourceKey,snapshot:briefSnapshot,url:identity.url,
         profileId,adminId:req.engineUser.adminId,reviewHash
        });
        if (!report) return deny(409,'WORDPRESS_STAGING_APPLY_NOT_FOUND');
        const previous = report.wp_connect.backup.revision;
        if (!['post_id','url','status','modified_gmt','raw_sha256'].every(key=>previous[key] === revision[key]) ||
         !Object.entries(report.wp_connect.changes).every(([key,change])=>
          audit.rank_math_storage?.[key] === 'present' && audit.rank_math[key] === change.after)) {
         return deny(409,'WORDPRESS_STAGING_ROLLBACK_CONFLICT');
        }
       } else if (!await hasWordPressApproval(pool,{source:provenance,key:sourceKey,snapshot:briefSnapshot,report})) {
        return deny(409,'WORDPRESS_APPROVAL_NOT_FOUND');
       }
      } catch { return deny(503,'WORDPRESS_APPROVAL_HISTORY_UNAVAILABLE'); }
      const plan = buildStagingExecutionPlan(report);
      if (!stagingWrite) return res.json({success:true,execution:plan,publication_allowed:false});

      let dispatch;
      try { dispatch = createStagingDispatch(connection,plan,process.env,stagingRollback ? 'rollback' : 'apply'); }
      catch (error) { return deny(409,error.message); }
      const event = (status,summary) => ({...report,summary,wp_connect:{...report.wp_connect,status}});
      try {
       if (!await save(event(stagingRollback ? 'STAGING_ROLLBACK_REQUESTED' : 'STAGING_DISPATCH_REQUESTED',stagingRollback ? 'Staging rollback requested.' : 'Staging change requested.'))) {
        return deny(409,'WORDPRESS_PROPOSAL_SOURCE_CHANGED');
       }
      } catch { return deny(503,'WORDPRESS_APPROVAL_HISTORY_UNAVAILABLE'); }
      let result;
      try { result = await dispatch(); }
      catch {
       await save(event(stagingRollback ? 'STAGING_ROLLBACK_UNVERIFIED' : 'STAGING_UNVERIFIED','Staging result requires verification in WordPress.')).catch(()=>{});
       return deny(502,'WORDPRESS_STAGING_WRITE_UNVERIFIED');
      }
      let recorded = false;
      try { recorded = Boolean(await save(event(stagingRollback ? 'STAGING_ROLLED_BACK' : 'STAGING_APPLIED',stagingRollback ? 'Rank Math rollback verified on staging.' : 'Rank Math change verified on staging.'))); }
      catch {}
      return res.json({success:true,execution:result,history_recorded:recorded,publication_allowed:false});
     }
     let saved;
     try { saved = await save(report); }
     catch { return deny(503,'WORDPRESS_APPROVAL_HISTORY_UNAVAILABLE'); }
     if (!saved) return deny(409,'WORDPRESS_PROPOSAL_SOURCE_CHANGED');
     let stagingAvailable = false;
     try {
      createStagingDispatch(connection,buildStagingExecutionPlan(report));
      stagingAvailable = true;
     } catch {}
     return res.json({success:true,approval:{status:'APPROVED',review_sha256:reviewHash,staging_available:stagingAvailable},publication_allowed:false});
    }
    return res.json({success:true,preview,publication_allowed:false});
   }
   const audit = await createWordPressSeoAuditReader(connection)(identity);
   if (mode === 'live-inventory') {
    const result = await readLiveWordPressInventory({siteUrl:page.wp_url,kind,page:Number(cursor),fetchImpl});
    return res.json({success:true, inventory:result, publication_allowed:false});
   }
   if (mode === 'inventory') {
    const result = await readWordPressInventory(pool,{clientId,profileId:page.profile_id,url:page.url});
    return res.json({success:true, inventory:result, publication_allowed:false});
   }
   const publication = audit.status === 'publish' ? await readPublication(page.url) : {status:'unpublished'};
   return res.json({success:true, audit, publication, publication_allowed:false});
  } catch {
   return deny(502, 'WORDPRESS_AUDIT_FAILED');
  }
 };
 app.post('/api/growth/wordpress/internal-links/:publicId',verifyGrowthAdmin,async (req,res)=>{
  res.set('Cache-Control','private, no-store');
  const deny = (status,issue) => res.status(status).json({success:false,issues:[issue]});
  if (req.engineUser?.isAdmin !== true || !req.engineUser.adminId) return deny(403,'VERIFIED_ADMIN_REQUIRED');
  const token = /^Bearer ([A-Za-z0-9_-]{24})$/.exec(req.headers?.authorization || '')?.[1];
  if (!token || !/^[A-Za-z0-9_-]{12}$/.test(req.params.publicId)) return deny(400,'WORDPRESS_PROPOSAL_SOURCE_INVALID');
  const {kind,page,source,anchor,review_sha256,suggestion_limit,profile_id:requestedProfile} = req.body || {};
  let profile_id = requestedProfile;
  const preparing = profile_id !== undefined;
  const approving = review_sha256 !== undefined;
  if (approving && (typeof review_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(review_sha256) ||
      typeof source !== 'string' || typeof anchor !== 'string')) return deny(400,'WORDPRESS_LINK_REVIEW_REQUIRED');
  if (preparing && (!approving || (profile_id !== 'auto' && (!Number.isSafeInteger(profile_id) || profile_id <= 0)))) {
   return deny(400,'WORDPRESS_LINK_PROFILE_REQUIRED');
  }
  const store = require('./growth-free/store.cjs');
  try {
   const check = await store.getCheck(pool,req.params.publicId,token);
   if (!check || check.status !== 'DONE') return deny(404,'WORDPRESS_PROPOSAL_SOURCE_NOT_FOUND');
   const {NL_ORIGIN,readNlWordPressLinks,prepareNlWordPressLink,fingerprintLinkReview} = require('./growth-wordpress-links.cjs');
   const links = await readNlWordPressLinks({
    target:check.url,query:check.query,kind,page,source,anchor,suggestionLimit:suggestion_limit,fetchImpl,readPublication
   });
   const history = Array.isArray(check.publication_history) ? check.publication_history : [];
   if (!approving) {
    const recoveries = new Map();
    if (!source) {
     for (const entry of history) {
      const proof = entry?.report?.wp_connect;
      if (!proof || String(proof.approved_by) !== String(req.engineUser.adminId)) continue;
      if (proof.status === 'LINK_APPLIED') recoveries.set(proof.review_sha256,{
       review_sha256:proof.review_sha256,profile_id:proof.profile_id,source:proof.proposal.source,
       rollback_enabled:process.env.WP_CONNECT_ENABLE_NL_LINK_WRITES === 'true'
      });
      if (proof.status === 'LINK_ROLLED_BACK') recoveries.delete(proof.review_sha256);
     }
    }
    return res.json({success:true,links,recoverable:[...recoveries.values()].slice(-20).reverse()});
   }
   if (!links.proposal || links.review_sha256 !== review_sha256) return deny(409,'WORDPRESS_LINK_REVIEW_CHANGED');
   const report = {
    schema:require('./implementation-report.cjs').VERSION,url:check.url,status:'not_published',
    published_at:null,published_on:null,verified:false,change_types:['technical_seo'],
    summary:'Intern linkvoorstel goedgekeurd. WordPress is ongewijzigd.',
    wp_connect:{status:'LINK_APPROVED',approved_by:req.engineUser.adminId,review_sha256,proposal:links.proposal}
   };
   if (preparing) {
    if (!history.some(entry=>{
     const proof = entry?.report?.wp_connect;
     return proof?.status === 'LINK_APPROVED' && proof.review_sha256 === review_sha256 &&
      String(proof.approved_by) === String(req.engineUser.adminId);
    })) return deny(409,'WORDPRESS_LINK_APPROVAL_REQUIRED');

    let profile;
    if (profile_id === 'auto') {
     const {rows} = await pool.query(
      'SELECT id,wp_url,wp_user,wp_app_password FROM content_profiles WHERE wp_url=$1 AND wp_user IS NOT NULL AND wp_app_password IS NOT NULL ORDER BY id LIMIT 2',
      [NL_ORIGIN+'/']
     );
     if (rows.length !== 1) return deny(409,'WORDPRESS_LINK_PROFILE_REQUIRED');
     profile = rows[0];
     profile_id = Number(profile.id);
     if (!Number.isSafeInteger(profile_id) || profile_id <= 0) return deny(409,'WORDPRESS_LINK_PROFILE_REQUIRED');
    } else {
     profile = (await pool.query('SELECT wp_url,wp_user,wp_app_password FROM content_profiles WHERE id=$1',[profile_id])).rows[0];
    }
    if (profile?.wp_url !== NL_ORIGIN+'/' || !profile.wp_app_password) return deny(409,'WORDPRESS_LINK_PROFILE_REQUIRED');
    const read = createGrowthWordPressEditReader({
     siteUrl:profile.wp_url,username:profile.wp_user,
     applicationPassword:wordpressCredentialStore().open(profile.wp_app_password,profile),fetchImpl
    });
    const post = await read({postId:links.source_post_id,url:links.proposal.source});
    if (typeof post.content.rendered !== 'string' || links.review_sha256 !==
        fingerprintLinkReview(kind,post.id,links.proposal,post.content.rendered)) {
     return deny(409,'WORDPRESS_LINK_REVIEW_CHANGED');
    }
    const plan = prepareNlWordPressLink(post,links.proposal);
    report.summary = 'Interne link voorbereid. Back-up van de bron opgeslagen.';
    Object.assign(report.wp_connect,{
     status:'LINK_PREPARED',profile_id,backup:plan.backup,
     updated_sha256:createHash('sha256').update(plan.updated_raw).digest('hex')
    });
   }
   const saved = await store.recordImplementationReport(pool,check.id,report,{url:check.url,key:token});
   if (!saved) return deny(409,'WORDPRESS_PROPOSAL_SOURCE_CHANGED');
   return res.json({success:true,approval:{status:report.wp_connect.status,
    ...(preparing ? {profile_id,write_enabled:process.env.WP_CONNECT_ENABLE_NL_LINK_WRITES === 'true'} : {})}});
  } catch (error) {
   const issue = error.message;
   if (/^WORDPRESS_LINK_[A-Z_]+$/.test(issue)) return deny(409,issue);
   return deny(502,'WORDPRESS_LINK_READ_FAILED');
  }
 });
 app.post('/api/growth/wordpress/internal-links-write/:publicId',verifyGrowthAdmin,async (req,res)=>{
  res.set('Cache-Control','private, no-store');
  const deny = (status,issue) => res.status(status).json({success:false,issues:[issue]});
  if (req.engineUser?.isAdmin !== true || !req.engineUser.adminId) return deny(403,'VERIFIED_ADMIN_REQUIRED');
  if (process.env.WP_CONNECT_ENABLE_NL_LINK_WRITES !== 'true') return deny(409,'WORDPRESS_LINK_WRITE_DISABLED');
  const token = /^Bearer ([A-Za-z0-9_-]{24})$/.exec(req.headers?.authorization || '')?.[1];
  const {operation,review_sha256,profile_id,confirmation} = req.body || {};
  if (!token || !/^[A-Za-z0-9_-]{12}$/.test(req.params.publicId) ||
      !['apply','rollback'].includes(operation) || !Number.isSafeInteger(profile_id) || profile_id <= 0 ||
      typeof review_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(review_sha256) || confirmation !== 'publiceer') {
   return deny(400,'WORDPRESS_LINK_WRITE_CONFIRMATION_REQUIRED');
  }
  const store = require('./growth-free/store.cjs');
  const {NL_ORIGIN,dispatchNlWordPressLink} = require('./growth-wordpress-links.cjs');
  try {
   const check = await store.getCheck(pool,req.params.publicId,token);
   if (!check || check.status !== 'DONE' || new URL(check.url).origin !== NL_ORIGIN) {
    return deny(404,'WORDPRESS_PROPOSAL_SOURCE_NOT_FOUND');
   }
   const entries = (check.publication_history || []).map(entry=>entry.report).filter(report=>{
    const proof = report?.wp_connect;
    return report?.url === check.url && proof?.review_sha256 === review_sha256 &&
     proof.profile_id === profile_id && String(proof.approved_by) === String(req.engineUser.adminId);
   });
   const rollback = operation === 'rollback';
   const terminal = entries.find(entry=>entry.wp_connect.status === 'LINK_ROLLED_BACK');
   const applied = entries.findLast(entry=>entry.wp_connect.status === 'LINK_APPLIED');
   const prepared = entries.findLast(entry=>entry.wp_connect.status === 'LINK_PREPARED');
   const report = rollback ? applied : prepared;
   if (!report || terminal || (!rollback && applied)) return deny(409,'WORDPRESS_LINK_WRITE_STATE_INVALID');
   const proof = report.wp_connect;
   const profile = (await pool.query('SELECT wp_url,wp_user,wp_app_password FROM content_profiles WHERE id=$1',[profile_id])).rows[0];
   if (profile?.wp_url !== NL_ORIGIN+'/' || !profile.wp_app_password) return deny(409,'WORDPRESS_LINK_PROFILE_REQUIRED');
   const connection = {
    siteUrl:profile.wp_url,username:profile.wp_user,
    applicationPassword:wordpressCredentialStore().open(profile.wp_app_password,profile),fetchImpl
   };
   const save = (status,summary,details={})=>store.recordImplementationReport(pool,check.id,{
    ...report,summary,wp_connect:{...proof,...details,status}
   },{url:check.url,key:token});
   if (!await save(rollback?'LINK_ROLLBACK_REQUESTED':'LINK_APPLY_REQUESTED','Wijziging van interne link aangevraagd.')) {
    return deny(409,'WORDPRESS_PROPOSAL_SOURCE_CHANGED');
   }
   let execution;
   try {
    execution = await dispatchNlWordPressLink({connection,proof,operation,
     modifiedGmt:rollback?proof.execution.modified_gmt:proof.backup.revision.modified_gmt});
   } catch (error) {
    if (error.message === 'WORDPRESS_LINK_REVISION_CONFLICT') return deny(409,error.message);
    await save('LINK_WRITE_UNVERIFIED','Controleer de bron in WordPress voordat je het opnieuw probeert.').catch(()=>{});
    return deny(502,'WORDPRESS_LINK_WRITE_UNVERIFIED');
   }
   const observed = await readPublication(proof.proposal.source,undefined,proof.proposal).catch(()=>null);
   const publicVerified = observed?.status === 'observed' && observed.expected_link_found === !rollback;
   const historyRecorded = await save(rollback?'LINK_ROLLED_BACK':'LINK_APPLIED',
    rollback?'Oorspronkelijke WordPress-bron hersteld.':'Interne link opgeslagen en teruggelezen uit WordPress.',
    {execution,public_verified:publicVerified}).then(Boolean,()=>false);
   return res.json({success:true,execution:{status:execution.status},public_verified:publicVerified,history_recorded:historyRecorded});
  } catch {
   return deny(502,'WORDPRESS_LINK_WRITE_UNVERIFIED');
  }
 });
 app.post('/api/growth/wordpress/internal-links-verify/:publicId',verifyGrowthAdmin,async (req,res)=>{
  res.set('Cache-Control','private, no-store');
  const deny = (status,issue) => res.status(status).json({success:false,issues:[issue]});
  if (req.engineUser?.isAdmin !== true || !req.engineUser.adminId) return deny(403,'VERIFIED_ADMIN_REQUIRED');
  const token = /^Bearer ([A-Za-z0-9_-]{24})$/.exec(req.headers?.authorization || '')?.[1];
  const {review_sha256,profile_id} = req.body || {};
  if (!token || !/^[A-Za-z0-9_-]{12}$/.test(req.params.publicId) ||
      typeof review_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(review_sha256) ||
      !Number.isSafeInteger(profile_id) || profile_id <= 0) return deny(400,'WORDPRESS_LINK_REVIEW_REQUIRED');

  const store = require('./growth-free/store.cjs');
  const {NL_ORIGIN} = require('./growth-wordpress-links.cjs');
  try {
   const check = await store.getCheck(pool,req.params.publicId,token);
   if (!check || check.status !== 'DONE' || new URL(check.url).origin !== NL_ORIGIN) {
    return deny(404,'WORDPRESS_PROPOSAL_SOURCE_NOT_FOUND');
   }
   const proof = (check.publication_history || []).findLast(({report})=>{
    const entry = report?.wp_connect;
    return report?.url === check.url && entry?.review_sha256 === review_sha256 && entry.profile_id === profile_id &&
     String(entry.approved_by) === String(req.engineUser.adminId) && ['LINK_APPLIED','LINK_ROLLED_BACK'].includes(entry.status);
   })?.report?.wp_connect;
   const proposal = proof?.proposal;
   if (proof?.status !== 'LINK_APPLIED' || proposal?.target !== check.url || new URL(proposal.source).origin !== NL_ORIGIN) {
    return deny(409,'WORDPRESS_LINK_WRITE_STATE_INVALID');
   }
   const observed = await readPublication(proposal.source,undefined,proposal);
   if (observed?.status !== 'observed') return deny(502,'WORDPRESS_LINK_PUBLIC_READ_UNAVAILABLE');
   if (observed.expected_link_found !== true) return res.json({success:true,public_verified:false});

   const report = {
    schema:require('./implementation-report.cjs').VERSION,url:check.url,status:'not_published',
    published_at:null,published_on:null,verified:false,change_types:['technical_seo'],
    summary:'Interne link opnieuw gecontroleerd en bevestigd op de openbare bronpagina.',
    wp_connect:{status:'LINK_PUBLIC_VERIFIED',approved_by:req.engineUser.adminId,profile_id,review_sha256,proposal}
   };
   const history_recorded = await store.recordImplementationReport(pool,check.id,report,{url:check.url,key:token}).then(Boolean,()=>false);
   return res.json({success:true,public_verified:true,history_recorded});
  } catch {
   return deny(502,'WORDPRESS_LINK_PUBLIC_READ_UNAVAILABLE');
  }
 });
 app.get('/growth/wordpress/link-audit',(req,res)=>{
  res.set('Cache-Control','private, no-store');
  if (!require('./owner-session.cjs').ownerSessionValid(req)) return res.status(403).type('text').send('Open Free Growth als beheerder en probeer opnieuw.');
  res.set('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  return res.type('html').send(`<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
   <title>WP Connect · Linkaudit</title>
   <style>body{margin:24px;background:#f7f9fb;color:#172337;font:16px system-ui}main{max-width:820px;margin:auto}label{display:block;margin:14px 0}input,select,textarea,button{font:inherit;padding:8px}input,textarea{display:block;width:100%;box-sizing:border-box}button{cursor:pointer;margin-right:8px}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style>
   <script src="/wp-connect-preview.js?v=client-audit" defer></script></head><body><main id="wpClientLinkAudit"><h1>WP Connect · Linkaudit voor klanten</h1>
   <p>Controleer een openbare WordPress-site en download het linkplan voor je klant.</p></main></body></html>`);
 });
 app.post('/api/growth/wordpress/client-link-audit',verifyGrowthAdmin,async (req,res)=>{
  res.set('Cache-Control','private, no-store');
  if (req.engineUser?.isAdmin !== true || !req.engineUser.adminId) {
   return res.status(403).json({success:false,issues:['VERIFIED_ADMIN_REQUIRED']});
  }
  const {site,priority,tier} = req.body || {};
  try {
   const {auditCustomerLinks} = require('./growth-wordpress-client-link-audit.cjs');
   const report = await auditCustomerLinks({site,priority,tier,
    ...(fetchImpl ? {inventory:options=>readLiveWordPressInventory({...options,fetchImpl})} : {})});
   return res.json({success:true,report});
  } catch (error) {
   const invalid = ['INVALID_URL','PUBLIC_HTTPS_URL_REQUIRED','WORDPRESS_CLIENT_AUDIT_SCOPE','WORDPRESS_CLIENT_AUDIT_INPUT'].includes(error.code || error.message);
   return res.status(invalid?400:502).json({success:false,issues:[invalid?'WORDPRESS_CLIENT_AUDIT_INPUT':'WORDPRESS_CLIENT_AUDIT_UNAVAILABLE']});
  }
 });
 app.get('/api/growth/wordpress/audit/:clientId/:pageId',verifyGrowthAdmin,handleRead('audit'));
 app.get('/api/growth/wordpress/inventory/:clientId/:pageId',verifyGrowthAdmin,handleRead('inventory'));
 app.get('/api/growth/wordpress/live-inventory/:clientId/:pageId',verifyGrowthAdmin,handleRead('live-inventory'));
 app.get('/api/growth/wordpress/content/:clientId/:pageId',verifyGrowthAdmin,handleRead('content'));
 app.post('/api/growth/wordpress/metadata-staging-rollback/:profileId/:postId',verifyGrowthAdmin,handleRead('metadata-staging-rollback'));
 app.post('/api/growth/wordpress/metadata-staging-apply/:profileId/:postId',verifyGrowthAdmin,handleRead('metadata-staging-apply'));
 app.post('/api/growth/wordpress/metadata-execution-check/:profileId/:postId',verifyGrowthAdmin,handleRead('metadata-execution-check'));
 app.post('/api/growth/wordpress/metadata-approve/:profileId/:postId',verifyGrowthAdmin,handleRead('metadata-approve'));
 app.post('/api/growth/wordpress/metadata-preview/:profileId/:postId',verifyGrowthAdmin,handleRead('metadata-preview'));
}

module.exports = {registerGrowthWordPressAuditRoute};
