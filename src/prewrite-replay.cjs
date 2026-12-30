'use strict';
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
   // The same engine as a new brief and the AI Writer Lab (owner 2026-12-30), for Pre-Write and Free Growth alike:
   // only the open points, written, checked, judged and repaired; approved items stay as they are.
   const E=require('./section-engine.cjs');
   const lab=s.lab||{};
   const points=(Array.isArray(lab.points)&&lab.points.length?lab.points:E.pointsFromBrief(s.points)).filter(p=>missing.includes(p.id));
   const call=async(prompt,o={})=>{
     const r=await ask(o.json?'list_review':'list_retry',prompt,o.json?undefined:'text');
     if(r==null)throw new Error('unavailable');
     return typeof r==='string'?r:JSON.stringify(r);
   };
   const out=points.length?await E.write({question:keyword,language,points,checked:lab.checked||5,pages:s.pages,facts:lab.facts||[],business:lab.business||'The business that publishes the page',
     nameCompetitors:lab.named!==false,voice:'general',call,promptPageChars:7000,rounds:b.editorial_status==='review_needed'?1:2}):{result:null};
   const added=E.toBrief(out.result,points);
   const open=(out.result?.items||[]).filter(i=>!i.kept&&!i.covered_by);
   s.listFeedback=open.map(i=>({point_id:i.id,sentence:0,rule:(i.reasons||[])[0]||'validation',claim:i.heading||''}));
   old.checked.gaps=Object.fromEntries(missing.map(id=>[id,out.result?(added.checked.gaps||{})[id]||'validation':'review_unavailable']));
   old.checked.reason=out.result?'validation':'review_unavailable';
   if(added.checked.failures?.length)old.checked.failures=added.checked.failures;else delete old.checked.failures;
   if(added.items.length){
     old.items.push(...added.items);
     old.items.sort((a,b)=>a.point_id-b.point_id);
     old.formatVersion=2;
     old.h2 ||= added.h2;
     old.checked.kept=(old.checked.kept||0)+(added.checked.kept||0);
     old.checked.missing=missing.filter(id=>!added.items.some(row=>row.point_id===id));
     for(const row of added.items)if(old.checked.gaps)delete old.checked.gaps[row.point_id];
     if(!old.checked.missing.length){
       delete old.checked.issue;
       delete old.checked.reason;
       delete old.checked.failures;
     }
     s.citations.push(...(out.result?.chosen||[]).flatMap(c=>c.sentences||[]).filter(x=>x&&x.source_url!=='https://own.facts/'));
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
