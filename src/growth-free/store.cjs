'use strict';
// Own tables for the free Growth check; nothing here reads or writes Tracker data.
const crypto=require('node:crypto');

const ensured=new WeakMap();
function ensureTables(pool){
 if(!ensured.has(pool))ensured.set(pool,(async()=>{
  // Adding a column takes the strongest table lock, even with IF NOT EXISTS, and it waits behind every open use of the
  // table (for example the previous app version during a deploy); every request then waits behind it. So: only missing
  // columns are added, and an ALTER waits at most 5 seconds for its lock (it is tried again on the next request).
  const tableExists=(await pool.query("SELECT to_regclass('growth_free_checks') AS t")).rows[0]?.t;
  const have=new Set(tableExists?(await pool.query("SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='growth_free_checks'")).rows.map(r=>r.column_name):[]);
  const addColumn=async(name,type)=>{if(have.has(name))return;await pool.query("SET LOCAL lock_timeout='5s'; ALTER TABLE growth_free_checks ADD COLUMN IF NOT EXISTS "+name+' '+type);have.add(name)};
  await pool.query(`CREATE TABLE IF NOT EXISTS growth_free_checks(
    id BIGSERIAL PRIMARY KEY,
    public_id TEXT NOT NULL UNIQUE,
    access_key TEXT NOT NULL,
    email TEXT NOT NULL,
    ip_hash TEXT,
    url TEXT NOT NULL,
    host TEXT NOT NULL,
    query TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL,
    decision TEXT,
    summary JSONB,
    report JSONB,
    error_code TEXT,
    cached_from BIGINT,
    marketing_consent BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ)`);
  await addColumn('access_label','TEXT');
  // Historical rows have no trusted record of the inputs used to build their report.
  await addColumn('cache_eligible','BOOLEAN NOT NULL DEFAULT FALSE');
  // The visitor said at the start that there is no Search Console for this page (owner 2026-11-19): do not ask again.
  await addColumn('gsc_declined','BOOLEAN NOT NULL DEFAULT FALSE');
  await addColumn('invite_id','BIGINT');
  // Optional writing for the visitor's selection: the last result and how many times it was used for this check.
  await addColumn('written','JSONB');
  // Persist the visitor's editorial choices across refreshes and device changes.
  await addColumn('selected_item_ids',"JSONB NOT NULL DEFAULT '[]'::jsonb");
  await addColumn('write_count','INTEGER NOT NULL DEFAULT 0');
  await addColumn('writing_since','TIMESTAMPTZ');
  await addColumn('writing_token','TEXT');
  // Target market and language chosen by the visitor (as in the Tracker); null = derived from the page.
  await addColumn('market','JSONB');
  // The language the visitor used the check in (en/nl/es): result page, messages and e-mails follow it.
  await addColumn('ui_lang','TEXT');
  // AI-written topic names in the language of the check, per language: { lang: { fp, map } } (src/growth-free/topic-lang.cjs).
  await addColumn('topic_texts','JSONB');
  // Measurement after publication (visitor's choice): the date the change went live and one e-mail about 4 weeks later.
  await addColumn('published_on','DATE');
  await addColumn('published_note','TEXT');
  await addColumn('publication_history',"JSONB NOT NULL DEFAULT '[]'::jsonb");
  await addColumn('implementation',"JSONB NOT NULL DEFAULT '{}'::jsonb");
  await addColumn('prewrite_brief_id','INTEGER');
  await addColumn('contentscore_history',"JSONB NOT NULL DEFAULT '[]'::jsonb");
  await addColumn('reminder_due_at','TIMESTAMPTZ');
  await addColumn('reminder_sent_at','TIMESTAMPTZ');
  await addColumn('reminder_attempts','INTEGER NOT NULL DEFAULT 0');
  await addColumn('reminder_dispatch_state','TEXT');
  await addColumn('reminder_dispatch_started_at','TIMESTAMPTZ');
  await addColumn('reminder_token','TEXT');
  await addColumn('reminder_opt_out_at','TIMESTAMPTZ');
  // The domain the visitor used (one of this app's domains), so the e-mail links open on the same domain.
  await addColumn('reminder_base','TEXT');
  // Up to five addresses entered for the check (the first is `email`, which the daily limits count).
  await addColumn('emails','JSONB');
  // The complete brief (owner 2026-12-16): the private key of its Pre-Write brief and how often it was made.
  await addColumn('brief_key','TEXT');
  await addColumn('brief_requests','INTEGER NOT NULL DEFAULT 0');
  // Minimal contact metadata retained when an owner removes research, not the report or access token.
  await pool.query(`CREATE TABLE IF NOT EXISTS growth_free_retained_contacts(
    email TEXT PRIMARY KEY, tips BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL, last_at TIMESTAMPTZ NOT NULL,
    url TEXT, query TEXT, country TEXT, language TEXT)`);
  // Admin acknowledgement is separate from rank account verification, consent and delivery.
  await pool.query(`CREATE TABLE IF NOT EXISTS growth_free_rank_signup_seen(
    account_id BIGINT PRIMARY KEY, seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  // One revocable read-only calendar subscription; only the token fingerprint is stored.
  await pool.query(`CREATE TABLE IF NOT EXISTS growth_free_calendar_subscription(
    singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK(singleton),
    token_hash TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  // Personal invitations: only a SHA-256 hash of the link token is stored.
  await pool.query(`CREATE TABLE IF NOT EXISTS growth_free_invites(
    id BIGSERIAL PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    label TEXT NOT NULL,
    email_lock TEXT,
    max_checks INTEGER NOT NULL,
    used_checks INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    last_used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await pool.query('CREATE INDEX IF NOT EXISTS growth_free_checks_email_idx ON growth_free_checks(email,created_at)');
  await pool.query('CREATE INDEX IF NOT EXISTS growth_free_checks_url_idx ON growth_free_checks(url,query,created_at)');
  await pool.query(`CREATE TABLE IF NOT EXISTS growth_free_hire_requests(
    id BIGSERIAL PRIMARY KEY,
    check_id BIGINT REFERENCES growth_free_checks(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    company TEXT,
    phone TEXT,
    message TEXT,
    status TEXT NOT NULL DEFAULT 'NEW',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  // Keep the current answer for each engine and retain earlier observations.
  await pool.query(`CREATE TABLE IF NOT EXISTS growth_free_ai_answers(
    id BIGSERIAL PRIMARY KEY,
    check_id BIGINT NOT NULL REFERENCES growth_free_checks(id) ON DELETE CASCADE,
    engine TEXT NOT NULL,
    raw_text TEXT NOT NULL,
    parsed JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    observation_history JSONB NOT NULL DEFAULT '[]'::jsonb,
    UNIQUE(check_id,engine))`);
  if (!(await pool.query(`SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema()
    AND table_name='growth_free_ai_answers' AND column_name='observation_history'`)).rows.length) {
   await pool.query(`SET LOCAL lock_timeout='5s'; ALTER TABLE growth_free_ai_answers
     ADD COLUMN IF NOT EXISTS observation_history JSONB NOT NULL DEFAULT '[]'::jsonb`);
  }
  // Optional Search Console exports uploaded by the visitor, per check (never in the Tracker). Removed with the check.
  await pool.query(`CREATE TABLE IF NOT EXISTS growth_free_gsc_uploads(
    id BIGSERIAL PRIMARY KEY,
    check_id BIGINT NOT NULL REFERENCES growth_free_checks(id) ON DELETE CASCADE,
    file_name TEXT,
    status TEXT NOT NULL,
    basis TEXT,
    period_start DATE,
    period_end DATE,
    totals JSONB,
    queries JSONB,
    gsc_report_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  if (!(await pool.query(`SELECT 1 FROM information_schema.columns WHERE table_schema=current_schema()
    AND table_name='growth_free_gsc_uploads' AND column_name='gsc_report_id'`)).rows.length) {
   await pool.query(`SET LOCAL lock_timeout='5s'; ALTER TABLE growth_free_gsc_uploads ADD COLUMN IF NOT EXISTS gsc_report_id BIGINT`);
  }
  await pool.query('CREATE INDEX IF NOT EXISTS growth_free_gsc_uploads_check_idx ON growth_free_gsc_uploads(check_id,created_at)');
  // Owner 2026-11-22: notes for nl.contentscale.site pages published before the note field existed (only empty notes).
  try{const n=await require('./publication-note.cjs').backfillNotes(pool,{host:'nl.contentscale.site'});if(n)console.log('[free-growth] publication notes filled:',n)}
  catch(e){console.warn('[free-growth] publication note backfill failed',e&&e.message)}
 })().catch(e=>{ensured.delete(pool);throw e}));
 return ensured.get(pool);
}

const token=n=>crypto.randomBytes(n).toString('base64url');
const hashIp=(ip,salt)=>ip?crypto.createHash('sha256').update(String(salt||'')+'|'+ip).digest('hex').slice(0,32):null;
const sameKey=(a,b)=>{const x=Buffer.from(String(a||'')),y=Buffer.from(String(b||''));return x.length===y.length&&crypto.timingSafeEqual(x,y)};

async function usage(pool,{email,ipHash,accessLabel=null}){
 const r=(await pool.query(`SELECT
   COUNT(*) FILTER (WHERE email=$1 AND cached_from IS NULL) AS by_email,
   COUNT(*) FILTER (WHERE ip_hash=$2 AND cached_from IS NULL) AS by_ip,
   COUNT(*) FILTER (WHERE cached_from IS NULL) AS total,
   COUNT(*) FILTER (WHERE access_label=$3 AND cached_from IS NULL) AS by_key
   FROM growth_free_checks WHERE created_at>NOW()-INTERVAL '24 hours'`,[email,ipHash,accessLabel])).rows[0]||{};
 return {by_email:Number(r.by_email)||0,by_ip:Number(r.by_ip)||0,total:Number(r.total)||0,by_key:Number(r.by_key)||0};
}

// Only a result made by the same research code (engineVersion) is reused; older results are researched again.
async function recentResult(pool,{url,query,market=null,engineVersion=null,accessLabel=null,inviteId=null}){
 if(!engineVersion||!accessLabel)return null;
 return (await pool.query(`SELECT id,decision,summary,report FROM growth_free_checks
   WHERE url=$1 AND query=$2 AND COALESCE(market,'null'::jsonb)=$3::jsonb AND report->>'engine_version'=$4 AND status='DONE' AND cache_eligible=TRUE AND access_label=$5
     AND report->'gsc_audit_evidence' IS NULL
     AND invite_id IS NOT DISTINCT FROM $6::bigint AND created_at>NOW()-INTERVAL '24 hours' ORDER BY id DESC LIMIT 1`,[url,query,JSON.stringify(market||null),engineVersion,accessLabel,inviteId])).rows[0]||null;
}

async function createCheck(pool,{email,emails=null,ipHash,url,host,query,marketingConsent,cached,cacheEligible=false,accessLabel=null,inviteId=null,market=null,uiLang=null,gscDeclined=false,prewriteBriefId=null}){
 const row=(await pool.query(`INSERT INTO growth_free_checks
   (public_id,access_key,email,ip_hash,url,host,query,status,decision,summary,report,cached_from,marketing_consent,finished_at,access_label,invite_id,market,emails,cache_eligible,prewrite_brief_id)
   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,$13,$14,$15,$16,$17::jsonb,$18::jsonb,$19,$20)
   RETURNING id,public_id,access_key,status`,
  [token(9),token(18),email,ipHash,url,host,query,cached?'DONE':'QUEUED',cached?cached.decision:null,
   cached?JSON.stringify(cached.summary):null,cached?JSON.stringify(cached.report):null,cached?cached.id:null,!!marketingConsent,cached?new Date():null,accessLabel,inviteId,JSON.stringify(market||null),JSON.stringify(emails&&emails.length>1?emails:null),cacheEligible===true,prewriteBriefId])).rows[0];
 if(row&&uiLang)await pool.query('UPDATE growth_free_checks SET ui_lang=$2 WHERE id=$1',[row.id,uiLang]);
 if(row&&uiLang)row.ui_lang=uiLang;
 if(row&&gscDeclined){await pool.query('UPDATE growth_free_checks SET gsc_declined=TRUE WHERE id=$1',[row.id]);row.gsc_declined=true}
 return row;
}

async function setStatus(pool,id,fields){
 const {status,decision=null,summary=null,report=null,error_code=null}=fields;
 await pool.query(`UPDATE growth_free_checks SET status=$2,decision=$3,summary=$4::jsonb,report=$5::jsonb,error_code=$6,
   finished_at=CASE WHEN $2 IN ('DONE','FAILED') THEN NOW() ELSE finished_at END WHERE id=$1`,
  [id,status,decision,summary?JSON.stringify(summary):null,report?JSON.stringify(report):null,error_code]);
}

async function getCheck(pool,publicId,key){
 const row=(await pool.query(`SELECT id,public_id,access_key,url,query,status,decision,summary,report,error_code,cached_from,created_at,finished_at,access_label
   ,invite_id,written,selected_item_ids,write_count,market,email,emails,published_on::text AS published_on,published_note,publication_history,reminder_due_at,reminder_sent_at,reminder_opt_out_at,ui_lang,topic_texts,implementation,contentscore_history,prewrite_brief_id,brief_key,brief_requests FROM growth_free_checks WHERE public_id=$1 LIMIT 1`,[String(publicId||'').slice(0,40)])).rows[0];
 if(!row||!sameKey(row.access_key,key))return null;
 if(!await require('./gsc-audit-handoff.cjs').auditResearchAvailable(pool,row))return null;
 // A check interrupted by a restart never stays "running" forever.
 if(['QUEUED','RUNNING'].includes(row.status)&&Date.now()-new Date(row.created_at).getTime()>15*60000){
  await setStatus(pool,row.id,{status:'FAILED',error_code:'INTERRUPTED'});row.status='FAILED';row.error_code='INTERRUPTED';
 }
 return row;
}

async function getCheckById(pool,id){
 return (await pool.query(`SELECT id,public_id,access_key,url,query,status,decision,summary,report,market,ui_lang,invite_id,access_label,contentscore_history,brief_key,brief_requests
   FROM growth_free_checks WHERE id=$1`,[id])).rows[0]||null;
}
async function setBrief(pool,{checkId,key,max=3}){
 const r=await pool.query(`UPDATE growth_free_checks SET brief_key=$2,brief_requests=brief_requests+1 WHERE id=$1 AND brief_requests<$3 RETURNING brief_requests`,[checkId,key,max]);
 return r.rowCount>0;
}
// Selection IDs are checked against the saved research by the route, not trusted from the browser.
async function saveSelection(pool,{checkId,itemIds}){
 const row=(await pool.query("UPDATE growth_free_checks SET selected_item_ids=$2::jsonb WHERE id=$1 AND status='DONE' RETURNING selected_item_ids",[checkId,JSON.stringify(itemIds)])).rows[0];
 return row?row.selected_item_ids:null;
}

// Atomic per-item update; shared result links see the same confirmed state.
async function saveImplementation(pool,{checkId,itemId,title,done}){
 const item={title,done,at:new Date().toISOString()};
 const row=(await pool.query(`UPDATE growth_free_checks SET implementation=COALESCE(implementation,'{}'::jsonb)||jsonb_build_object($2::text,$3::jsonb)
 WHERE id=$1 AND status='DONE' RETURNING implementation`,[checkId,itemId,JSON.stringify(item)])).rows[0];
 return row?row.implementation:null;
}

// Counts one writing run and keeps its result; refuses when the limit is reached (atomic).
// One writing run per check at a time, fenced by a token: claiming returns a new token (a run that never finished gives
// way after ten minutes, and its token stops counting). Storing and releasing only work with the token of the ACTIVE
// run, so a late run can neither store its result nor clear the lock of the run that took over.
async function claimWriting(pool,{checkId}){
 const token=require('node:crypto').randomUUID();
 const row=(await pool.query(`UPDATE growth_free_checks SET writing_since=NOW(),writing_token=$2 WHERE id=$1 AND (writing_since IS NULL OR writing_since<NOW()-INTERVAL '10 minutes') RETURNING id`,[checkId,token])).rows[0];
 return row?token:null;
}
async function releaseWriting(pool,{checkId,token}){
 await pool.query('UPDATE growth_free_checks SET writing_since=NULL,writing_token=NULL WHERE id=$1 AND writing_token=$2',[checkId,String(token||'')]);
}
// Returns {write_count}, or {superseded:true} when this run no longer holds the lock, or null when the limit is reached.
// AI writing runs of visitors' checks in the last 24 hours (the owner's checks do not count): for the daily cap.
async function writesToday(pool){
 return Number((await pool.query("SELECT COALESCE(SUM(write_count),0)::int AS n FROM growth_free_checks WHERE created_at>NOW()-INTERVAL '24 hours' AND COALESCE(access_label,'')<>'admin'")).rows[0]?.n||0);
}
async function recordWriting(pool,{checkId,written,limit,token=null}){
 const row=(await pool.query(`UPDATE growth_free_checks SET written=$2::jsonb,write_count=write_count+1,writing_since=NULL,writing_token=NULL
   WHERE id=$1 AND write_count<$3 AND ($4::text IS NULL OR writing_token=$4) RETURNING write_count`,[checkId,JSON.stringify(written),limit,token])).rows[0];
 if(row)return row;
 if(token){const now=(await pool.query('SELECT writing_token FROM growth_free_checks WHERE id=$1',[checkId])).rows[0];if(!now||now.writing_token!==token)return {superseded:true}}
 return null;
}
async function createHireRequest(pool,{checkId,name,email,company,phone,message}){
 return (await pool.query(`INSERT INTO growth_free_hire_requests(check_id,name,email,company,phone,message)
   VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,created_at`,[checkId,name,email,company||null,phone||null,message||null])).rows[0];
}

async function listLeads(pool,{limit=200}={}){
 const checks=(await pool.query(`SELECT id,public_id,access_key,email,url,query,status,decision,error_code,cached_from IS NOT NULL AS cached,marketing_consent,access_label,created_at,published_on,reminder_due_at
   FROM growth_free_checks ORDER BY id DESC LIMIT $1`,[limit])).rows;
 const hires=(await pool.query(`SELECT h.id,h.check_id,h.name,h.email,h.company,h.phone,h.message,h.status,h.created_at,c.url,c.query,c.decision,c.access_label
   FROM growth_free_hire_requests h LEFT JOIN growth_free_checks c ON c.id=h.check_id ORDER BY h.id DESC LIMIT $1`,[limit])).rows;
 return {checks,hires};
}

async function forgetEmail(pool,email){
 const h=await pool.query('DELETE FROM growth_free_hire_requests WHERE email=$1',[email]);
 const c=await pool.query("DELETE FROM growth_free_checks WHERE email=$1 OR COALESCE(emails,'[]'::jsonb) ? $1",[email]);
 await pool.query('DELETE FROM growth_free_retained_contacts WHERE email=LOWER($1)',[email]);
 return {checks:c.rowCount||0,hire_requests:h.rowCount||0};
}

// The publication date and the reminder. A changed date moves the reminder and sends it again; no reminder = cleared.
async function setPublication(pool,{checkId,publishedOn,dueAt,base=null,note=null,implementationReport=null}){
 return (await pool.query(`UPDATE growth_free_checks SET
    reminder_sent_at=CASE WHEN published_on IS NOT DISTINCT FROM $2::date AND reminder_due_at IS NOT DISTINCT FROM $3::timestamptz THEN reminder_sent_at ELSE NULL END,
    reminder_attempts=CASE WHEN published_on IS NOT DISTINCT FROM $2::date AND reminder_due_at IS NOT DISTINCT FROM $3::timestamptz THEN reminder_attempts ELSE 0 END,
    publication_history=COALESCE(publication_history,'[]'::jsonb)
      || CASE WHEN published_on IS NOT NULL AND jsonb_array_length(COALESCE(publication_history,'[]'::jsonb))=0
           THEN jsonb_build_array(jsonb_build_object('recorded_at',NULL,'published_on',published_on::text,'summary',published_note,'source','legacy','verified',false,'report',NULL::jsonb)) ELSE '[]'::jsonb END
      || CASE WHEN $2::date IS NULL THEN '[]'::jsonb
           WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(publication_history,'[]'::jsonb)) h WHERE h->>'published_on'=$2::date::text AND h->>'summary' IS NOT DISTINCT FROM $6::text AND COALESCE(h->'report','null'::jsonb) = COALESCE($7::jsonb,'null'::jsonb)) THEN '[]'::jsonb
           WHEN published_on IS NOT DISTINCT FROM $2::date AND published_note IS NOT DISTINCT FROM $6::text AND $7::jsonb IS NULL THEN '[]'::jsonb
           ELSE jsonb_build_array(jsonb_build_object('recorded_at',NOW(),'published_on',$2::date::text,'summary',$6::text,'source',CASE WHEN $7::jsonb IS NULL THEN 'manual' ELSE 'external_ai' END,'verified',false,'report',$7::jsonb)) END,
    published_on=$2::date,reminder_due_at=$3::timestamptz,reminder_token=COALESCE(reminder_token,$4),reminder_opt_out_at=CASE WHEN $3::timestamptz IS NULL THEN reminder_opt_out_at ELSE NULL END,reminder_base=COALESCE($5,reminder_base),published_note=$6
   WHERE id=$1 RETURNING emails,published_on::text AS published_on,published_note,reminder_due_at,reminder_sent_at,reminder_token,reminder_base,email`,[checkId,publishedOn||null,dueAt||null,token(18),base,publishedOn?(note||null):null,implementationReport?JSON.stringify(implementationReport):null])).rows[0]||null;
}
const DUE_REMINDER_SQL = `reminder_due_at<=$1 AND reminder_sent_at IS NULL AND reminder_opt_out_at IS NULL
   AND reminder_attempts<3 AND reminder_dispatch_state IS NULL AND status='DONE'`;
async function recordImplementationReport(pool,checkId,report,scope=null){
 return (await pool.query(`UPDATE growth_free_checks SET publication_history=
   COALESCE(publication_history,'[]'::jsonb)
   || CASE WHEN published_on IS NOT NULL AND jsonb_array_length(COALESCE(publication_history,'[]'::jsonb))=0
        THEN jsonb_build_array(jsonb_build_object('recorded_at',NULL,'published_on',published_on::text,'summary',published_note,'source','legacy','verified',false,'report',NULL))
        ELSE '[]'::jsonb END
   || CASE WHEN EXISTS (
     SELECT 1 FROM jsonb_array_elements(COALESCE(publication_history,'[]'::jsonb)) h WHERE h->'report'=$2::jsonb
   ) THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object(
     'recorded_at',to_char(NOW() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'published_on',NULL,'summary',$2::jsonb->>'summary','source','external_ai','report',$2::jsonb
   )) END
   WHERE id=$1 AND status='DONE'
   AND ($3::text IS NULL OR (url=$3 AND access_key=$4))
   RETURNING publication_history`,[checkId,JSON.stringify(report),scope?.url ?? null,scope?.key ?? null])).rows[0]||null;
}

async function recordPublicationVerification(pool,checkId,index,record,proof){
 if(index<0){
  const entry={...record,live_verification_history:[proof]};
  return (await pool.query(`UPDATE growth_free_checks
    SET publication_history=COALESCE(publication_history,'[]'::jsonb)||jsonb_build_array($2::jsonb)
    WHERE id=$1 AND status='DONE' AND published_on::text=$3 AND published_note IS NOT DISTINCT FROM $4::text
      AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(publication_history) h WHERE h->>'published_on'=$3)
    RETURNING publication_history`,[checkId,JSON.stringify(entry),record.published_on,record.summary])).rows[0]||null;
 }
 const path=[String(index),'live_verification_history'];
 return (await pool.query(`UPDATE growth_free_checks SET publication_history=jsonb_set(
   publication_history,$2::text[],COALESCE(publication_history #> $2::text[],'[]'::jsonb)||jsonb_build_array($3::jsonb),true)
   WHERE id=$1 AND status='DONE' AND published_on::text=$4
     AND (publication_history -> $5::int)=$6::jsonb
     AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(publication_history) WITH ORDINALITY h(item,n)
                      WHERE h.n > $5::int+1 AND h.item->>'published_on'=$4)
   RETURNING publication_history`,[checkId,path,JSON.stringify(proof),record.published_on,index,JSON.stringify(record)])).rows[0]||null;
}

async function dueReminders(pool,{now=new Date(),limit=50}={}){
 // A stopped worker may have dispatched successfully before it lost its response.
 await pool.query(`UPDATE growth_free_checks SET reminder_dispatch_state='unknown'
   WHERE reminder_dispatch_state='sending' AND (reminder_dispatch_started_at IS NULL
     OR reminder_dispatch_started_at<=$1::timestamptz-INTERVAL '30 minutes')`,[now]);
 return (await pool.query(`SELECT id FROM growth_free_checks WHERE ${DUE_REMINDER_SQL} ORDER BY reminder_due_at,id LIMIT $2`,[now,limit])).rows;
}
async function claimReminder(pool,{id,now}){
 return (await pool.query(`UPDATE growth_free_checks SET reminder_dispatch_state='sending',reminder_dispatch_started_at=$1::timestamptz,reminder_attempts=reminder_attempts+1
   WHERE ${DUE_REMINDER_SQL} AND id=$2
   RETURNING id,public_id,access_key,email,emails,access_label,invite_id,url,query,summary,market,
     report->'search_discovery'->'search_locale'->>'hl' AS hl,published_on::text AS published_on,published_note,reminder_token,reminder_base,ui_lang`,[now,id])).rows[0];
}
async function markReminder(pool,{id,sent,unknown=false}){
 await pool.query(`UPDATE growth_free_checks SET reminder_dispatch_state=CASE WHEN $3 THEN 'unknown' ELSE NULL END,
   reminder_sent_at=CASE WHEN $2 THEN NOW() ELSE reminder_sent_at END
   WHERE id=$1 AND (reminder_dispatch_state='sending' OR ($2 AND reminder_dispatch_state='unknown'))`,[id,!!sent,!!unknown]);
}
// Unsubscribe from the e-mail link: only the reminder stops; the check and its result stay.
async function optOutReminder(pool,t){
 const v=String(t||'');if(!/^[A-Za-z0-9_-]{16,64}$/.test(v))return 0;
 return (await pool.query('UPDATE growth_free_checks SET reminder_opt_out_at=COALESCE(reminder_opt_out_at,NOW()) WHERE reminder_token=$1',[v])).rowCount||0;
}
async function saveGscUpload(pool,{checkId,fileName,upload}){
 return (await pool.query(`INSERT INTO growth_free_gsc_uploads(check_id,file_name,status,basis,period_start,period_end,totals,queries,gsc_report_id)
   VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9) RETURNING id,created_at`,[checkId,String(fileName||'').slice(0,200),upload.status,upload.basis||null,
   upload.period&&upload.period.start||null,upload.period&&upload.period.end||null,JSON.stringify(upload.totals||null),JSON.stringify(upload.queries||[]),
   upload.basis==='GSC_AUDIT_EXACT_PAGE'?upload.gsc_report_id||null:null])).rows[0];
}
async function listGscUploads(pool,checkId){
 const {rows}=await pool.query("SELECT id,file_name,status,basis,period_start::text AS period_start,period_end::text AS period_end,totals,queries,created_at,to_jsonb(g)->>'gsc_report_id' AS gsc_report_id FROM growth_free_gsc_uploads g WHERE check_id=$1 ORDER BY created_at,id",[checkId]);
 if(!rows.some(row=>row.basis==='GSC_AUDIT_EXACT_PAGE'))return rows.map(({gsc_report_id,...row})=>row);
 const check=(await pool.query('SELECT url FROM growth_free_checks WHERE id=$1',[checkId])).rows[0];
 const reports=await require('./gsc-audit-handoff.cjs').relatedReports(pool,{url:check?.url,checkId}).catch(()=>[]);
 const active=new Set(reports.map(report=>String(report.id)));
 return rows.filter(row=>row.basis!=='GSC_AUDIT_EXACT_PAGE'||active.has(String(row.gsc_report_id)))
  .map(({gsc_report_id,...row})=>row);
}
async function saveAiAnswer(pool,{checkId,engine,rawText,parsed,recordedAt=null}){
 await pool.query(`INSERT INTO growth_free_ai_answers AS prior(check_id,engine,raw_text,parsed,created_at) VALUES ($1,$2,$3,$4::jsonb,COALESCE($5::timestamptz,NOW()))
   ON CONFLICT (check_id,engine) DO UPDATE
     SET raw_text=EXCLUDED.raw_text,parsed=EXCLUDED.parsed,created_at=NOW(),
         observation_history=prior.observation_history||jsonb_build_array(jsonb_build_object(
           'raw_text',prior.raw_text,'parsed',prior.parsed,'created_at',
           to_char(prior.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')))
   WHERE prior.raw_text IS DISTINCT FROM EXCLUDED.raw_text OR prior.parsed IS DISTINCT FROM EXCLUDED.parsed`,[checkId,engine,rawText,JSON.stringify(parsed),recordedAt]);
}
// The same answer text already saved for a check with another customer question (owner 2026-11-20: answers from an earlier
// check ended up in a check about something else). Returns that other question, or null.
async function answerUsedForOtherQuery(pool,{checkId,rawText,query,owner=false,inviteId=null}){
 if(!owner&&inviteId==null)return null;
 const r=await pool.query(`SELECT c.query FROM growth_free_ai_answers a JOIN growth_free_checks c ON c.id=a.check_id
  WHERE a.check_id<>$1 AND btrim(a.raw_text,E' \t\r\n')=btrim($2,E' \t\r\n') AND btrim(c.query)<>'' AND lower(btrim(c.query))<>lower(btrim($3))
  AND (($4::boolean AND c.access_label='admin') OR ($5::bigint IS NOT NULL AND c.invite_id=$5))
  ORDER BY a.created_at DESC LIMIT 1`,[Number(checkId)||0,String(rawText||''),String(query||''),!!owner,inviteId]);
 return r.rows[0]?r.rows[0].query:null;
}
// Transfer answers only when BOTH result capabilities are presented and the route
// has confirmed the same page, explicit customer question, and market.
// Keep original timestamps; never overwrite an answer already saved in the destination.
async function importAiAnswersFromCheck(pool,{targetCheckId,sourceCheckId}){
 const r=await pool.query(`INSERT INTO growth_free_ai_answers(check_id,engine,raw_text,parsed,created_at)
  SELECT $1,engine,raw_text,parsed,created_at FROM growth_free_ai_answers WHERE check_id=$2
  AND COALESCE(parsed->>'prewrite_baseline','false')<>'true'
  ON CONFLICT(check_id,engine) DO NOTHING RETURNING engine`,[targetCheckId,sourceCheckId]);
 return {imported:r.rows.map(x=>x.engine),count:r.rows.length};
}
async function listAiAnswers(pool,checkId){
 return (await pool.query('SELECT engine,raw_text,parsed,created_at FROM growth_free_ai_answers WHERE check_id=$1 ORDER BY engine',[checkId])).rows;
}
async function listAiAnswerObservations(pool,checkId){
 const {rows}=await pool.query(`SELECT engine,parsed,raw_text,created_at,
   COALESCE(to_jsonb(a)->'observation_history','[]'::jsonb) AS history
   FROM growth_free_ai_answers a WHERE check_id=$1 ORDER BY engine`,[checkId]);
 return rows.flatMap(({engine,parsed,raw_text,created_at,history})=>[
  ...history.map(item=>({engine,parsed:item.parsed,raw_text:item.raw_text,created_at:item.created_at})),
  {engine,parsed,raw_text,created_at}
 ]);
}
const hashToken=t=>crypto.createHash('sha256').update(String(t)).digest('hex');
const INVITE_COLUMNS='id,label,email_lock,max_checks,used_checks,expires_at,revoked_at,last_used_at,created_at';
function inviteStatus(inv,now=Date.now()){
 if(!inv)return 'NOT_FOUND';
 if(inv.revoked_at)return 'REVOKED';
 if(new Date(inv.expires_at).getTime()<=now)return 'EXPIRED';
 if(Number(inv.used_checks)>=Number(inv.max_checks))return 'USED_UP';
 return 'ACTIVE';
}
// The link token is returned once, at creation; it cannot be recovered later.
async function createInvite(pool,{label,emailLock=null,maxChecks,days}){
 const t=token(24);
 const row=(await pool.query(`INSERT INTO growth_free_invites(token_hash,label,email_lock,max_checks,expires_at)
   VALUES ($1,$2,$3,$4,NOW()+make_interval(days=>$5)) RETURNING ${INVITE_COLUMNS}`,[hashToken(t),label,emailLock,maxChecks,days])).rows[0];
 return {...row,token:t};
}
async function getInvite(pool,t){
 if(!/^[A-Za-z0-9_-]{20,80}$/.test(String(t||'')))return null;
 return (await pool.query(`SELECT ${INVITE_COLUMNS} FROM growth_free_invites WHERE token_hash=$1 LIMIT 1`,[hashToken(t)])).rows[0]||null;
}
// Atomic: two simultaneous requests can never use more than max_checks.
async function consumeInvite(pool,id){
 return (await pool.query(`UPDATE growth_free_invites SET used_checks=used_checks+1,last_used_at=NOW()
   WHERE id=$1 AND revoked_at IS NULL AND expires_at>NOW() AND used_checks<max_checks RETURNING ${INVITE_COLUMNS}`,[id])).rows[0]||null;
}
async function refundInvite(pool,id){
 await pool.query('UPDATE growth_free_invites SET used_checks=GREATEST(used_checks-1,0) WHERE id=$1',[id]);
}
async function listInvites(pool){
 return (await pool.query(`SELECT ${INVITE_COLUMNS} FROM growth_free_invites ORDER BY id DESC LIMIT 200`)).rows;
}
async function revokeInvite(pool,id){
 return (await pool.query('UPDATE growth_free_invites SET revoked_at=NOW() WHERE id=$1 AND revoked_at IS NULL RETURNING id',[id])).rows[0]||null;
}

// The latest finished check for this page (owner 2026-11-22: the form offers the existing result instead of starting over).
// owner: any check; else only checks of this invitation.
async function latestDoneFor(pool,{url,inviteId=null,owner=false}){
 if(!owner&&inviteId==null)return null;
 return (await pool.query(`SELECT public_id,access_key,finished_at,published_on::text AS published_on FROM growth_free_checks
   WHERE status='DONE' AND url=$1 AND ($2::boolean OR invite_id=$3) ORDER BY finished_at DESC NULLS LAST LIMIT 1`,[String(url||''),!!owner,inviteId])).rows[0]||null;
}
// Only publication-confirmed checks of the same owner/invitation, exact page and market.
async function treatedQuestions(pool,{url,market=null,owner=false,inviteId=null}){
 if(!owner&&inviteId==null)return [];
 const result=await pool.query(`SELECT query,report->'customer_question'->>'text' AS question FROM growth_free_checks
 WHERE status='DONE' AND published_on IS NOT NULL AND url=$1
 AND COALESCE(market,'null'::jsonb)=$2::jsonb
 AND (($3::boolean AND access_label='admin') OR ($4::bigint IS NOT NULL AND invite_id=$4))`,[url,JSON.stringify(market||null),owner,inviteId]);
 return [...new Set(result.rows.map(r=>r.question||r.query).filter(Boolean))];
}
// Candidate questions for a more specific check (question-choice.cjs), kept with the check: made once, shown again later.
async function saveQuestionChoice(pool,{checkId,choice}){
 await pool.query(`UPDATE growth_free_checks SET report=jsonb_set(COALESCE(report,'{}'::jsonb),'{question_choice}',$2::jsonb) WHERE id=$1 AND status='DONE'`,[checkId,JSON.stringify(choice)]);
}
async function appendContentScore(pool,{checkId,result}){
 const row=(await pool.query(`UPDATE growth_free_checks SET contentscore_history=COALESCE(contentscore_history,'[]'::jsonb)||jsonb_build_array($2::jsonb) WHERE id=$1 AND status='DONE' RETURNING contentscore_history`,[checkId,JSON.stringify(result)])).rows[0];
 return row?row.contentscore_history:null;
}
// Improve without rewriting: one more public text check, kept with the summary of the check.
async function recordNoRewriteTextCheck(pool,id,entry){
 const r=await pool.query(`UPDATE growth_free_checks SET summary=jsonb_set(summary,'{no_rewrite,text_checks}',
   COALESCE(summary#>'{no_rewrite,text_checks}','[]'::jsonb)||$2::jsonb) WHERE id=$1 AND summary ? 'no_rewrite'
   RETURNING summary#>'{no_rewrite,text_checks}' AS checks`,[id,JSON.stringify([entry])]);
 return r.rows[0]?r.rows[0].checks:null;
}

async function recordNoRewriteLinkCheck(pool,id,entry){
 const r=await pool.query(`UPDATE growth_free_checks SET summary=jsonb_set(summary,'{no_rewrite,link_checks}',
   COALESCE(summary#>'{no_rewrite,link_checks}','[]'::jsonb)||$2::jsonb) WHERE id=$1 AND summary ? 'no_rewrite'
   RETURNING summary#>'{no_rewrite,link_checks}' AS checks`,[id,JSON.stringify([entry])]);
 return r.rows[0]?r.rows[0].checks:null;
}
module.exports={saveQuestionChoice,getCheckById,setBrief,recordNoRewriteLinkCheck,recordNoRewriteTextCheck,recordImplementationReport,recordPublicationVerification,appendContentScore,treatedQuestions,saveImplementation,latestDoneFor,answerUsedForOtherQuery,importAiAnswersFromCheck,writesToday,saveSelection,setPublication,dueReminders,claimReminder,markReminder,optOutReminder,saveGscUpload,listGscUploads,claimWriting,releaseWriting,recordWriting,saveAiAnswer,listAiAnswers,listAiAnswerObservations,createInvite,getInvite,consumeInvite,refundInvite,listInvites,revokeInvite,inviteStatus,ensureTables,usage,recentResult,createCheck,setStatus,getCheck,createHireRequest,listLeads,forgetEmail,hashIp,sameKey};
