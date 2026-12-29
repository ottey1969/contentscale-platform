'use strict';
const list=require('./prewrite-list-section.cjs');
const editor=require('./prewrite-editorial.cjs');

// Apply after editorial review so a partial draft remains editable and retryable.
function incomplete(b){
 const check=b?.list_section?.checked;
 return !!(check?.missing?.length || (check?.issue==='unavailable' && !b.list_section.items?.length));
}
function finalize(b){
 const q=b.ai_quality_check;
 if(q && incomplete(b)){
   b.ai_quality_check={...q,list_section:false,ready_for_generation:false,
     missing:[...new Set([...(q.missing||[]),'list_section'])]};
   // A previous score describes only the base checks.
   delete b.ai_quality_check.readiness_score;
 }
 return b;
}

// Only a server-loaded brief can supply this snapshot. Never accept pages from the form.
function available(b){
 const s=b?.generation_usage?.snapshot;
 const q=b?.ai_quality_check;
 const listOnly=incomplete(b)&&q?.missing?.length===1&&q.missing[0]==='list_section';
 return !!(s?.version===1 && (q?.ready_for_generation || listOnly) &&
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
   const options={publication:true,semanticHeadings:true,pages:s.pages,points:s.points,keyword,feedback:s.listFeedback||[]};
   const draft=await ask('list_retry',list.prompt({...options,keyword,language,retryIds:missing}),list.draftSchema);
   if(!draft){
     old.checked.gaps=Object.fromEntries(missing.map(id=>[id,'review_unavailable']));
     old.checked.reason='review_unavailable';
     delete old.checked.failures;
   }else{
     const judge=p=>ask('list_review',p,list.reviewSchema);
     const review=await list.review(draft,options,judge,missing);
     // Reserve the remaining calls for editorial review when it is pending.
     if(review.feedback?.length && b.editorial_status!=='review_needed'){
       for(const id of Object.keys(review.gaps))if(!missing.includes(Number(id)))delete review.gaps[id];
       await list.retryMissing(review,options,judge,(retryIds,locked,feedback)=>
         ask('list_retry',list.prompt({...options,language,retryIds,locked,feedback}),list.draftSchema));
     }
     review.items=review.items.filter(row=>missing.includes(row.point_id));
     const added=list.verify(review,options);
     s.listFeedback=list.mergeFeedback(added.checked.missing,review.feedback,options.feedback);
     old.checked.gaps=Object.fromEntries(missing.map(id=>[id,
       review.gaps[id] || 'validation']));
     old.checked.reason=review.reason;
     old.checked.failures=review.failures.filter(f=>missing.includes(f.point) && !added.items.some(x=>x.point_id===f.point));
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
   if(['checked','revised'].includes(candidate.editorial_status)||reason==='partial_repair'){
     candidate.ai_quality_check=readiness(candidate,keyword);
     if(candidate.ai_quality_check.ready_for_generation){
       if(reason==='partial_repair'){
         candidate.generation_usage.editorial_issues=trace.filter(x=>!x.resolved);
         candidate.generation_usage.editorial_reason=reason;
       }
       return finalize(candidate);
     }
     for(const issue of trace)delete issue.resolved;
     b.generation_usage.editorial_reason='readiness';
   }else b.generation_usage.editorial_reason=reason||'readiness';
   if(!trace.length)b.generation_usage.editorial_issues=prior;
 }
 if(readiness)b.ai_quality_check=readiness(b,keyword);
 return finalize(b);
}
module.exports={available,rewrite,finalize,incomplete};
