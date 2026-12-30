'use strict';
const { contains } = require('./prewrite-passage.cjs');

async function retrySearch(search, run) {
  await Promise.all(['statistics','expert_quotes'].map(async kind => {
    const meta = search[kind];
    if (meta?.attempted && !meta.successful && meta.queries?.[0]) await run(kind, meta.queries[0]);
  }));
}

async function recoverExtraction(first, retry) {
  if (first.ok || /budget|cost guard|skipped|quota|429/i.test(first.error)) return first;
  const next = await retry();
  return next?.ok ? next : first;
}

function coverage(meta, candidates, checked, limit, verified) {
  if (verified || !meta.successful) return 0;
  return Math.max(0, Math.min(limit, candidates) - checked);
}

// IDs belong to the submitted questions. Never let a generated rewrite replace a question or an earlier answer.
function mergeAnswers(existing, questions, rows, context, sources = {}, lang = "en", rejected = null, requestedIds = null) {
  const result = Array.isArray(existing) ? existing.slice() : [];
  const used = new Set(), returned=new Set();
  const requested = new Set(Array.isArray(requestedIds)?requestedIds:questions.map((_,i)=>i+1));
  const numbers = s => s.match(/\d+(?:[.,]\d+)*%?/g) || [];
  // Owner 2026-12-18: the reason each answer was dropped, when the caller asks for it.
  const drop = (id, reason) => { if (Array.isArray(rejected) && questions[id-1]) rejected.push({ q: questions[id-1], reason }); };
  for (const row of Array.isArray(rows) ? rows : []) {
    const id = row?.id;
    if (!Number.isInteger(id) || !questions[id-1] || !requested.has(id) || used.has(id)) continue;
    returned.add(id);
    if (preference(questions[id-1])) {
      const pair = comparison(questions[id-1],row.choices,sources[id-1],lang);
      if (pair) { result.push(pair); used.add(id); } else drop(id, 'no_supported_comparison');
      continue;
    }
    if (typeof row.a !== 'string' || typeof row.support !== 'string') { drop(id, 'no_answer'); continue; }
    const a = row.a.trim(), support = row.support.trim();
    if (!a || /^insufficient_data$/i.test(a) || support.length < 8) { drop(id, 'no_answer'); continue; }
    const source = sources[id-1];
    // The same words in the same order; quote and dash styles, markdown and case do not count (src/prewrite-passage.cjs).
    const fromPage = !!source && contains(source.text, support);
    if (!fromPage && (safety(questions[id-1]) || !contains(context, support))) { drop(id, 'support_not_found'); continue; }
    if (safety(questions[id-1])) {
      // A country advisory cannot establish conditions in a named city it never mentions.
      const names = questions[id-1].split(/\s+/).slice(1).filter(w=>/^\p{Lu}/u.test(w))
        .map(w=>w.toLowerCase().replace(/[^\p{L}]/gu,'')).filter(w=>w.length>=3);
      if (names.some(w=>a.toLowerCase().includes(w) && !support.toLowerCase().includes(w))) { drop(id, 'safety_city'); continue; }
      if (/\b(is safe|completely safe|risk.free|is veilig|es segur[oa]|sin riesgo)\b/i.test(a)) { drop(id, 'safety_claim'); continue; }
    }
    if (numbers(a).some(n => !numbers(support).includes(n))) { drop(id, 'new_number'); continue; }
    if (/https?:\/\//i.test(a)) { drop(id, 'url'); continue; }
    result.push({q:questions[id-1],a,...(fromPage ? {source_url:source.url,source_excerpt:support} : {})});
    used.add(id);
  }
  for(const id of requested)if(!returned.has(id))drop(id,'no_answer');
  return result;
}
module.exports = { retrySearch, recoverExtraction, coverage, mergeAnswers };

async function extendStats(candidates, corpus, attempted, search, read) {
  const count = () => [...candidates].filter(u => corpus.has(u)).length;
  if (candidates.size < 8 || count() >= 8) return;
  // A failed batch must not exhaust the remaining candidates. Keep network fan-out bounded.
  let attempts = 0;
  for (let round = 0; round < 2 && count() < 8 && attempts < 12; round++) {
    const fresh = await search(round).catch(() => []);
    const pool = [...new Set([...fresh,...candidates])].filter(u => !attempted.has(u) && !corpus.has(u));
    while (pool.length && count() < 8 && attempts < 12) {
      const batch = pool.splice(0, Math.min(4,12-attempts));
      batch.forEach(u => attempted.add(u));
      attempts += batch.length;
      const pages = await Promise.all(batch.map(async url => {
        try {
          const page = await read(url);
          return page?.url === url ? page : null;
        } catch { return null; }
      }));
      for (const page of pages) {
        if (!page || corpus.has(page.url)) continue;
        candidates.add(page.url);
        corpus.set(page.url,page);
        if (count() >= 8) break;
      }
    }
  }
}

const safety = q => /\b(safe|safety|careful|dangerous|veilig|veiligheid|oppassen|gevaarlijk|segur[oa]|seguridad|cuidado|peligros[oa])\b/i.test(q);
const government = host => /(^|\.)(gov(\.[a-z]{2})?|gob\.[a-z]{2}|travel\.gc\.ca|nederlandwereldwijd\.nl|rijksoverheid\.nl|exteriores\.gob\.es|govt\.nz)$/i.test(host);
async function questionSources(questions, search, read) {
  const cache = new Map();
  const selected = questions.map((q,i)=>({q,i})).sort((a,b)=>Number(safety(b.q))-Number(safety(a.q))).slice(0,3);
  const sources = {};
  await Promise.all(selected.map(async ({q,i}) => {
    const compare = preference(q);
    const suffix = /mooiste|leukste|fijnste/i.test(q) ? 'toerisme activiteiten' :
      /más /i.test(q) ? 'turismo oficial actividades' : 'official tourism activities';
    const query = compare ? q.replace(preferenceWords,'') + ' ' + suffix : q;
    const urls = await search(query,safety(q)).catch(()=>[]);
    const valid = [...new Set(urls)].filter(u=>{
      try {
        const link = new URL(u);
        return link.protocol==='https:' && (!safety(q) || government(link.hostname));
      } catch { return false; }
    });
    const names = q.split(/\s+/).slice(1).filter(w=>/^\p{Lu}/u.test(w))
      .map(w=>w.toLowerCase().replace(/[^\p{L}]/gu,'')).filter(w=>w.length>=3);
    const matches = text => names.filter(name=>text.toLowerCase().includes(name)).length;
    for (const url of valid.slice(0,safety(q) ? 4 : 2)) {
      if (!cache.has(url)) cache.set(url,read(url).catch(()=>null));
      const page = await cache.get(url);
      if (!page?.text || page.url !== url) continue;
      const words = q.toLowerCase().match(/[\p{L}]{4,}/gu) || [];
      const body = page.text.replace(/\s+/g,' ');
      const chunks = body.match(/.{1,650}/gu) || [];
      // Include a contiguous window around place names even across chunk boundaries.
      if(safety(q)) for(const name of names){
        const at=body.toLowerCase().indexOf(name);
        if(at>=0)chunks.push(body.slice(Math.max(0,at-420),at+230));
      }
      const score = s => (safety(q) && /\b(pickpocketing|theft|robbery|muggings|zakkenrollers|berovingen|robos|hurtos)\b/i.test(s) ? 3 : 0) + (compare && /\b(music|culture|hiking|trails|beaches|watersports|muziek|cultuur|wandelen|stranden|música|cultura|senderismo|playas)\b/i.test(s) ? 4 : 0) + 3*matches(s) + words.filter(w=>s.toLowerCase().includes(w)).length;
      // Keep the place and its attraction together even across a chunk boundary.
      const feature = compare && /\b(music|hiking|trails|beaches|water sports|muziek|wandelen|stranden|música|senderismo|playas)\b/i.exec(body);
      const start = feature ? Math.max(0,feature.index-430) : 0;
      const text = feature ? body.slice(start,start+1300) :
        chunks.sort((a,b)=>score(b)-score(a)).slice(0,2).join('\n');
      if (!score(text)) continue;
      if (compare) {
        if (!sources[i]) sources[i]={url,text,others:[]};
        else sources[i].others.push({url,text});
        continue;
      }
      if (!sources[i] || matches(text)>matches(sources[i].text) ||
          (safety(q) && matches(text)===matches(sources[i].text) && score(text)>score(sources[i].text))) sources[i]={url,text};
      if (!safety(q) || matches(text)===names.length) break;
    }
  }));
  return sources;
}
module.exports.extendStats = extendStats;
module.exports.questionSources = questionSources;
// Preference comparisons require evidence for the individual options, never for a universal winner.
const preferenceWords = /\b(nicest|prettiest|most beautiful|mooiste|leukste|fijnste|más bonit[ao]|más hermos[ao])\b/iu;
function preference(q) {
  return !safety(q) && preferenceWords.test(q) &&
    /\b(islands?|eiland(?:en)?|islas?|cities|city|stad|steden|ciudad(?:es)?|beaches|beach|strand(?:en)?|playas?)\b/i.test(q);
}

function comparison(q, choices, source, lang) {
  if (!Array.isArray(choices) || !source) return null;
  const pages = [source,...(source.others || [])];
  const references = [], options = [], interests = [];
  const norm = s => s.normalize('NFC').toLowerCase().replace(/\s+/g,' ').trim();
  for (const choice of choices.slice(0,4)) {
    if (![choice?.name,choice?.interest,choice?.support].every(v=>typeof v==='string' && v.trim())) continue;
    const name=choice.name.trim(), interest=choice.interest.trim(), support=choice.support.trim();
    if (name.length>60 || interest.length>80 || support.length<12 || support.length>450) continue;
    if (/https?:|[\d<>]|[!?]/i.test(name+interest) || preferenceWords.test(interest)) continue;
    const page = pages.find(p=>p.text.includes(support));
    if (!page || !norm(support).includes(norm(name)) || !norm(support).includes(norm(interest))) continue;
    if (options.some(n=>norm(n)===norm(name)) || interests.some(i=>norm(i)===norm(interest))) continue;
    options.push(name);
    interests.push(interest);
    references.push({url:page.url,excerpt:support});
    if (options.length===2) break;
  }
  if (options.length===1 && choices.length===1) {
    const place=options[0], interest=interests[0];
    const single={
      en:`If you enjoy ${interest}, consider ${place}.`,
      nl:`Als je van ${interest} houdt, overweeg dan ${place}.`,
      es:`Si buscas ${interest}, considera ${place}.`
    };
    return {q,a:single[lang]||single.en,references};
  }
  if (options.length!==2) return null;
  const [a,b]=options, [x,y]=interests;
  const answers={
    en:`Choose ${a} for ${x}. Consider ${b} if you prefer ${y}.`,
    nl:`Kies ${a} voor ${x}. Voor ${y} past ${b} beter bij je.`,
    es:`Elige ${a} si buscas ${x}. Si prefieres ${y}, considera ${b}.`
  };
  return {q,a:answers[lang]||answers.en,references};
}
module.exports.preference = preference;

// Only use precautions explicitly present in the fetched government advisory.
// A guessed URL, a search snippet or a country name in navigation is never evidence.
async function travelPrecautions(q, language, read) {
  if (language !== 'en') return null;
  // Canadian advice distinguishes specific markets from general country risks.
  if(/^(?:how safe is mindelo|is mindelo(?:,? (?:cape|cabo) verde)? safe)(?:,? (?:cape|cabo) verde)?\??$/i.test(q.trim())){
    const url='https://travel.gc.ca/destinations/cabo-verde';
    const page=await read(url).catch(()=>null);
    if(page?.url!==url || !page.text)return null;
    const body=page.text.replace(/\s+/g,' ');
    const excerpt=body.match(/Petty crime, such as pickpocketing and bag snatching, occurs frequently\..{0,250}?Theft notably occurs in crowded public areas such as:.{0,180}?outdoor markets, especially: on the island of São Vicente, including in Mindelo\b.{0,160}?keep your personal belongings, including your passport and other travel documents, in a secure place/i)?.[0];
    if(!excerpt)return null;
    return {q,url,excerpt,a:'At outdoor markets in Mindelo, watch for pickpocketing and bag snatching. Keep your belongings and travel documents secure.'};
  }
  const match = /^(?:what should (?:i|we) (?:be careful of|watch out for)|what to watch out for) in ([a-z]+(?:[ -][a-z]+){0,4})\??$/i.exec(q.trim());
  if (!match) return null;
  const country = match[1].toLowerCase();
  const url = 'https://www.gov.uk/foreign-travel-advice/'+country.replace(/ /g,'-')+'/safety-and-security';
  const page = await read(url).catch(()=>null);
  if (page?.url !== url || !page.text) return null;
  const body = page.text.replace(/\s+/g,' ');
  const sentence = body.match(/(?:the crime rate in |crime in )[^.!?]{1,320}[.!?]/gi)?.find(line =>
    ['the crime rate in ','crime in '].some(prefix=>
      [' is ',' can ',' includes ', ','].some(ending=>line.toLowerCase().startsWith(prefix+country+ending))) &&
    /\b(?:can include|includes|such as)\b/i.test(line) &&
    !/\b(no|not|never|without)\b/i.test(line));
  if (!sentence) return null;
  const risks = sentence.match(/\b(?:pickpocketing|bag snatching|muggings|burglary)\b/gi);
  if (!risks?.length) return null;
  const start = body.indexOf(sentence);
  const section = body.slice(start,start+900);
  const actions = [
    ['keeping your belongings in sight at bars and restaurants','Keep your belongings in sight at bars and restaurants.'],
    ['avoiding unlit and isolated areas after dark','Avoid unlit and isolated areas after dark.'],
    ['leaving valuables somewhere secure','Store valuables somewhere secure.']
  ];
  const action = actions.find(([phrase])=>{
    const at = section.toLowerCase().indexOf(phrase);
    return at >= sentence.length && !/\b(?:not|never|avoid|stop)\s*$/i.test(section.slice(0,at));
  });
  if (!action) return null;
  const end = section.toLowerCase().indexOf(action[0])+action[0].length;
  return {q, url, excerpt:section.slice(0,end),
    a:'Watch out for '+risks.slice(0,2).join(' and ').toLowerCase()+'. '+action[1]};
}
module.exports.travelPrecautions = travelPrecautions;

// Only an incidental, unconstrained destination preference in an activity guide can be optional.
// Keep explicit customer questions, comparisons, safety and practical constraints mandatory.
// Being cited by AI (the topic) versus citing AI output as a source (APA, MLA, "cite ChatGPT").
const beCited = /\b(?:cited|citations?|cite[ds]? by|geciteerd|citaties?|citad[oa]s?|citaci[oó]n(?:es)?|referenc\w*|mentioned|vermeld\w*|mencion\w*)\b/u;
const citeAi = /\b(?:cite|citing|citeer\w*|citar|referenc\w* to)\s+(?:an?\s+|the\s+|een\s+|un[ao]?\s+|la\s+|el\s+)?(?:ai|chatgpt|gpt|llm|generative|gegenereerd\w*|generad\w*|ia)\b|\b(?:apa|mla|harvard|chicago)\b/u;
function classifyQuestions(questions, topic, brief) {
  const normalized=s=>String(s||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const seed=normalized(topic);
  const guide=/\b(things to do|what to do|attractions|wat te doen|bezienswaardigheden|qué hacer|que hacer|actividades)\b/.test(seed)
    && !/\b(best|nicest|prettiest|beautiful|choose|compare|versus|vs|beste|mooiste|leukste|fijnste|mejor|bonita|hermosa)\b/.test(seed);
  const explicit=[brief.customer_question?.text,brief.prewrite_ai_answer_research?.ai_question?.text,
    brief.ai_system_evidence?.ai_question].map(normalized);
  const optional=[],required=[];
  for(const q of questions){
    const text=normalized(q);
    const simple=/^(?:which|what) is the (?:nicest|prettiest|most beautiful) (?:[\p{L}]+ ){0,4}(?:island|city|beach)(?: (?:of|in) [\p{L} ]+)?$/u.test(text)
      || /^(?:wat|welk|welke) (?:is )?(?:het |de )?(?:mooiste|leukste|fijnste) (?:[\p{L}]+ ){0,4}(?:eiland|stad|strand)(?: (?:van|in) [\p{L} ]+)?$/u.test(text)
      || /^cuál es (?:la|el) (?:isla|ciudad|playa) más (?:bonita|hermosa)(?: de [\p{L} ]+)?$/u.test(text);
    const constrained=/\b(for|with|without|safe\w*|crime|price|cost|cheap\w*|health|accessible|danger\w*|risk\w*|voor|met|veilig\w*|prijs|kosten|para|con|segur\w*|precio)\b/u.test(text);
    // Owner 2026-12-29 (free Pre-Write "How do I get my website cited in AI answers?"): "How to cite an AI generated
    // answer?" is a student's question about referencing AI output, not about being cited by AI. It never blocks the brief.
    if (beCited.test(seed) && !citeAi.test(seed) && citeAi.test(text) && !explicit.includes(text)) { optional.push(q); continue; }
    (guide && simple && !constrained && preference(q) && !explicit.includes(text) ? optional : required).push(q);
  }
  return {optional,required};
}
module.exports.classifyQuestions=classifyQuestions;

// For an unqualified country-wide preference, look up a concrete activity on the tourism board's page.
// Do not infer suitability from separate mentions in navigation, or supply a ranking.
async function islandAdvice(q,language,read) {
  if (language!=='en'||!/^(?:which|what) is the (?:nicest|prettiest|most beautiful) (?:(?:cape|cabo) verde island|island in (?:cape|cabo) verde)\??$/i.test(q.trim())) return null;
  const url='https://www.visit-caboverde.com/en/islands/sao-vicente-island';
  const page=await read(url).catch(()=>null);
  if(page?.url!==url || typeof page.text!=='string')return null;
  const body=page.text.replace(/\s+/g,' ');
  const evidence=body.match(/São Vicente is a place filled with history, great music\b/i);
  if(!evidence)return null;
  const local=body.slice(evidence.index,evidence.index+400).match(/^.*?rugged mountains that rise over Mindelo/i);
  const excerpt=local?.[0]||evidence[0];
  const a='If you enjoy music and history, São Vicente is a good choice.'+
    (local?' In Mindelo, you can combine a city visit with views of the surrounding mountains.':'');
  return {q,url,excerpt,a};
}
module.exports.islandAdvice=islandAdvice;

function activityIntent(keyword, intent, formats) {
  if(intent.primary!=='commercial' || (formats.shop_count>=3 && formats.shop_count*2>=formats.rows_seen) ||
     !/\b(things to do|what to do|wat te doen|qué hacer|que hacer)\b/i.test(keyword) ||
     /\b(book|booking|buy|hire|tickets?|prices?|tours?|compare|versus|vs|kopen|boeken|prijzen|reservar|entradas|precios|comprar)\b/i.test(keyword))return intent;
  return {...intent,primary:'informational',secondary:'commercial',secondary_intents:['commercial'],conflict:null,
    evidence:[...intent.evidence,'Activity discovery query. Plan the visit first, compare paid options second.']};
}
module.exports.activityIntent=activityIntent;

// A People Also Ask question about another subject (owner 2026-12-18, "content at scale": Google asked "Is scale AI still
// growing?", about the company Scale AI). The model marks such a question {"id":n,"off_topic":true}; it is accepted only when
// the question lacks a main word of the keyword, so a hard question about the topic itself ("How much does content at scale
// cost?") can never be set aside this way.
const { coreWords } = require('./prewrite-existing-page.cjs');
function offTopic(questions, rows, keyword) {
  const fold = s => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const list = s => fold(s).split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 3);
  const core = coreWords(list(keyword));
  if (!core.length) return [];
  const out = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const q = Number.isInteger(row?.id) ? questions[row.id - 1] : null;
    if (!q || row.off_topic !== true || out.some(x => x.q === q)) continue;
    const text = ' ' + list(q).join(' ') + ' ';
    const missing = core.filter(w => !text.includes(' ' + w.slice(0, 6)));
    if (missing.length) out.push({ q, reason: String(row.reason || '').replace(/\s+/g, ' ').trim().slice(0, 160), missing });
  }
  return out;
}
module.exports.offTopic = offTopic;
