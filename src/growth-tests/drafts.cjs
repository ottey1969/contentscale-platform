'use strict';
// Draft core answers for microsemantics tests (owner 2026-12-07: "everything automatic, I only review"). During the
// baseline the server writes one draft per test page from the page's own text only, checks it, and the owner approves
// or edits it. Nothing reaches the site here: publishing is a separate owner action after the baseline.
const R=require('./rules.cjs');
const norm=t=>String(t||'').replace(/\s+/g,' ').trim();
const words=t=>norm(t).split(' ').filter(Boolean).length;
const LIMITS={MIN_WORDS:30,MAX_WORDS:80,PAGE_CHARS:12000};

// A leading label of an answer paragraph ("Kort antwoord:", "Kort gezegd:", "Short answer:", "Respuesta corta:").
const LABEL=/^(kort antwoord|kort gezegd|in het kort|short answer|in short|respuesta corta|en resumen|en pocas palabras)\s*:\s*/i;
const labelOf=t=>{const m=LABEL.exec(norm(t));return m?norm(t).slice(0,m[0].trimEnd().length):''};
// The new answer keeps the label of the paragraph it replaces: the test compares the page outside the answer, so a
// label left on the page but missing from the saved answer would read as a change of a frozen part.
function withLabel(before,after){
 const lb=labelOf(before),a=norm(after),la=labelOf(a);
 if(!lb)return la?norm(a.slice(la.length)):a;
 return lb+' '+(la?norm(a.slice(la.length)):a);
}
const numbersOf=t=>(norm(t).match(/\d+(?:[.,]\d+)*/g)||[]);
// Problems of an answer the owner would have to fix; an empty list means it can be approved as it is.
function issues({before,after,pageText,question}){
 const out=[],a=norm(after);
 if(!a)return ['empty'];
 if(R.coreAnswerIssue(before,a))out.push('not different enough from the current answer');
 const n=words(a.replace(LABEL,''));
 if(n<LIMITS.MIN_WORDS)out.push('too short ('+n+' words; at least '+LIMITS.MIN_WORDS+')');
 if(n>LIMITS.MAX_WORDS)out.push('too long ('+n+' words; at most '+LIMITS.MAX_WORDS+')');
 if(/https?:\/\/|www\.|<a\s/i.test(a))out.push('contains a link (links are a frozen part of the test)');
 if(/\b(dit artikel|deze gids|this article|this guide|este art[ií]culo|esta gu[ií]a)\b/i.test(a))out.push('announces the article instead of answering');
 const page=norm(pageText);
 const unknown=numbersOf(a).filter(x=>!page.includes(x));
 if(unknown.length)out.push('numbers that are not on the page: '+[...new Set(unknown)].join(', '));
 if(labelOf(before)&&!a.startsWith(labelOf(before)))out.push('must start with “'+labelOf(before)+'” like the current answer');
 return out;
}
function prompt({question,before,pageText,language}){
 return [
  'You rewrite ONE answer paragraph of a web page so that Google AI Overviews can quote it.',
  'Language: '+(language||'nl')+' (write the paragraph in this language).',
  'Search question: '+question,
  'Rules:',
  '- 40 to 60 words, one paragraph, plain text, no links, no markdown.',
  '- The first sentence answers the question directly and names its subject (e.g. "X is …").',
  '- Then the 2 or 3 key points the page itself gives.',
  '- Use ONLY facts that are in the page text below. Add no numbers, names, prices or claims that are not there.',
  '- No introduction such as "in this article".',
  labelOf(before)?'- Start with exactly: "'+labelOf(before)+'"':'- Do not start with a label.',
  'Return JSON only: {"answer":"..."}',
  'CURRENT ANSWER PARAGRAPH:',norm(before),
  'PAGE TEXT:',norm(pageText).slice(0,LIMITS.PAGE_CHARS)
 ].join('\n');
}
// The JSON object is taken from the reply even when the model wraps it in a fence or a sentence.
const parse=raw=>{const t=String(raw||''),a=t.indexOf('{'),b=t.lastIndexOf('}');if(a<0||b<a)return '';try{const j=JSON.parse(t.slice(a,b+1));return norm(j&&j.answer)}catch{return ''}};
// One draft: asked once, asked again with the problems when there are any; the best attempt is kept with its problems.
async function writeDraft(input,{generate}){
 let best=null;
 for(let i=0;i<2;i++){
  let raw='';try{raw=await generate(prompt(input)+(best&&best.issues.length?'\nYOUR PREVIOUS ANSWER HAD THESE PROBLEMS, fix them: '+best.issues.join('; ')+'\nPREVIOUS ANSWER: '+best.draft:''))}catch{continue}
  const text=parse(raw);if(!text)continue;const draft=withLabel(input.before,text);
  const found=issues({...input,after:draft});
  if(!best||found.length<best.issues.length)best={draft,issues:found};
  if(!found.length)break;
 }
 return best||{draft:'',issues:['no answer from the AI']};
}
// Gemini (the platform's own key). The key never leaves the server and never appears in an error.
function gemini({apiKey=process.env.GEMINI_API_KEY,model=process.env.GEMINI_MODEL_BRIEF||'gemini-2.5-flash',fetchImpl=global.fetch}={}){
 if(!apiKey)return null;
 return async text=>{
  const r=await fetchImpl('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent?key='+encodeURIComponent(apiKey),{method:'POST',
   headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(35000),
   body:JSON.stringify({contents:[{role:'user',parts:[{text}]}],generationConfig:{temperature:0.2,maxOutputTokens:2048,responseMimeType:'application/json',thinkingConfig:{thinkingBudget:0}}})});
  if(!r.ok)throw Error('AI HTTP '+r.status);
  const j=await r.json();return (j.candidates?.[0]?.content?.parts||[]).map(x=>x.text||'').join('');
 };
}
module.exports={LIMITS,labelOf,withLabel,issues,prompt,writeDraft,gemini};
