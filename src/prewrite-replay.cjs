'use strict';
const list=require('./prewrite-list-section.cjs');
const editor=require('./prewrite-editorial.cjs');

// Only a server-loaded brief can supply this snapshot. Never accept pages from the form.
function available(b){
 const s=b?.generation_usage?.snapshot;
 return !!(s?.version===1 && b.ai_quality_check?.ready_for_generation &&
   (b.editorial_status==='review_needed'||(s.pages.length && b.list_section?.checked?.missing?.length)));
}
async function rewrite(previous,{ask,language,keyword,readiness,usage={}}){
 const b=structuredClone(previous);
 const {snapshot:s,editorial_issues:prior=[]}=b.generation_usage;
 const old=b.list_section;
 const missing=old?.checked?.missing||[];
 const trace=[];
 b.generation_usage={...usage,snapshot:s,editorial_issues:trace};
 if(missing.length && s.pages.length){
   const options={publication:true,semanticHeadings:true,pages:s.pages,points:s.points,keyword};
   const draft=await ask('list_retry',list.prompt({...options,keyword,language,retryIds:missing}),list.draftSchema);
   if(draft){
     const review=await list.review(draft,options,p=>ask('list_review',p,list.reviewSchema),missing);
     review.items=review.items.filter(row=>missing.includes(row.point_id));
     const added=list.verify(review,options);
     if(added.items.length){
       old.items.push(...added.items);
       old.items.sort((a,b)=>a.point_id-b.point_id);
       old.formatVersion=2;
       old.h2 ||= added.h2;
       old.checked.kept=(old.checked.kept||0)+added.checked.kept;
       old.checked.missing=missing.filter(id=>!added.items.some(row=>row.point_id===id));
       for(const row of added.items)if(old.checked.gaps)delete old.checked.gaps[row.point_id];
       if(!old.checked.missing.length){
         delete old.checked.issue;
         delete old.checked.reason;
         delete old.checked.failures;
       }
       s.citations.push(...review.items.filter(row=>added.items.some(x=>x.point_id===row.point_id)).flatMap(row=>row.sentences));
     }
   }
 }
 if(b.editorial_status==='review_needed'){
   const candidate=structuredClone(b);
   const reason=await editor.finish(candidate,language,[...s.pages,...s.own],ask,s.citations,trace,prior);
   if(['checked','revised'].includes(candidate.editorial_status)){
     candidate.ai_quality_check=readiness(candidate,keyword);
     if(candidate.ai_quality_check.ready_for_generation)return candidate;
   }
   b.generation_usage.editorial_reason=reason||'readiness';
   if(!trace.length)b.generation_usage.editorial_issues=prior;
 }
 return b;
}
module.exports={available,rewrite};
