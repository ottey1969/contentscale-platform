'use strict';
const {createHash}=require('node:crypto');
const version=row=>createHash('sha256').update(JSON.stringify([row.id,row.status,row.brief_json])).digest('hex');
const editable=row=>!!row?.brief_json && (row.status==='open'||(row.status==='failed' &&
  row.brief_json.content_decision && row.brief_json.ai_quality_check?.ready_for_generation===false));

// Enumerate editorial fields on the server. Neither the original data nor a client path is trusted as a patch.
function fields(b) {
  const items=[];
  function add(group,index,key,limit,fallback=''){
    const item=index===null?b[group]:b[group]?.[index];
    const value=item?.[key]??fallback;
    if(typeof value!=='string'||value.length>limit)return;
    items.push({name:[group,index,key].filter(v=>v!==null).join('.'),group,index,key,limit,value,
      ...(group==='paa_questions'?{question:item.q}:{})});
  }
  add('meta_package',null,'seo_title',300);
  add('meta_package',null,'meta_description',1000);
  add('meta_package',null,'h1',350,b.recommended_title_h1);
  add('opening_passage',null,'direct_answer',4000);
  add('ai_answer',null,'direct_answer',4000);
  const outline=b.definitive_outline?.length?'definitive_outline':'page_blueprint';
  for(const [group,keys] of [[outline,['h2','purpose']],['paa_questions',['a']]]){
    if(!Array.isArray(b[group]))continue;
    b[group].forEach((item,i)=>{
      if(!item||typeof item!=='object'||Array.isArray(item))return;
      for(const key of keys)add(group,i,key,key==='h2'?350:4000);
    });
  }
  return items;
}
function describe(row){
  if(!editable(row))return null;
  return {version:version(row),fields:fields(row.brief_json)};
}

async function save(pool,id,body,res){
  const reject=status=>res.status(status).json({success:false});
  const row=(await pool.query('SELECT id,status,keyword,language,brief_json FROM prewrite_briefs WHERE id=$1 AND client_id IS NULL AND public_access_hash IS NOT NULL',[id])).rows[0];
  if(!row)return reject(404);
  if(!editable(row)||version(row)!==body?.version)return reject(409);
  const changes=body?.changes;
  if(!changes||typeof changes!=='object'||Array.isArray(changes)||!Object.keys(changes).length)return reject(400);
  const b=structuredClone(row.brief_json);
  const allowed=new Map(fields(b).map(f=>[f.name,f]));
  for(const [name,raw] of Object.entries(changes)){
    const f=allowed.get(name);
    if(!f||typeof raw!=='string'||!raw.trim()||raw.length>f.limit||/<[^>]+>|https?:\/\/|^insufficient_data$/i.test(raw.trim()))return reject(400);
    const {group,index,key}=f;
    if(index===null && !b[group])b[group]={};
    const item=index===null?b[group]:b[group][index];
    if(!item||typeof item!=='object'||Array.isArray(item))return reject(400);
    item[key]=raw.trim();
    if(key==='h1')b.recommended_title_h1=item[key];
    if(group==='paa_questions' && Array.isArray(b.paa_source_review)){
      b.paa_source_review=b.paa_source_review.filter(r=>r.question!==item.q);
    }
  }
  if(Object.keys(changes).some(name=>name.startsWith('meta_package.'))){
    const quality=require('./prewrite-quality.cjs');
    b.metadata_review={issues:quality.metadataIssues(b.meta_package,row.keyword,new Date().getUTCFullYear())};
    const rec=b.meta_package.recommendations;
    if(rec?.status==='proposed')for(const dest of [rec.open_graph,rec.twitter]){
      if(dest){ dest.title=b.meta_package.seo_title; dest.description=b.meta_package.meta_description; }
    }
  }
  if(Array.isArray(b.click_review?.rows))b.click_review=require('./prewrite-click-review.cjs').refreshReview(b);
  const result=await pool.query(`UPDATE prewrite_briefs SET brief_json=$2::jsonb WHERE id=$1 AND brief_json=$3::jsonb
    AND status=$4 AND client_id IS NULL AND public_access_hash IS NOT NULL`,[id,JSON.stringify(b),JSON.stringify(row.brief_json),row.status]);
  if(!result.rowCount)return reject(409);
  return res.json({success:true});
}
module.exports={describe,save};
