'use strict';

const { createHash } = require('node:crypto');
const { pricingEvidenceUrl } = require('./prewrite-quality.cjs');
const { parse } = require('parse5');
const { validateUrl, fetchPublicGrowthHtml } = require('./growth-public-html-reader.cjs');
const { isBotCheck } = require('./gsc-report/site-audit.cjs');
const { resolveTarget, editorInstructions, registerRoutes } = require('./prewrite-implementation.cjs');
const weeklyLimit = require('./free-weekly-limit.cjs');
const { ownerSessionValid } = require('./owner-session.cjs');
const aiFetch = require('./prewrite-ai-fetch.cjs');
const research = require('../public/prewrite-ai-answer-research.js');
const { countryLanguage } = require('./country-language.cjs');

const ROOT = '/free-pre-write';
const API = '/api/free-pre-write';
const hash = value => createHash('sha256').update(value).digest('hex');
const texts = {
  en: ['Free Pre-Write Brief', 'Website', 'Topic or customer question', 'Search country', 'Generate brief', 'Save this private URL to reopen your report.', 'Research in progress…', 'Research could not be completed.', 'Open in Free Growth', 'Copy or download this brief for External AI', 'Proof & History', 'Paste at least 200 characters of approved page text', 'Approve text', 'Implementation Report (JSON)', 'Save report', 'Confirm publication', 'Verify live page', 'Saved', 'Verification pending', 'Open an earlier report', 'Private report URL', 'Open'],
  nl: ['Free Pre-Write Brief', 'Website', 'Onderwerp of klantvraag', 'Land voor zoekonderzoek', 'Maak een brief', 'Bewaar deze privélink om uw rapport opnieuw te openen.', 'Onderzoek loopt…', 'Het onderzoek kon niet worden afgerond.', 'Open in Free Growth', 'Kopieer of download deze brief voor externe AI', 'Bewijs en historie', 'Plak minstens 200 tekens goedgekeurde paginatekst', 'Keur tekst goed', 'Implementatierapport (JSON)', 'Sla rapport op', 'Bevestig publicatie', 'Verifieer de livepagina', 'Opgeslagen', 'Verificatie in afwachting', 'Open een eerder rapport', 'Privélink naar rapport', 'Open'],
  es: ['Free Pre-Write Brief', 'Sitio web', 'Tema o pregunta del cliente', 'País de búsqueda', 'Generar brief', 'Guarde este enlace privado para volver a abrir el informe.', 'Investigación en curso…', 'No se pudo completar la investigación.', 'Abrir en Free Growth', 'Copie o descargue este brief para la IA externa', 'Evidencias e historial', 'Pegue al menos 200 caracteres de texto aprobado', 'Aprobar texto', 'Informe de implementación (JSON)', 'Guardar informe', 'Confirmar publicación', 'Verificar página publicada', 'Guardado', 'Verificación pendiente', 'Abrir un informe anterior', 'Enlace privado del informe', 'Abrir']
};
// The intent follows the live Google results first; the owner corrects it afterwards, on the result (owner 2026-11-28),
// with the professional term next to the plain words.
const intentLabels = {
  en: ['Correct the search intent', 'Automatic (follows Google)', 'Informational: learn or understand', 'Commercial: compare options before buying', 'Transactional: buy, hire or use a tool', 'Navigational: find a specific website'],
  nl: ['Corrigeer de zoekintentie', 'Automatisch (volgt Google)', 'Informatief: leren of begrijpen', 'Commercieel: opties vergelijken vóór aankoop', 'Transactioneel: kopen, inhuren of een tool gebruiken', 'Navigatie: een bepaalde website vinden'],
  es: ['Corregir la intención de búsqueda', 'Automática (sigue a Google)', 'Informacional: aprender o entender', 'Comercial: comparar opciones antes de comprar', 'Transaccional: comprar, contratar o usar una herramienta', 'Navegacional: encontrar un sitio web concreto']
};
// The five AI systems, as in the Tracker (owner 2026-11-28: "ai systemen wel").
const aiEngines = ['google_aio', 'chatgpt', 'perplexity', 'claude', 'copilot'];
const aiLabels = {
  en: ['AI answers (optional)', 'Ask the question in each AI system and paste the complete answer with its sources. Without answers, Google AI, Perplexity and Claude are checked automatically.', 'Question you asked the AI systems', 'Which Google source?', 'Not checked', 'Google AI Overview', 'Gemini', 'No AI Overview shown', 'Google AI Overview or Gemini', 'ChatGPT Search', 'Perplexity', 'Claude', 'Microsoft Copilot'],
  nl: ['AI-antwoorden (optioneel)', 'Stel de vraag in elk AI-systeem en plak het volledige antwoord met de bronnen. Zonder antwoorden worden Google AI, Perplexity en Claude automatisch gecontroleerd.', 'Vraag die u aan de AI-systemen stelde', 'Welke Google-bron?', 'Niet gecontroleerd', 'Google AI-overzicht', 'Gemini', 'Geen AI-overzicht getoond', 'Google AI-overzicht of Gemini', 'ChatGPT Search', 'Perplexity', 'Claude', 'Microsoft Copilot'],
  es: ['Respuestas de IA (opcional)', 'Haga la pregunta en cada sistema de IA y pegue la respuesta completa con sus fuentes. Sin respuestas, Google AI, Perplexity y Claude se comprueban automáticamente.', 'Pregunta que hizo a los sistemas de IA', '¿Qué fuente de Google?', 'No comprobado', 'Google AI Overview', 'Gemini', 'No se mostró AI Overview', 'Google AI Overview o Gemini', 'ChatGPT Search', 'Perplexity', 'Claude', 'Microsoft Copilot']
};
// The exact research prompt of the Tracker Pre-Write, filled in for the question, ready to copy (owner 2026-11-28).
const promptLabels = {
  en: ['Prompt to paste into each AI system', 'Copy prompt', 'Copied. Paste it into each AI system and paste the full answer below.', 'Select the text and copy it with Ctrl+C / Cmd+C.'],
  nl: ['Prompt om in elk AI-systeem te plakken', 'Kopieer prompt', 'Gekopieerd. Plak hem in elk AI-systeem en plak het volledige antwoord hieronder.', 'Selecteer de tekst en kopieer met Ctrl+C / Cmd+C.'],
  es: ['Prompt para pegar en cada sistema de IA', 'Copiar prompt', 'Copiado. Péguelo en cada sistema de IA y pegue la respuesta completa abajo.', 'Seleccione el texto y cópielo con Ctrl+C / Cmd+C.']
};
// The owner's fetch buttons, one per AI system and one for all (owner 2026-11-28). Hidden for visitors.
const fetchLabels = {
  en: ['Fetch automatically', 'Fetch all answers', 'Fetching…', 'Not connected (no API key): paste the answer above by hand.', 'Could not fetch', 'Fill in the question or the topic first.', 'Asks each connected AI system the question above and fills in its answer with the sources it cites. Owner only.', 'Paste the answer above by hand.'],
  nl: ['Automatisch ophalen', 'Alle antwoorden ophalen', 'Bezig met ophalen…', 'Niet gekoppeld (geen API-sleutel): plak het antwoord hierboven met de hand.', 'Ophalen mislukt', 'Vul eerst de vraag of het onderwerp in.', 'Stelt de vraag hierboven aan elk gekoppeld AI-systeem en vult het antwoord in met de bronnen die het noemt. Alleen voor de eigenaar.', 'Plak het antwoord hierboven met de hand.'],
  es: ['Obtener automáticamente', 'Obtener todas las respuestas', 'Obteniendo…', 'No conectado (sin clave API): pegue la respuesta arriba a mano.', 'No se pudo obtener', 'Escriba primero la pregunta o el tema.', 'Hace la pregunta de arriba a cada sistema de IA conectado y rellena su respuesta con las fuentes que cita. Solo para el propietario.', 'Pegue la respuesta arriba a mano.']
};
const googleMissing = { en: "Choose where the Google answer comes from (Google AI Overview or Gemini), or leave the field empty.", nl: "Kies waar het Google-antwoord vandaan komt (Google AI Overview of Gemini), of laat het veld leeg.", es: "Elija de dónde viene la respuesta de Google (Google AI Overview o Gemini), o deja el campo vacío." };
function aiFields(lang) {
  const l = aiLabels[lang];
  const p = promptLabels[lang];
  const f = fetchLabels[lang];
  const sources = ['', 'ai_overview', 'gemini', 'no_ai_overview'].map((value, index) => `<option value="${value}">${l[4 + index]}</option>`).join('');
  return `<fieldset class="ai"><legend>${l[0]}</legend><p>${l[1]}</p><label>${l[2]}<input name="ai-question" maxlength="300"></label>
    <label>${p[0]}<textarea class="ai-prompt" rows="12" readonly></textarea></label><p><button type="button" class="ai-prompt-copy">${p[1]}</button> <span class="ai-prompt-status" role="status"></span></p>
    <label>${l[3]}<select name="google-source" data-missing="${googleMissing[lang]}">${sources}</select></label>
    <p class="ai-fetch-row" hidden><button type="button" class="ai-fetch-all">${f[1]}</button> <span>${f[6]}</span></p>
    ${aiEngines.map((engine, index) => `<label>${l[8 + index]}<textarea name="ai-${engine}" rows="4" maxlength="12000"></textarea></label><p class="ai-fetch-row" hidden><button type="button" class="ai-fetch" data-engine="${engine}">${f[0]}</button> <span class="ai-fetch-note" data-engine="${engine}" role="status"></span></p>`).join('')}</fieldset>`;
}
// The AI systems a brief really checks (owner 2026-12-11: no AI filled in, do not show it): the pasted answers, plus
// Perplexity when the generator fetches it because its answer was left empty.
function aiChecked(manual = {}, env = process.env) {
  return aiEngines.filter(engine => (typeof manual[engine] === 'string' && manual[engine].trim()) || (engine === 'perplexity' && env.PERPLEXITY_API_KEY)
    || (engine === 'google_aio' && env.GEMINI_API_KEY && manual.google_source !== 'no_ai_overview'));
}
// When the Perplexity answer is empty, it is fetched here with the same research prompt as the owner's buttons, in the
// language of the search country (owner 2026-12-12: answers came back in English or German). The generator then reads it
// as the Perplexity answer and makes no bare-keyword call of its own. A failed fetch changes nothing: the generator keeps
// its own fallback. Perplexity stays a fallback: a pasted answer is never replaced.
// The language of the brief: the website's market (es./nl.), otherwise the search country when the brief supports its
// language, otherwise the language of the page (owner 2026-12-12: "language": "en" while nl was chosen). A search
// language chosen in the form wins over all of these: language and market need not be the same.
function briefLanguageOf({ market, region, language, searchLanguage }) {
  if (Object.hasOwn(texts, searchLanguage || '')) return searchLanguage;
  if (market) return market.language;
  const byCountry = countryLanguage(region);
  return Object.hasOwn(texts, byCountry) ? byCountry : language;
}
async function withPerplexityAnswer(manual, { keyword, region, language, searchLanguage, env = process.env, fetchAiAnswer = aiFetch.fetchAiAnswer } = {}) {
  if (!manual || (typeof manual.perplexity === 'string' && manual.perplexity.trim()) || !env.PERPLEXITY_API_KEY) return manual;
  const question = (manual.ai_question || keyword || '').trim();
  if (!question) return manual;
  try {
    const out = await fetchAiAnswer('perplexity', question, { env, language: (Object.hasOwn(texts, searchLanguage || '') ? searchLanguage : '') || countryLanguage(region) || language || '', country: String(region || '').toLowerCase() });
    return out && out.status === 'SUCCESS' && typeof out.text === 'string' && out.text.trim()
      ? { ...manual, perplexity: out.text.trim().slice(0, 12000), automatic: { ...(manual.automatic || {}), perplexity: String(out.provider || 'Perplexity API') } } : manual;
  } catch { return manual; }
}
// Owner 2026-12-18: "Gemini kan ook automatisch". An empty Google answer is fetched the same way: the Google AI Overview
// when Google shows one and its text can be read, otherwise Gemini with Google Search (src/prewrite-ai-fetch.cjs labels
// which). A pasted answer, or "no AI Overview" chosen by hand, is never replaced.
async function withGoogleAnswer(manual, { keyword, region, language, searchLanguage, env = process.env, fetchAiAnswer = aiFetch.fetchAiAnswer } = {}) {
  if (!manual || (typeof manual.google_aio === 'string' && manual.google_aio.trim()) || manual.google_source === 'no_ai_overview' || !env.GEMINI_API_KEY) return manual;
  const question = (manual.ai_question || keyword || '').trim();
  if (!question) return manual;
  try {
    const out = await fetchAiAnswer('google_aio', question, { env, language: (Object.hasOwn(texts, searchLanguage || '') ? searchLanguage : '') || countryLanguage(region) || language || '', country: String(region || '').toLowerCase() });
    if (!(out && out.status === 'SUCCESS' && typeof out.text === 'string' && out.text.trim())) return manual;
    return { ...manual, google_aio: out.text.trim().slice(0, 12000), google_source: out.google_source === 'ai_overview' ? 'ai_overview' : 'gemini',
      automatic: { ...(manual.automatic || {}), google_aio: String(out.provider || 'Gemini with Google Search') } };
  } catch { return manual; }
}
// Owner 2026-12-29 ("Claude automatisch meenemen"): an empty Claude answer is fetched too (Claude with web search), the
// third system that can be read without a person; a pasted answer is never replaced. Off with PREWRITE_FREE_CLAUDE=0.
async function withClaudeAnswer(manual, { keyword, region, language, searchLanguage, env = process.env, fetchAiAnswer = aiFetch.fetchAiAnswer } = {}) {
  if (!manual || (typeof manual.claude === 'string' && manual.claude.trim()) || !env.ANTHROPIC_API_KEY || env.PREWRITE_FREE_CLAUDE === '0') return manual;
  const question = (manual.ai_question || keyword || '').trim();
  if (!question) return manual;
  try {
    const out = await fetchAiAnswer('claude', question, { env, language: (Object.hasOwn(texts, searchLanguage || '') ? searchLanguage : '') || countryLanguage(region) || language || '', country: String(region || '').toLowerCase() });
    return out && out.status === 'SUCCESS' && typeof out.text === 'string' && out.text.trim()
      ? { ...manual, claude: out.text.trim().slice(0, 12000), automatic: { ...(manual.automatic || {}), claude: String(out.provider || 'Claude with web search') } } : manual;
  } catch { return manual; }
}
// The fallbacks at the same time, so the brief does not wait for each.
async function withAutomaticAnswers(manual, options = {}) {
  const [px, google, claude] = await Promise.all([withPerplexityAnswer(manual, options), withGoogleAnswer(manual, options), withClaudeAnswer(manual, options)]);
  if (!px || !google) return px || google;
  return { ...px, google_aio: google.google_aio, google_source: google.google_source, claude: (claude && claude.claude) || px.claude,
    automatic: { ...(px.automatic || {}), ...(google.automatic || {}), ...((claude && claude.automatic && claude.automatic.claude) ? { claude: claude.automatic.claude } : {}) } };
}
function manualEvidence(raw) {
  if (raw == null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) return null;
  const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
  const out = { ai_question: text(raw.ai_question, 300), google_source: ['ai_overview', 'gemini', 'no_ai_overview'].includes(raw.google_source) ? raw.google_source : '' };
  for (const engine of aiEngines) out[engine] = research.salvageAnswer(text(raw[engine], 12000));
  if (out.ai_question) out.ai_question_source = 'free_pre_write_owner';
  return out;
}
const intents = ['', 'informational', 'commercial', 'transactional', 'navigational'];
// The brief in plain words, above Copy brief and Download (owner 2026-11-29: "er moet eerst iets staan zodat ik het kan
// lezen en begrijpen, want de copy is JSON" and "een editor is niet altijd een AI").
const seedTexts = {
  en: { edit: 'Search keyword', original: 'Original search keyword', suggested: 'Related searches observed on Google', keep: 'Keep the current keyword', refresh: 'Changing the keyword starts new research. The previous report stays available and its AI answers are kept with that report.' },
  nl: { edit: 'Zoekwoord', original: 'Oorspronkelijk zoekwoord', suggested: 'Gerelateerde zoekopdrachten uit Google', keep: 'Behoud het huidige zoekwoord', refresh: 'Een ander zoekwoord start nieuw onderzoek. Het vorige rapport blijft beschikbaar met de bijbehorende AI-antwoorden.' },
  es: { edit: 'Palabra clave', original: 'Palabra clave original', suggested: 'Búsquedas relacionadas observadas en Google', keep: 'Mantener la palabra clave actual', refresh: 'Cambiar la palabra clave inicia una nueva investigación. El informe anterior conserva sus respuestas de IA y sigue disponible.' }
};
const qualityTexts = {
  en: { gaps: 'Evidence and recommendations', metadata: 'Proposed metadata', canonical: 'Proposed canonical URL', observed: 'Evidence available', proposed: 'Recommendation', limited: 'Limited evidence',
    categories: ['Content', 'Search intent', 'Entities', 'Competitors', 'AI answers and citations', 'First-party offers', 'Practical steps', 'Supporting sources', 'Conversion'] },
  nl: { gaps: 'Bewijs en aanbevelingen', metadata: 'Voorgestelde metadata', canonical: 'Voorgestelde canonieke URL', observed: 'Bewijs beschikbaar', proposed: 'Aanbeveling', limited: 'Beperkt bewijs',
    categories: ['Inhoud', 'Zoekintentie', 'Entiteiten', 'Concurrenten', 'AI-antwoorden en citaten', 'Eigen aanbod', 'Praktische stappen', 'Ondersteunende bronnen', 'Conversie'] },
  es: { gaps: 'Evidencias y recomendaciones', metadata: 'Metadatos propuestos', canonical: 'URL canónica propuesta', observed: 'Evidencias disponibles', proposed: 'Recomendación', limited: 'Evidencias limitadas',
    categories: ['Contenido', 'Intención de búsqueda', 'Entidades', 'Competidores', 'Respuestas y citas de IA', 'Ofertas propias', 'Pasos prácticos', 'Fuentes de respaldo', 'Conversión'] }
};
const offerTexts = {
  en: { title: 'Relevant offers from your site', access: 'Open the tool', position: 'Give users access to the tool near the top of the page.', focus: 'Keep the main search intent central. Use up to about a quarter of the page focus for useful complementary content.', image: 'Image brief',
    no_relevant_offer_observed: 'No relevant offer was found on the pages reviewed.', discovery_failed: 'The candidate pages could not be read.', discovery_incomplete: 'Some site evidence is still missing.', relevant_offer_observed: 'These pages were reviewed. Check functionality and access conditions before making claims.' },
  nl: { title: 'Relevante producten en diensten op uw site', access: 'Open het hulpmiddel', position: 'Geef gebruikers bovenaan de pagina toegang tot het hulpmiddel.', focus: 'Houd de belangrijkste zoekintentie centraal. Gebruik maximaal ongeveer een kwart van de pagina voor nuttige aanvullende inhoud.', image: 'Beeldbrief',
    no_relevant_offer_observed: 'Op de bekeken pagina’s is geen relevant aanbod gevonden.', discovery_failed: 'De gevonden pagina’s konden niet worden gelezen.', discovery_incomplete: 'Een deel van het siteonderzoek ontbreekt nog.', relevant_offer_observed: 'Deze pagina’s zijn bekeken. Controleer de werking en toegangsvoorwaarden voordat u er uitspraken over doet.' },
  es: { title: 'Ofertas relevantes de su sitio', access: 'Abrir la herramienta', position: 'Da acceso a la herramienta cerca del inicio de la página.', focus: 'Prioriza la intención principal. Dedica hasta aproximadamente una cuarta parte del enfoque a contenido complementario que resulte útil.', image: 'Guía de imágenes',
    no_relevant_offer_observed: 'No se encontraron ofertas relevantes en las páginas consultadas.', discovery_failed: 'No se pudieron leer las páginas encontradas.', discovery_incomplete: 'Todavía faltan datos del sitio.', relevant_offer_observed: 'Se han consultado estas páginas. Compruebe el funcionamiento y las condiciones de acceso antes de hacer afirmaciones.' }
};
const readableTexts = {
  en: { audience: 'Google shows pages for another audience', audiencePage: 'Your page is for', audienceRanking: 'The ranking pages are for', audienceAdvice: 'Their topics are not advice for your page. Check the page with a search your own customers use.', betterQueries: 'Check your page with one of these searches', changes: 'What to change on your page', where: 'On the page', changeWhy: 'Why', doneWhen: 'Done when', keep: 'Keep as it is', graaf: 'GRAAF ContentScore: fix these on the page', aiNotUsed: "Answer received but not used", newPageCite: "New page: not published yet, so it cannot be cited yet.", citedOther: "Your site is cited, with another page", aiReasons: {"prompt_echo": "The pasted text is the research prompt, not the answer. Paste only the answer of the AI system.", "source_not_chosen": "Choose where this Google answer comes from: Google AI Overview or Gemini.", "source_conflict": "\"No AI Overview shown\" is selected, but there is text in the field.", "too_short": "Too short to be an AI answer.", "placeholder": "This is a placeholder, not an AI answer.", "query_only": "This is only the question, not the answer.", "context_contaminated": "The answer mentions ContentScale’s own workflow, so it came from a chat that knew the task. Ask the question in a new chat."}, intro: 'The brief in plain words, one topic per block, for you and for a writer or editor. Copy brief and Download below give the full brief, which an AI can also use.',
    decision: 'What to do', create: 'New page', expand: 'Expand the existing page', page: 'Page', h1: 'H1 (main heading)', title: 'SEO title', description: 'Meta description', slug: 'Address',
    intent: 'Search intent', opening: 'Start the page with this answer', takeaways: 'Key takeaways', who: 'Who it is for', why: 'Why it matters', facts: 'Quick facts',
    outline: 'Page plan: sections in this order', words: 'about § words', cover: 'Cover', hook: 'Sentence AI systems can quote',
    competitors: 'Competitors: what they have, what they miss, what you add', research: 'Research only: never link to these pages.', has: 'Has', gap: 'Misses', add: 'You add',
    ai: 'AI systems: what they answer and cite', notChecked: 'not researched', recommends: 'Recommends', sources: 'Cites', ownCited: 'Your site cited', yes: 'yes', no: 'no', aiGap: 'What it takes to be cited', citedBy: 'To be cited by §, the page needs:', ourGap: 'Misses on your page', toDo: 'Do',
    links: 'Link to these own pages', external: 'External sources (verified)', entities: 'Entities', core: 'Core: use explicitly', secondary: 'Secondary: where relevant', supporting: 'Supporting: optional', relations: 'How they relate',
    questions: 'Questions to answer on the page', faqIdeas: 'More FAQ ideas', eeat: 'Evidence and trust (E-E-A-T)', trust: 'Trust signals', experience: 'Experience to include', leads: 'Source leads from AI answers: not verified, check before use',
    balance: 'Balanced view', limits: 'Limitations', notFor: 'Not for', compare: 'Comparisons', useCases: 'Use cases', conclusion: 'Conclusion', recap: 'Recap', outlook: 'Outlook', recommendation: 'Recommendation',
    verify: 'Check before you write it down', plan: 'Steps', gain: 'What this page adds', gainOwner: 'your practice', gainSingle: 'only § mentions this', gainNone: 'in none of the AI answers', gainUnder: 'under', review: 'Check before you use this brief', overlap: 'Which AI cites which site', overlapNote: 'Sites cited by more than one AI are the ones to beat (or yours, if one of them is your site).', checkedNumbers: 'Numbers found on a source page', foundOn: 'found on', noOfficial: 'Fewer than 2 official sources were found. Add an official source (government, standards body, official documentation) before you state a fact that needs one.' },
  nl: { audience: 'Google toont pagina’s voor een ander publiek', audiencePage: 'Uw pagina is voor', audienceRanking: 'De pagina’s in Google zijn voor', audienceAdvice: 'Hun onderwerpen zijn geen advies voor uw pagina. Controleer de pagina met een zoekopdracht van uw eigen klanten.', betterQueries: 'Controleer uw pagina met een van deze zoekopdrachten', changes: 'Wat u op uw pagina aanpast', where: 'Op de pagina', changeWhy: 'Waarom', doneWhen: 'Klaar als', keep: 'Laat zoals het is', graaf: 'GRAAF ContentScore: los dit op de pagina op', aiNotUsed: "Antwoord ontvangen maar niet gebruikt", newPageCite: "Nieuwe pagina: nog niet gepubliceerd, dus nog niet te citeren.", citedOther: "Uw site wordt geciteerd, met een andere pagina", aiReasons: {"prompt_echo": "De geplakte tekst is de onderzoeksprompt, niet het antwoord. Plak alleen het antwoord van het AI-systeem.", "source_not_chosen": "Kies waar dit Google-antwoord vandaan komt: Google AI Overview of Gemini.", "source_conflict": "\"Geen AI Overview getoond\" is gekozen, maar er staat tekst in het veld.", "too_short": "Te kort voor een AI-antwoord.", "placeholder": "Dit is een invultekst, geen AI-antwoord.", "query_only": "Dit is alleen de vraag, niet het antwoord.", "context_contaminated": "Het antwoord noemt de werkwijze van ContentScale zelf, dus het kwam uit een chat die de opdracht kende. Stel de vraag in een nieuwe chat."}, intro: 'De brief in gewone woorden, per onderwerp, voor u en voor een schrijver of redacteur. Kopieer brief en Download hieronder geven de volledige brief, die ook een AI kan gebruiken.',
    decision: 'Wat te doen', create: 'Nieuwe pagina', expand: 'Bestaande pagina uitbreiden', page: 'Pagina', h1: 'H1 (hoofdkop)', title: 'SEO-titel', description: 'Metabeschrijving', slug: 'Adres',
    intent: 'Zoekintentie', opening: 'Begin de pagina met dit antwoord', takeaways: 'Belangrijkste punten', who: 'Voor wie', why: 'Waarom het ertoe doet', facts: 'Korte feiten',
    outline: 'Paginaplan: secties in deze volgorde', words: 'ca. § woorden', cover: 'Behandel', hook: 'Zin die AI-systemen kunnen citeren',
    competitors: 'Concurrenten: wat ze hebben, wat ze missen, wat u toevoegt', research: 'Alleen onderzoek: nooit naar deze pagina\'s linken.', has: 'Heeft', gap: 'Mist', add: 'U voegt toe',
    ai: 'AI-systemen: wat ze antwoorden en citeren', notChecked: 'niet onderzocht', recommends: 'Beveelt aan', sources: 'Citeert', ownCited: 'Uw site geciteerd', yes: 'ja', no: 'nee', aiGap: 'Wat nodig is om geciteerd te worden', citedBy: 'Om door § geciteerd te worden, heeft de pagina nodig:', ourGap: 'Ontbreekt op uw pagina', toDo: 'Doe',
    links: 'Link naar deze eigen pagina\'s', external: 'Externe bronnen (gecontroleerd)', entities: 'Entiteiten', core: 'Kern: expliciet gebruiken', secondary: 'Secundair: waar relevant', supporting: 'Ondersteunend: optioneel', relations: 'Hoe ze samenhangen',
    questions: 'Vragen die de pagina beantwoordt', faqIdeas: 'Meer FAQ-ideeën', eeat: 'Bewijs en vertrouwen (E-E-A-T)', trust: 'Vertrouwenssignalen', experience: 'Ervaring om op te nemen', leads: 'Bronnen uit AI-antwoorden: niet gecontroleerd, eerst nakijken',
    balance: 'Eerlijk beeld', limits: 'Beperkingen', notFor: 'Niet voor', compare: 'Vergelijkingen', useCases: 'Toepassingen', conclusion: 'Conclusie', recap: 'Samenvatting', outlook: 'Vooruitblik', recommendation: 'Aanbeveling',
    verify: 'Controleer dit voordat u het opschrijft', plan: 'Stappen', gain: 'Wat deze pagina toevoegt', gainOwner: 'uw praktijk', gainSingle: 'alleen § noemt dit', gainNone: 'staat in geen enkel AI-antwoord', gainUnder: 'onder', review: 'Controleer dit voordat u de brief gebruikt', overlap: 'Welke AI welke site citeert', overlapNote: 'Sites die door meer dan één AI worden geciteerd, zijn de sites om te verslaan (of van u, als er een van u bij zit).', checkedNumbers: 'Getallen gevonden op een bronpagina', foundOn: 'gevonden op', noOfficial: 'Er zijn minder dan 2 officiële bronnen gevonden. Voeg een officiële bron toe (overheid, norminstantie, officiële documentatie) voordat u een feit noemt dat er een nodig heeft.' },
  es: { audience: 'Google muestra páginas para otro público', audiencePage: 'Su página es para', audienceRanking: 'Las páginas de Google son para', audienceAdvice: 'Sus temas no son un consejo para su página. Compruebe la página con una búsqueda de sus propios clientes.', betterQueries: 'Compruebe su página con una de estas búsquedas', changes: 'Qué cambiar en su página', where: 'En la página', changeWhy: 'Por qué', doneWhen: 'Listo cuando', keep: 'Dejar como está', graaf: 'GRAAF ContentScore: corrija esto en la página', aiNotUsed: "Respuesta recibida pero no usada", newPageCite: "Página nueva: aún no publicada, así que todavía no se puede citar.", citedOther: "Su sitio se cita, con otra página", aiReasons: {"prompt_echo": "El texto pegado es el prompt de investigación, no la respuesta. Pegue solo la respuesta del sistema de IA.", "source_not_chosen": "Elija de dónde viene esta respuesta de Google: Google AI Overview o Gemini.", "source_conflict": "Está elegido \"No se mostró AI Overview\", pero hay texto en el campo.", "too_short": "Demasiado corto para ser una respuesta de IA.", "placeholder": "Es un texto de relleno, no una respuesta de IA.", "query_only": "Es solo la pregunta, no la respuesta.", "context_contaminated": "La respuesta menciona el flujo de trabajo de ContentScale, así que viene de un chat que conocía la tarea. Haga la pregunta en un chat nuevo."}, intro: 'El brief en palabras sencillas, un tema por bloque, para usted y para un redactor o editor. Copiar brief y Descargar abajo dan el brief completo, que también puede usar una IA.',
    decision: 'Qué hacer', create: 'Página nueva', expand: 'Ampliar la página existente', page: 'Página', h1: 'H1 (título principal)', title: 'Título SEO', description: 'Meta descripción', slug: 'Dirección',
    intent: 'Intención de búsqueda', opening: 'Empiece la página con esta respuesta', takeaways: 'Puntos clave', who: 'Para quién', why: 'Por qué importa', facts: 'Datos rápidos',
    outline: 'Plan de la página: secciones en este orden', words: 'unas § palabras', cover: 'Tratar', hook: 'Frase que los sistemas de IA pueden citar',
    competitors: 'Competidores: qué tienen, qué les falta, qué añades tú', research: 'Solo investigación: nunca enlazar a estas páginas.', has: 'Tiene', gap: 'Le falta', add: 'Tú añades',
    ai: 'Sistemas de IA: qué responden y qué citan', notChecked: 'no investigado', recommends: 'Recomienda', sources: 'Cita', ownCited: 'Su sitio citado', yes: 'sí', no: 'no', aiGap: 'Qué hace falta para ser citado', citedBy: 'Para que § le cite, la página necesita:', ourGap: 'Falta en su página', toDo: 'Haga',
    links: 'Enlaza a estas páginas propias', external: 'Fuentes externas (verificadas)', entities: 'Entidades', core: 'Núcleo: usar explícitamente', secondary: 'Secundarias: donde encajen', supporting: 'De apoyo: opcional', relations: 'Cómo se relacionan',
    questions: 'Preguntas que responde la página', faqIdeas: 'Más ideas para FAQ', eeat: 'Evidencia y confianza (E-E-A-T)', trust: 'Señales de confianza', experience: 'Experiencia a incluir', leads: 'Fuentes de respuestas de IA: sin verificar, revíselas antes',
    balance: 'Visión equilibrada', limits: 'Limitaciones', notFor: 'No es para', compare: 'Comparaciones', useCases: 'Casos de uso', conclusion: 'Conclusión', recap: 'Resumen', outlook: 'Perspectiva', recommendation: 'Recomendación',
    verify: 'Compruebe esto antes de escribirlo', plan: 'Pasos', gain: 'Lo que aporta esta página', gainOwner: 'su experiencia', gainSingle: 'solo § lo menciona', gainNone: 'no está en ninguna respuesta de IA', gainUnder: 'bajo', review: 'Compruebe esto antes de usar el brief', overlap: 'Qué IA cita qué sitio', overlapNote: 'Los sitios que cita más de una IA son los que hay que superar (o los suyos, si alguno es su sitio).', checkedNumbers: 'Cifras encontradas en una página de origen', foundOn: 'encontrado en', noOfficial: 'Se encontraron menos de 2 fuentes oficiales. Añada una fuente oficial (administración, organismo de normalización, documentación oficial) antes de afirmar un dato que la necesite.' }
};
// A brief that was made but did not pass the quality check (owner 2026-11-28: "WAAR IS DE ZICHTBARE LEESBARE SECTIE … WAAROM?").
// The brief is shown in plain words with the reason; it cannot be approved until a corrected brief passes.
const notPassedTexts = {
  en: { title: 'The brief is ready to read, but it did not pass the quality check.', missing: 'Not yet sufficient', next: 'You can use the brief below as a starting point. Add what is missing, or correct the brief below, before you approve a text.', other: 'another quality point' },
  nl: { title: 'De brief is klaar om te lezen, maar hij is niet door de kwaliteitscontrole gekomen.', missing: 'Nog niet voldoende', next: 'U kunt de brief hieronder als basis gebruiken. Vul aan wat ontbreekt, of corrigeer de brief hieronder, voordat u een tekst goedkeurt.', other: 'een ander kwaliteitspunt' },
  es: { title: 'El brief está listo para leer, pero no superó el control de calidad.', missing: 'Aún no es suficiente', next: 'Puede usar el brief de abajo como punto de partida. Complete lo que falta, o corrija el brief abajo, antes de aprobar un texto.', other: 'otro punto de calidad' }
};
// The readiness checks of the generator, in plain words.
const qualityNames = {
  list_section: ['complete list of verified points', 'volledige lijst met gecontroleerde punten', 'lista completa de puntos verificados'],
  official_sources: ['at least 2 official sources (government, standards body, official documentation)', 'minstens 2 officiële bronnen (overheid, norminstantie, officiële documentatie)', 'al menos 2 fuentes oficiales (administración, organismo de normalización, documentación oficial)'],
  evidence: ['verified evidence', 'gecontroleerd bewijs', 'pruebas verificadas'], evidence_quality: ['quality of the evidence', 'kwaliteit van het bewijs', 'calidad de las pruebas'],
  evidence_research: ['the evidence research', 'het bewijsonderzoek', 'la investigación de pruebas'],
  definitive_outline: ['the page plan (H2 sections)', 'het paginaplan (H2-secties)', 'el plan de la página (secciones H2)'],
  meta_package: ['title, H1 and meta description', 'titel, H1 en metabeschrijving', 'título, H1 y meta descripción'],
  opening_passage: ['the opening answer', 'het openingsantwoord', 'la respuesta inicial'], ai_answer: ['the short answer and key points', 'het korte antwoord en de kernpunten', 'la respuesta corta y los puntos clave'],
  quick_facts: ['quick facts', 'korte feiten', 'datos rápidos'], paa_answers: ['answers to the questions', 'antwoorden op de vragen', 'respuestas a las preguntas'],
  entity_strategy: ['entities', 'entiteiten', 'entidades'], entity_relationships: ['how the entities relate', 'hoe de entiteiten samenhangen', 'cómo se relacionan las entidades'],
  internal_links: ['internal links', 'interne links', 'enlaces internos'], external_links: ['external sources', 'externe bronnen', 'fuentes externas'],
  internal_destination: ['a page on the publisher site to link to', 'een pagina op de site van de uitgever om naar te linken', 'una página del sitio del editor a la que enlazar'],
  ai_evidence_5of5: ['answers of the AI systems', 'antwoorden van de AI-systemen', 'respuestas de los sistemas de IA'],
  balance: ['limitations and comparisons', 'beperkingen en vergelijkingen', 'limitaciones y comparaciones'], use_cases: ['use cases', 'toepassingen', 'casos de uso'],
  conclusion: ['the conclusion', 'de conclusie', 'la conclusión'], action_plan: ['the steps', 'de stappen', 'los pasos']
};
function notPassed(brief) {
  const check = brief && brief.ai_quality_check;
  if (!check || check.ready_for_generation !== false || !brief.content_decision) return null;
  return { missing: (Array.isArray(check.missing) ? check.missing : []).filter(x => typeof x === 'string').slice(0, 20) };
}
// The texts for the page language: the notice and the plain names of the checks.
function notPassedLabels(lang) {
  const i = { en: 0, nl: 1, es: 2 }[lang] ?? 0;
  return { ...(notPassedTexts[lang] || notPassedTexts.en), names: Object.fromEntries(Object.entries(qualityNames).map(([k, v]) => [k, v[i]])) };
}
// What the brief uses now, shown above the correction (owner 2026-11-28: "dan moet ik weten wat het nu was").
const currentIntentTexts = {
  en: { now: 'Current search intent', auto: 'automatic, follows Google', owner: 'corrected by you', also: 'Also', why: 'Why' },
  nl: { now: 'Huidige zoekintentie', auto: 'automatisch, volgt Google', owner: 'door u gecorrigeerd', also: 'Ook', why: 'Waarom' },
  es: { now: 'Intención de búsqueda actual', auto: 'automática, sigue a Google', owner: 'corregida por ti', also: 'También', why: 'Por qué' }
};
// The market in the website address leads (owner 2026-11-29: "de es in de url is leidend; iemand die het niet op Spaans
// zet moet geen last hebben"): an es./nl. subdomain or an /es/ /nl/ first path segment sets the brief's language and
// search country, whatever the form language and country say. Other addresses keep the form's choice.
const MARKETS = { es: 'es', nl: 'nl' };
function marketOf(address) {
  let url;
  try { url = new URL(String(address)); } catch { return null; }
  const sub = url.hostname.toLowerCase().split('.')[0];
  const segment = url.pathname.toLowerCase().split('/')[1] || '';
  const code = Object.hasOwn(MARKETS, sub) && url.hostname.split('.').length > 2 ? sub : Object.hasOwn(MARKETS, segment) ? segment : '';
  return code ? { language: code, region: MARKETS[code] } : null;
}
// The page address the owner wants for a new page (owner 2026-11-28: "de slug moet in het begin worden aangegeven").
// A path on the same site: lower-case letters, digits and hyphens per segment. Empty = the brief proposes one.
function normalizeSlug(raw) {
  const value = String(raw ?? '').trim().toLowerCase();
  if (!value) return '';
  if (/[?#:\\]|\.\./.test(value)) return null;
  const parts = value.replace(/^\/+|\/+$/g, '').split('/');
  if (!parts.length || parts.length > 4 || !parts.every(part => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(part))) return null;
  return '/' + parts.join('/') + '/';
}
const slugTexts = {
  en: ['Page address (slug, optional)', 'For a new page, for example /seo-checker/. Empty: the brief proposes one.', 'Use a path with lower-case letters, digits and hyphens, for example /seo-checker/.'],
  nl: ['Paginaadres (slug, optioneel)', 'Voor een nieuwe pagina, bijvoorbeeld /seo-check/. Leeg: de brief stelt er een voor.', 'Gebruik een pad met kleine letters, cijfers en streepjes, bijvoorbeeld /seo-check/.'],
  es: ['Dirección de la página (slug, opcional)', 'Para una página nueva, por ejemplo /seo-checker/. Vacío: el brief propone una.', 'Use una ruta con minúsculas, números y guiones, por ejemplo /seo-checker/.']
};
const busyTexts = { en: 'Two briefs are being researched right now. Try again in a few minutes.', nl: 'Er worden nu twee briefs onderzocht. Probeer het over een paar minuten opnieuw.', es: 'Ahora se están investigando dos briefs. Inténtelo de nuevo en unos minutos.' };
const dailyTexts = { en: 'Today\'s free briefs are used up. Try again tomorrow.', nl: 'De gratis briefs van vandaag zijn op. Probeer het morgen opnieuw.', es: 'Los briefs gratuitos de hoy se han agotado. Inténtelo mañana.' };
const unavailableTexts = { en: 'The brief service is temporarily unavailable. Your text is kept; try again in a moment.', nl: 'De briefdienst is tijdelijk niet beschikbaar. Uw tekst blijft bewaard; probeer het zo opnieuw.', es: 'El servicio no está disponible temporalmente. Su texto se conserva; inténtelo de nuevo en un momento.' };
// The result page as numbered steps, each saying what it is for (owner 2026-11-28: "onduidelijk approved text, waarom,
// wat moet ik dit voor gebruiken"). The brief to copy comes first, right under the decision.
const workflowTexts = {
  en: { expandReading: 'Research and recommendations for this page', step1: 'Step 1 · Copy or download the brief', step1Why: 'Give this to your writer or paste it into an external AI (ChatGPT, Claude, Gemini). It contains the decision, the page plan and the instructions for writing the page.',
    copy: 'Copy brief', download: 'Download (.txt)', copied: 'Copied. Paste it into your AI or send it to your writer.',
    correct: 'Optional · Correct the search intent', correctWhy: 'Only if the brief misjudged what the searcher wants. Eligible corrections are free. If you need to use your weekly brief, we ask for your email before you continue.',
    step2: 'Step 2 · Approve text for live verification', step2Why: 'Paste one continuous passage of the final page text, 200 to 12,000 characters, then approve it. The direct answer under the H1 is a good example. If the page is already live, copy it there word for word as plain text. Step 4 checks this exact passage.',
    step3: 'Step 3 · Save the Implementation Report (optional)', step3Why: 'The external AI returns a short JSON report after it has made the page (the brief asks for it): what changed, and whether it is published. Paste it here as your record of the change.',
    step4: 'Step 4 · After publishing: confirm and verify', step4Why: 'Once the page is live, confirm the publication (records the date), then verify: ContentScale reads the live page and checks that your approved text is on it. The result appears under Proof & History.' },
  nl: { expandReading: 'Onderzoek en aanbevelingen voor deze pagina', step1: 'Stap 1 · Kopieer of download de brief', step1Why: 'Geef deze aan uw schrijver of plak hem in een externe AI (ChatGPT, Claude, Gemini). Hij bevat het besluit, het paginaplan en de instructies om de pagina te schrijven.',
    copy: 'Kopieer brief', download: 'Download (.txt)', copied: 'Gekopieerd. Plak hem in uw AI of stuur hem naar uw schrijver.',
    correct: 'Optioneel · Corrigeer de zoekintentie', correctWhy: 'Alleen als de brief verkeerd inschat wat de zoeker wil. Een geldige correctie is gratis. Als uw weeklimiet van toepassing is, vragen we eerst om uw e-mailadres.',
    step2: 'Stap 2 · Keur tekst voor de livecontrole goed', step2Why: 'Plak één aaneengesloten passage uit de definitieve paginatekst en keur die goed. Gebruik 200 tot 12.000 tekens, bijvoorbeeld het directe antwoord onder de H1. Staat de pagina al live, kopieer de passage daar woord voor woord als gewone tekst. Stap 4 controleert precies deze passage.',
    step3: 'Stap 3 · Sla het implementatierapport op (optioneel)', step3Why: 'De externe AI geeft na het maken van de pagina een kort JSON-rapport terug (de brief vraagt daarom): wat er veranderd is en of het gepubliceerd is. Plak het hier als vastlegging van de wijziging.',
    step4: 'Stap 4 · Na publicatie: bevestig en verifieer', step4Why: 'Staat de pagina live, bevestig dan de publicatie (legt de datum vast) en verifieer: ContentScale leest de livepagina en controleert dat uw goedgekeurde tekst erop staat. De uitkomst staat onder Bewijs en historie.' },
  es: { expandReading: 'Investigación y recomendaciones para esta página', step1: 'Paso 1 · Copie o descargue el brief', step1Why: 'Déselo a su redactor o péguelo en una IA externa (ChatGPT, Claude, Gemini). Contiene la decisión, el plan de la página y las instrucciones para escribirla.',
    copy: 'Copiar brief', download: 'Descargar (.txt)', copied: 'Copiado. Péguelo en su IA o envíeselo a su redactor.',
    correct: 'Opcional · Corrija la intención de búsqueda', correctWhy: 'Solo si el brief juzgó mal lo que busca el usuario. Las correcciones admitidas son gratuitas. Si se aplica el límite semanal, le pediremos su email antes de continuar.',
    step2: 'Paso 2 · Apruebe el texto para la verificación', step2Why: 'Pegue un fragmento continuo del texto final de la página, de 200 a 12.000 caracteres, y apruébelo. Puede usar la respuesta directa bajo el H1. Si la página ya está publicada, copie el fragmento tal como aparece, en texto plano. El paso 4 comprueba ese fragmento exacto.',
    step3: 'Paso 3 · Guarde el informe de implementación (opcional)', step3Why: 'La IA externa devuelve un breve informe JSON tras crear la página (el brief lo pida): qué cambió y si está publicada. Péguelo aquí como registro del cambio.',
    step4: 'Paso 4 · Tras publicar: confirme y verifique', step4Why: 'Cuando la página esté publicada, confirme la publicación (registra la fecha) y verifique: ContentScale lee la página publicada y comprueba que su texto aprobado está en ella. El resultado aparece en Evidencias e historial.' }
};
const workflowFeedback = {
  en: { awaitingApproval: 'Approve the page text to continue.', awaitingReport: 'Paste the implementation report to save it or confirm publication.', awaitingPublish: 'Publication has not been confirmed in this brief.', verifyLocked: 'Verify live page becomes available after publication is confirmed.', verifyReady: 'Ready to check the live page. Click Verify live page.', publishReport: 'Use the JSON report with status published and the actual UTC publication time.', useConfirm: 'This report says the page is published. Click Confirm publication in step 4 to save it and unlock verification.', pricingBlocked: 'Resolve the missing pricing information in the brief before confirming publication.', approved: '✓ Page text approved and saved.', saved: '✓ Implementation report saved.', published: '✓ Publication recorded.', verified: '✓ Approved text found on the live page.', mismatch: 'The live check ran, but the approved text could not be confirmed.', working: 'Saving…', checking: 'Checking the live page…', short: 'Paste 200 to 12,000 characters of page text here.', json: 'Paste the full JSON object, including the opening and closing braces.', retry: 'Saved. Refresh this page to see the latest status.' },
  nl: { awaitingApproval: 'Keur de paginatekst goed om verder te gaan.', awaitingReport: 'Plak het implementatierapport om het op te slaan of de publicatie te bevestigen.', awaitingPublish: 'De publicatie is in deze brief nog niet bevestigd.', verifyLocked: 'Verifieer de livepagina wordt beschikbaar na bevestiging van de publicatie.', verifyReady: 'Klaar voor controle. Klik op Verifieer de livepagina.', publishReport: 'Gebruik het JSON-rapport met status published en de werkelijke publicatietijd in UTC.', useConfirm: 'Dit rapport vermeldt dat de pagina is gepubliceerd. Klik in stap 4 op Bevestig publicatie om het op te slaan en de livecontrole vrij te geven.', pricingBlocked: 'Vul de ontbrekende prijsinformatie in de brief aan voordat u de publicatie bevestigt.', approved: '✓ Paginatekst goedgekeurd en opgeslagen.', saved: '✓ Implementatierapport opgeslagen.', published: '✓ Publicatie vastgelegd.', verified: '✓ Goedgekeurde tekst gevonden op de livepagina.', mismatch: 'De livecontrole is uitgevoerd, maar de goedgekeurde tekst kon niet worden bevestigd.', working: 'Opslaan…', checking: 'Livepagina controleren…', short: 'Plak hier 200 tot 12.000 tekens paginatekst.', json: 'Plak het volledige JSON-object, inclusief de accolades aan het begin en einde.', retry: 'Opgeslagen. Vernieuw deze pagina om de laatste status te zien.' },
  es: { awaitingApproval: 'Apruebe el texto de la página para continuar.', awaitingReport: 'Pegue el informe para guardarlo o confirmar la publicación.', awaitingPublish: 'La publicación aún no está confirmada en este brief.', verifyLocked: 'Podrá verificar la página después de confirmar la publicación.', verifyReady: 'Ya puede comprobar la página. Haga clic en Verificar página publicada.', publishReport: 'Use el informe JSON con estado published y la hora real de publicación en UTC.', useConfirm: 'Este informe indique que la página está publicada. Haga clic en Confirmar publicación en el paso 4 para guardarlo y habilitar la verificación.', pricingBlocked: 'Complete la información de precios del brief antes de confirmar la publicación.', approved: '✓ Texto aprobado y guardado.', saved: '✓ Informe de implementación guardado.', published: '✓ Publicación registrada.', verified: '✓ Texto aprobado encontrado en la página publicada.', mismatch: 'Se comprobó la página pública, pero no se pudo confirmar el texto aprobado.', working: 'Guardando…', checking: 'Comprobando la página publicada…', short: 'Pegue aquí entre 200 y 12.000 caracteres de texto.', json: 'Pegue el objeto JSON completo, con las llaves de apertura y cierre.', retry: 'Guardado. Recargue esta página para ver el estado actualizado.' }
};
const verificationFeedback = {
  en: { LIVE_PAGE_UNREADABLE: 'The live page could not be read. Check that the exact published URL opens publicly, then click Verify live page again.', APPROVED_TEXT_NOT_FOUND: 'The live page was read, but the approved text did not match. Paste the exact live text in step 2, approve it, then click Verify live page again.', LIVE_PROOF_UNAVAILABLE: 'The check ended without usable proof. Click Verify live page to retry.' },
  nl: { LIVE_PAGE_UNREADABLE: 'De livepagina kon niet worden uitgelezen. Controleer of de exacte publicatie-URL openbaar opent en klik opnieuw op Verifieer de livepagina.', APPROVED_TEXT_NOT_FOUND: 'De livepagina is uitgelezen, maar de goedgekeurde tekst komt niet overeen. Plak de exacte live tekst in stap 2, keur die goed en probeer de livecontrole opnieuw.', LIVE_PROOF_UNAVAILABLE: 'De controle is gestopt zonder bruikbaar bewijs. Klik opnieuw op Verifieer de livepagina.' },
  es: { LIVE_PAGE_UNREADABLE: 'No se pudo leer la página publicada. Compruebe que la URL exacta es pública y vuelva a verificarla.', APPROVED_TEXT_NOT_FOUND: 'Se leyó la página, pero el texto aprobado no coincide. Pegue el texto publicado en el paso 2, apruébelo y vuelva a verificar.', LIVE_PROOF_UNAVAILABLE: 'La comprobación terminó sin pruebas utilizables. Vuelve a pulsar Verificar página publicada.' }
};
// Shown on the form before anyone fills it in (owner 2026-11-28: "niemand hoeft te gokken").
function weeklyNotice(lang, n) {
  if (!n) return '';
  const text = {
    en: [n === 1 ? 'One free brief per person per week.' : `${n} free briefs per person per week.`, 'We check your email address when you submit the form.'],
    nl: [n === 1 ? 'Eén gratis brief per persoon per week.' : `${n} gratis briefs per persoon per week.`, 'Bij het indienen controleren we ook uw e-mailadres.'],
    es: [n === 1 ? 'Un brief gratuito por persona y semana.' : `${n} briefs gratuitos por persona y semana.`, 'Al enviar el formulario también comprobamos su correo electrónico.']
  };
  return text[lang].join(' ');
}
const availabilityTexts = {
  en: { ok: (left, limit) => `Today ${left} of the ${limit} free briefs are still available across all visitors.`,
    daily: limit => `Today's ${limit} free briefs are used up, for all visitors together. You can try again tomorrow.`, owner: 'Owner mode: no limit.' },
  nl: { ok: (left, limit) => `Vandaag nog ${left} van de ${limit} gratis briefs beschikbaar voor alle bezoekers samen.`,
    daily: limit => `De ${limit} gratis briefs van vandaag zijn op, voor alle bezoekers samen. Morgen kan het weer.`, owner: 'Eigenaarsmodus: geen limiet.' },
  es: { ok: (left, limit) => `Hoy quedan ${left} de los ${limit} briefs gratuitos para todos los visitantes en total.`,
    daily: limit => `Los ${limit} briefs gratuitos de hoy se han agotado, para todos los visitantes. Mañana se puede de nuevo.`, owner: 'Modo propietario: sin límite.' }
};
const inputErrors = {
  en: { AI_ANSWERS: 'The AI answers could not be read. Paste plain text into the answer fields.', WEBSITE: 'Enter the full website address, for example https://example.com/.',
    PRICING_URL: 'The pricing page must be a public https page on the same website as above (same domain, no ? or #). Leave the field empty if you have none.',
    LINK: 'This private link is not valid. Reload the page and try again.', TOPIC: 'Enter a topic or customer question (at most 300 characters).',
    COUNTRY: 'Enter the search country as two letters, for example ES.', LANGUAGE: 'The language or intent choice is not valid. Reload the page and try again.',
    EMAIL: 'Enter a valid e-mail address.' },
  nl: { AI_ANSWERS: 'De AI-antwoorden konden niet worden gelezen. Plak gewone tekst in de antwoordvelden.', WEBSITE: 'Vul het volledige websiteadres in, bijvoorbeeld https://voorbeeld.nl/.',
    PRICING_URL: 'De prijspagina moet een openbare https-pagina op dezelfde website zijn als hierboven (zelfde domein, zonder ? of #). Laat het veld leeg als u die niet hebt.',
    LINK: 'Deze privélink is niet geldig. Herlaad de pagina en probeer het opnieuw.', TOPIC: 'Vul een onderwerp of klantvraag in (maximaal 300 tekens).',
    COUNTRY: 'Vul het zoekland in met twee letters, bijvoorbeeld NL.', LANGUAGE: 'De taal- of intentiekeuze is niet geldig. Herlaad de pagina en probeer het opnieuw.',
    EMAIL: 'Vul een geldig e-mailadres in.' },
  es: { AI_ANSWERS: 'No se pudieron leer las respuestas de IA. Pegue texto normal en los campos de respuesta.', WEBSITE: 'Escriba la dirección completa del sitio, por ejemplo https://ejemplo.es/.',
    PRICING_URL: 'La página de precios debe ser una página https pública del mismo sitio web (mismo dominio, sin ? ni #). Deje el campo vacío si no tiene ninguna.',
    LINK: 'Este enlace privado no es válido. Recargue la página e inténtelo de nuevo.', TOPIC: 'Escriba un tema o pregunta del cliente (máximo 300 caracteres).',
    COUNTRY: 'Escriba el país de búsqueda con dos letras, por ejemplo ES.', LANGUAGE: 'La elección de idioma o intención no es válida. Recargue la página e inténtelo de nuevo.',
    EMAIL: 'Escriba un email válido.' }
};
// Owner 2026-11-28: one free brief per person per week, counted on the e-mail address (and the same browser or IP).
// Fields that must be filled in show an asterisk (owner 2026-12-10: "verplicht ... * plaatsen").
// An empty form on request (owner 2026-12-12: "als ik de form leeg wil hebben moet er bovenaan een clear form knop komen").
const clearTexts = { en: ['Clear form', 'Clear every field, including the pasted AI answers?'],
  nl: ['Formulier leegmaken', 'Alle velden leegmaken, ook de geplakte AI-antwoorden?'],
  es: ['Vaciar formulario', '¿Vaciar todos los campos, también las respuestas de IA pegadas?'] };
// The search language next to the country (owner 2026-12-12: "language en market hoeft niet hetzelfde te zijn").
// Only languages the brief is made in; empty = the language of the country.
// The language of the report page itself (owner 2026-12-13: "als ik NL kies moet de taal in NL, wellicht brief language
// toevoegen?"). Default: the language of the brief; a reader who picks another language keeps it (&rl=1 in the link).
const reportLanguageTexts = { en: ['Report language', 'Same as the brief', 'English', 'Dutch', 'Spanish', 'The language of the headings and buttons of your report. The brief itself is written in the search language.'],
  nl: ['Rapporttaal', 'Zelfde als de brief', 'Engels', 'Nederlands', 'Spaans', 'De taal van de kopjes en knoppen van uw rapport. De brief zelf komt in de zoektaal.'],
  es: ['Idioma del informe', 'Igual que el brief', 'Inglés', 'Neerlandés', 'Español', 'El idioma de los títulos y botones de su informe. El brief se escriba en el idioma de búsqueda.'] };
const searchLanguageTexts = { en: ['Search language', 'Same as country', 'English', 'Dutch', 'Spanish',
    'Example: United States + Spanish = Spanish speakers in the United States. The whole brief is written in this language.'],
  nl: ['Zoektaal', 'Zelfde als land', 'Engels', 'Nederlands', 'Spaans',
    'Voorbeeld: Verenigde Staten + Spaans = Spaanstaligen in de Verenigde Staten. De hele brief komt in deze taal.'],
  es: ['Idioma de búsqueda', 'Igual que el país', 'Inglés', 'Neerlandés', 'Español',
    'Ejemplo: Estados Unidos + Español = hispanohablantes en Estados Unidos. Todo el brief se escriba en este idioma.'] };
// The search country as a list of named countries (owner 2026-12-12: "ik zie niet wat te doen"; "ar" is Argentina, not
// Arabia). The Pre-Write country list, names in the language of the page, sorted by name.
const { PREWRITE_REGIONS } = require('./growth-search-locale.cjs');
const countryOptionsCache = new Map();
function countryOptions(lang) {
  if (!countryOptionsCache.has(lang)) {
    let names = null; try { names = new Intl.DisplayNames([lang], { type: 'region' }); } catch {}
    const chosen = { en: 'US', nl: 'NL', es: 'ES' }[lang] || 'US';
    const list = PREWRITE_REGIONS.map(entry => {
      const [code, english] = entry.split(' — ').map(x => x.trim());
      const upper = code.toUpperCase();
      let name = english; try { name = (names && names.of(upper)) || english; } catch {}
      return { code: upper, name };
    }).sort((a, b) => a.name.localeCompare(b.name, lang));
    countryOptionsCache.set(lang, list.map(c => `<option value="${c.code}"${c.code === chosen ? ' selected' : ''}>${esc(c.name)} (${c.code})</option>`).join(''));
  }
  return countryOptionsCache.get(lang);
}
const requiredNote = { en: 'Required field', nl: 'Verplicht veld', es: 'Campo obligatorio' };
const revisionNotice = {
  en: 'Submitting again may count towards your weekly limit.',
  nl: 'Als u opnieuw indient, kan deze aanvraag meetellen voor uw weeklimiet.',
  es: 'Si vuelve a enviar, esta solicitud puede contar para su límite semanal.'
};
const limitTexts = {
  en: ['E-mail address', 'Your e-mail is only used for this limit and is not stored as text.'],
  nl: ['E-mailadres', 'Uw e-mailadres wordt alleen voor deze limiet gebruikt en niet als tekst opgeslagen.'],
  es: ['Email', 'Su email solo se usa para este límite y no se guarda como texto.']
};
// The waiting page follows the real research step (owner 2026-11-28: "nu weet ik niet of het werkt of niet").
const STEP_OF = { website: 1, start: 1, completion: 1, sitemap: 1, serp: 2, competitor_scrape: 3, gemini: 4, gemini_parse: 4,
  quality_gate: 5, unverified_existing_page: 5, evidence_quality_ladder: 5, link_validation: 5, fact_safety: 5, finalize: 5, persistence: 5, complete: 5 };
// Why a free brief stopped (owner 2026-12-10: "Research could not be completed." alone said nothing). Only a short code,
// the step and a hostname are kept: never an error message, prompt or key (internal data stays server-side).
const FAILURE_REASON = /^[A-Z][A-Z0-9_]{1,39}$/;
// The shared daily total counts briefs that were made (owner 2026-12-10: "mislukte niet meetellen"). A brief that stopped
// without one (a stored failure, or an empty brief from before failures were stored) is not counted; a brief that was
// made but did not pass the quality check did cost research and still counts.
const COUNTS_TOWARD_DAILY = "NOT (status = 'failed' AND (brief_json ? 'failure' OR brief_json = '{}'::jsonb))";
// Quotation marks around the whole topic are a Google exact-phrase operator: a full question in quotes has no results
// (owner 2026-12-10, stopped at step 2). Only the wrapping quotes go; quotes inside the topic stay.
const WRAPPING_QUOTES = /^[\s"'\u201C\u201D\u201E\u2018\u2019\u00AB\u00BB]+|[\s"'\u201C\u201D\u201E\u2018\u2019\u00AB\u00BB]+$/g;
function cleanTopic(value) { return String(value || '').replace(WRAPPING_QUOTES, '').trim(); }
function failureOf(error, stage) {
  const reason = [error?.reason, error?.code].map(value => String(value || '')).find(value => FAILURE_REASON.test(value)) || 'UNKNOWN';
  const at = Object.hasOwn(STEP_OF, error?.stage) ? error.stage : Object.hasOwn(STEP_OF, stage) ? stage : 'website';
  const host = String(error?.redirected_to || '').toLowerCase();
  return { stage: at, reason, ...(/^[a-z0-9.-]{1,253}$/.test(host) ? { redirected_to: host } : {}) };
}
function publicFailure(failure) {
  if (!failure || typeof failure !== 'object') return { stage: 'website', step: 1, reason: 'UNKNOWN' };
  const clean = failureOf(failure, failure.stage);
  return { stage: clean.stage, step: STEP_OF[clean.stage] || 1, reason: clean.reason, ...(clean.redirected_to ? { redirected_to: clean.redirected_to } : {}) };
}
// The shared generator answers in the Tracker's HTTP shape. A free brief has no browser waiting for that answer, so a
// refusal (no Google results, Gemini parse, ...) is kept and raised here instead of disappearing in an empty json().
function generatorResponse() {
  const res = {
    code: 200, body: null,
    status(code) { this.code = Number(code) || 500; return this; },
    json(body) { this.body = body; return this; },
    check() {
      if (this.code < 400) return;
      const body = this.body && typeof this.body === 'object' ? this.body : {};
      throw Object.assign(Error('Generator refused'), { code: 'GENERATOR_REFUSED', stage: body.stage,
        reason: FAILURE_REASON.test(String(body.code || '')) ? body.code : 'HTTP_' + this.code });
    }
  };
  return res;
}
const failureTexts = {
  en: { blocked: 'This website does not let automated tools read its homepage, so the research could not start. Try another website, or ask the site owner to allow it.',
    notFound: 'The homepage of this website was not found. Check the address.',
    otherDomain: 'The homepage forwards to another domain (§). Start again with that address.',
    unreachable: 'The website could not be reached or did not answer in time. Try again in a few minutes.',
    noResults: 'Google showed no results for this topic. Use a shorter search phrase, the way a customer types it into Google, without quotation marks.',
    googleUnavailable: 'The Google results could not be fetched right now. Try again in a few minutes.',
    unverifiedTarget: 'The selected existing page could not be verified. No edit recommendation was saved.',
    step: 'The research stopped at step §. Try again; if it happens again, contact us.', retry: 'Start again' },
  nl: { blocked: 'Deze website laat geautomatiseerde tools de homepage niet lezen, dus het onderzoek kon niet starten. Probeer een andere website, of vraag de eigenaar dit toe te staan.',
    notFound: 'De homepage van deze website is niet gevonden. Controleer het adres.',
    otherDomain: 'De homepage stuurt door naar een ander domein (§). Begin opnieuw met dat adres.',
    unreachable: 'De website was niet bereikbaar of antwoordde niet op tijd. Probeer het over een paar minuten opnieuw.',
    noResults: 'Google gaf geen resultaten voor dit onderwerp. Gebruik een kortere zoekterm, zoals een klant die in Google typt, zonder aanhalingstekens.',
    googleUnavailable: 'De Google-resultaten konden nu niet worden opgehaald. Probeer het over een paar minuten opnieuw.',
    unverifiedTarget: 'De gekozen bestaande pagina kon niet worden geverifieerd. Er is geen wijzigingsadvies opgeslagen.',
    step: 'Het onderzoek stopte bij stap §. Probeer het opnieuw; gebeurt het weer, neem dan contact met ons op.', retry: 'Opnieuw beginnen' },
  es: { blocked: 'Este sitio web no permite que herramientas automáticas lean su página de inicio, así que la investigación no pudo empezar. Pruebe con otro sitio o pida al propietario que lo permita.',
    notFound: 'No se encontró la página de inicio de este sitio. Compruebe la dirección.',
    otherDomain: 'La página de inicio redirige a otro dominio (§). Empiece de nuevo con esa dirección.',
    unreachable: 'No se pudo acceder al sitio web o no respondió a tiempo. Inténtelo de nuevo en unos minutos.',
    noResults: 'Google no mostró resultados para este tema. Use una frase de búsqueda más corta, como la escribiría un cliente en Google, sin comillas.',
    googleUnavailable: 'No se pudieron obtener los resultados de Google en este momento. Inténtelo de nuevo en unos minutos.',
    unverifiedTarget: 'No se pudo verificar la página existente seleccionada. No se guardó ninguna recomendación de edición.',
    step: 'La investigación se detuvo en el paso §. Inténtelo de nuevo; si vuelva a ocurrir, contáctenos.', retry: 'Empezar de nuevo' }
};
const stepTexts = {
  en: ['Reading your website (the sitemap is found automatically)', 'Checking Google results', 'Reading the pages that rank', 'Writing the brief with AI', 'Checking facts, links and quality', 'Step § of 5', 'Still working… this usually takes 1 to 3 minutes.', 'Checking Google results and AI answers (§)'],
  nl: ['Uw website lezen (de sitemap wordt vanzelf gevonden)', 'Google-resultaten bekijken', 'De pagina’s lezen die goed scoren', 'De brief schrijven met AI', 'Feiten, links en kwaliteit controleren', 'Stap § van 5', 'Bezig… dit duurt meestal 1 tot 3 minuten.', 'Google-resultaten en AI-antwoorden bekijken (§)'],
  es: ['Leyendo su sitio web (el sitemap se encuentra solo)', 'Revisando los resultados de Google', 'Leyendo las páginas que posicionan', 'Escribiendo el brief con IA', 'Comprobando datos, enlaces y calidad', 'Paso § de 5', 'Trabajando… suele tardar de 1 a 3 minutos.', 'Revisando los resultados de Google y las respuestas de IA (§)']
};
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const credentials = req => /^Bearer ([a-f0-9]{64})$/.exec(req.get('authorization') || '')?.[1];
// Script versions follow the file content (owner 2026-12-11): a fixed ?v= kept browsers on an old script after a deploy.
const assetVersions = new Map();
function assetVersion(file) {
  if (!assetVersions.has(file)) {
    let v = 'dev';
    try { v = require('node:crypto').createHash('sha256').update(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'public', file))).digest('hex').slice(0, 12); } catch {}
    assetVersions.set(file, v);
  }
  return assetVersions.get(file);
}
// The owner opens any public brief by id with an authenticated session: only a hash of each private key is stored.
// Owner decision 2026-12-30: name competitors (attributed, nofollow link) or leave them out; the default depends on who asks.
const competitorTexts = {
  en: ['Competitors in the brief', 'Default (yours: name them; clients: leave out)', 'Name them (attributed, nofollow link)', 'Leave them out'],
  nl: ['Concurrenten in de brief', 'Standaard (eigen site: noemen; klanten: weglaten)', 'Noemen (toegeschreven, nofollow-link)', 'Weglaten'],
  es: ['Competidores en el brief', 'Predeterminado (propio: nombrarlos; clientes: omitirlos)', 'Nombrarlos (atribuidos, enlace nofollow)', 'Omitirlos']
};
const ownerBriefId = req => { const v = String(req.query?.owner_id || ''); return /^\d{1,12}$/.test(v) && ownerSessionValid(req) ? Number(v) : null; };
const escHtml = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Plain status for the owner list (owner 2026-12-11: "waarom op open en sommigen op finished"): "open" is a finished brief;
// with a website it still waits for approval, research only has nothing left to do.
// Reassess archived research-only results on read, without opening any approval or publication path.
function researchQuestions(row) {
  const b=row.brief_json,check=b?.ai_quality_check;
  if(row.status!=='failed'||row.public_site!==null||!b?.content_decision||check?.ready_for_generation!==false||
     !Array.isArray(check.missing)||!check.missing.includes('paa_answers')||
     !Array.isArray(check.unanswered_questions)||!check.unanswered_questions.length)return null;
  const {required,optional}=require('./prewrite-recovery.cjs').classifyQuestions(check.unanswered_questions,row.keyword,b);
  if(!optional.length)return null;
  const missing=check.missing.filter(key=>key!=='paa_answers'||required.length);
  return {...check,missing,unanswered_questions:required,optional_questions:[...new Set([...(check.optional_questions||[]),...optional])],
    paa_answers:required.length===0,ready_for_generation:!missing.length,...(!missing.length?{readiness_score:100}:{})};
}
function ownerStatus(row) {
  if (['open','failed'].includes(row.status) && row.editorial_status==='review_needed') return ['not-passed', 'Made – not passed'];
  if(researchQuestions(row)?.ready_for_generation)return ['done','Done'];
  if (row.status === 'generating') return ['running', 'Running'];
  if (row.status === 'open' && (row.list_check?.missing?.length || row.list_check?.issue==='unavailable'))
    return ['not-passed', 'Made – not passed'];
  if (row.status === 'open') return row.public_site ? ['ready', 'Ready to approve'] : ['done', 'Done'];
  if (row.status === 'approved') return ['approved', 'Approved'];
  if (row.status === 'published') return ['published', 'Published'];
  if (row.status === 'failed') return notPassed(row.brief_json) ? ['not-passed', 'Made – not passed'] : ['failed', 'Failed'];
  return ['other', String(row.status || '')];
}
const ownerOpenUrl = row => '/free-pre-write/r?' + new URLSearchParams({ lang: Object.hasOwn(texts, row.language) ? row.language : 'en', owner_id: String(row.id) });
function ownerBriefsPage(briefs) {
  const head = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>ContentScale — Pre-Write briefs</title><style>body{margin:0;background:#0f172a;color:#e2e8f0;font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}main{max-width:1200px;margin:auto;padding:28px 20px}
h1{margin:0 0 4px;font-size:1.6rem}a{color:#a5b4fc}.muted{color:#94a3b8;font-size:14px}.wrap{overflow-x:auto;margin-top:16px}table{width:100%;border-collapse:collapse;background:#1e293b;border:1px solid #334155;border-radius:10px}
th,td{padding:9px 10px;border-bottom:1px solid #334155;text-align:left;vertical-align:top}th{color:#94a3b8;font-size:13px;font-weight:600}td.kw{font-weight:600;color:#fff;max-width:420px}
.st{display:inline-block;padding:2px 8px;border-radius:99px;font-size:12px;background:#334155}.st-done,.st-approved,.st-published{background:#065f46}.st-ready{background:#92400e}.st-not-passed{background:#9a3412}.st-failed{background:#7f1d1d}.st-running{background:#1e3a8a}
.open{display:inline-block;background:#4338ca;color:#fff;text-decoration:none;padding:6px 10px;border-radius:7px;font-weight:700;white-space:nowrap}.acts{white-space:nowrap}.del{background:transparent;color:#fca5a5;border:1px solid #7f1d1d;padding:5px 9px;border-radius:7px;font-weight:600;cursor:pointer;margin-left:6px}.del:hover{background:#7f1d1d;color:#fff}.del:disabled{opacity:.5;cursor:progress}.share{color:#a5b4fc;border-color:#4338ca}.share:hover{background:#4338ca}</style></head><body><main>
<p class="muted"><a href="/owner">← Owner overview</a></p><h1>Pre-Write briefs</h1>`;
  if (!briefs) return head + '<p class="muted">Sign in on the <a href="/owner">owner overview</a> first.</p></main></body></html>';
  const rows = briefs.map(b => `<tr><td>${escHtml(b.created_at.slice(0, 16).replace('T', ' '))} UTC</td><td class="kw">${escHtml(b.keyword)}</td>
<td>${b.website ? `<a href="${escHtml(b.website)}" rel="noopener noreferrer" target="_blank">${escHtml(b.website)}</a>` : '<span class="muted">Research only</span>'}</td>
<td>${escHtml(String(b.language || '').toUpperCase())} · ${escHtml(String(b.region || '').toUpperCase())}</td><td><span class="st st-${escHtml(b.state)}" title="${escHtml(b.status)}">${escHtml(b.status_label)}</span></td>
<td class="acts"><a class="open" href="${escHtml(b.open_url)}">Open</a> ${['ready','done','not-passed'].includes(b.state)?'<a class="open" href="'+escHtml(b.open_url)+'&amp;edit=1">Edit</a> ':''}<button class="del share" data-share="${b.id}">Share link</button> <button class="del" data-delete="${b.id}" data-keyword="${escHtml(b.keyword)}">Delete</button></td></tr>`).join('');
  return head + `<p class="muted">${briefs.length} brief${briefs.length === 1 ? '' : 's'}, newest first (at most 500). Edit saves changes to the existing brief. Approved and published briefs are locked.</p>
<div class="wrap"><table><thead><tr><th>Date</th><th>Seed keyword</th><th>Website</th><th>Language · market</th><th>Status</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="6" class="muted">No briefs yet.</td></tr>'}</tbody></table></div>
<script>document.addEventListener('click',async function(e){var s=e.target.closest('[data-share]');if(!s)return;s.disabled=true;
try{var r=await fetch('/api/free-pre-write/owner/briefs/'+s.dataset.share+'/share',{method:'POST',credentials:'same-origin',headers:{'X-Owner-Edit':'1'}});if(!r.ok)throw Error();
var u=location.origin+(await r.json()).url;try{await navigator.clipboard.writeText(u);s.textContent='Link copied'}catch(x){prompt('Share link (anyone with it can read this brief):',u)}}
catch(x){alert('Could not make a share link. Sign in again on /owner and retry.')}finally{s.disabled=false}});
document.addEventListener('click',async function(e){var b=e.target.closest('[data-delete]');if(!b)return;
if(!confirm('Delete the brief for \u201C'+b.dataset.keyword+'\u201D? This cannot be undone.'))return;b.disabled=true;
try{var r=await fetch('/api/free-pre-write/owner/briefs/'+b.dataset.delete+'/delete',{method:'POST',credentials:'same-origin'});if(!r.ok)throw Error();b.closest('tr').remove()}
catch(x){b.disabled=false;alert('Delete failed. Sign in again on /owner and retry.')}});</script></main></body></html>`;
}

// Prefill from Free Growth (owner 2026-12-05): the site, the researched question and, for an expansion, the exact path.
// Only an http(s) site address, at most 300 characters of question and a path starting with "/" are accepted.
function prefillOf(query = {}) {
  const one = value => (Array.isArray(value) ? value[0] : value);
  let website = String(one(query.website) || '').trim().slice(0, 500);
  try { const u = new URL(website); website = /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href : ''; } catch { website = ''; }
  const keyword = String(one(query.keyword) || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 300);
  const slug = String(one(query.slug) || '').trim();
  return { website, keyword, slug: /^\/[^\s<>"']{0,119}$/.test(slug) ? slug : '' };
}
function page(lang, result, prefill = {}, weekly = 0) {
  const t = texts[lang];
  const labels = intentLabels[lang];
  const seed = seedTexts[lang];
  const intent = `<label>${labels[0]}<select name="intent">${intents.map((value, index) => `<option value="${value}">${labels[index + 1]}</option>`).join('')}</select></label>`;
  const price = {
    en: ['Public URL for prices or quote policy (optional)', 'Add a public page showing your prices or that you quote on request.', 'Repair draft with pricing evidence'],
    nl: ['Openbare URL voor prijzen of offertebeleid (optioneel)', 'Voeg een openbare pagina toe met uw prijzen of de vermelding ‘op aanvraag’.', 'Herstel concept met prijsbewijs'],
    es: ['URL pública de precios o presupuestos (opcional)', 'Añada una página pública con sus precios o con la indicación de que se ofrecen bajo consulta.', 'Reparar borrador con evidencia de precios']
  }[lang];
  const priceInput = `<label>${price[0]}<input name="pricing-source" type="url" maxlength="500"></label>`;
  // Owner 2026-12-14 ("Informatiewinst"): what the business knows from practice that AI answers do not say.
  const expertHtml = require('./prewrite-expert-input.cjs').fieldsHtml(lang);
  const steps = stepTexts[lang];
  const progress = `<section id="progress" hidden aria-live="polite"><div class="pulse" aria-hidden="true"><span></span><span></span><span></span></div>
    <p id="progress-step" class="kicker"></p><ol id="progress-list">${steps.slice(0, 5).map(x => `<li>${x}</li>`).join('')}</ol>
    <div class="bar" aria-hidden="true"><div id="progress-bar"></div></div><p id="progress-time" class="note">${steps[6]}</p></section>`;
  const w = workflowTexts[lang];
  const changedAddress = {
    en: 'If you chose another path on the same site for a new page, put the live URL in <code>url</code> and the original research URL in <code>original_target_url</code> in the publication report.',
    nl: 'Hebt u voor een nieuwe pagina een ander pad op dezelfde site gekozen? Zet in het publicatierapport de live URL in <code>url</code> en de oorspronkelijke onderzoeks-URL in <code>original_target_url</code>.',
    es: 'Si eligió otra ruta en el mismo sitio para una página nueva, indique la URL publicada en <code>url</code> y la URL original de la investigación en <code>original_target_url</code> en el informe de publicación.'
  }[lang];
  const control = result ? `<div id="private-report-link" hidden><p>${t[5]}</p><p><a id="private-report-url"></a></p></div><p id="status" role="status"></p>${progress}<section id="decision" hidden></section><div id="not-passed" class="not-passed" role="note" hidden></div>
    <section id="handoff" hidden><h2>${w.step1}</h2><p class="note">${w.step1Why}</p>
      <div id="brief-readable" class="readable"></div>
      <p class="actions"><button type="button" id="copy-brief">${w.copy}</button> <a id="download" class="button-link" download="pre-write-brief.txt">${w.download}</a> <span id="copy-brief-status" role="status" class="note"></span></p>
      <textarea id="editor" rows="15" readonly></textarea></section>
    <section id="expand-reading" hidden><h2>${w.expandReading}</h2></section>
    <section id="implementation" hidden>
      <h2>${w.step2}</h2><p class="note">${w.step2Why}</p>
      <label>${t[11]}<textarea id="copy" rows="5" minlength="200" maxlength="12000"></textarea></label><button id="approve" type="button">${t[12]}</button><p class="workflow-status" id="approve-status" role="status" hidden></p>
      <h2>${w.step3}</h2><p class="note">${w.step3Why}</p>
      <label>${t[13]}<textarea id="report" rows="7" maxlength="16000"></textarea></label><button id="save" type="button">${t[14]}</button><p class="workflow-status" id="save-status" role="status" hidden></p>
      <h2>${w.step4}</h2><p class="note">${w.step4Why}</p><p class="note">${changedAddress}</p>
      <button id="publish" type="button">${t[15]}</button> <button id="verify" type="button">${t[16]}</button><p class="workflow-status" id="publish-status" role="status" hidden></p><p class="workflow-status" id="verify-status" role="status" hidden></p></section>
    <form id="intent-adjust" hidden><h2>${w.correct}</h2><p class="note">${w.correctWhy}</p><p id="intent-current" class="current-intent" role="status"></p><label>${seed.edit}<span class="req" aria-hidden="true">*</span><input name="refined-seed" maxlength="300" required></label><p id="seed-original" class="note" hidden></p><div id="seed-suggestions" hidden></div><p class="note">${seed.refresh}</p><fieldset id="same-seed-adjustments">${intent}${priceInput}${expertHtml}${aiFields(lang)}</fieldset>
    <div id="revision-limit" hidden><p id="revision-notice">${weekly ? [revisionNotice[lang], weeklyNotice(lang, weekly), limitTexts[lang][1]].join(' ') : ''}</p>
    <label>${limitTexts[lang][0]} *<input id="revision-email" aria-describedby="revision-notice" type="email" autocomplete="email" maxlength="200" disabled required></label></div>
    <button type="submit">${labels[0]}</button>
    <button id="rewrite-saved" hidden>${({nl:'Herschrijf afgekeurde onderdelen met opgeslagen onderzoek',es:'Corregir solo lo rechazado con la investigación guardada',en:'Rewrite rejected parts using saved research'})[lang]}</button> <button type="button" id="repair-pricing" hidden>${price[2]}</button></form>
    <section id="history" hidden><h2>${t[10]}</h2><div id="entries"></div><details><summary>${t[0]}</summary><pre id="research"></pre></details></section>` :
    `<p id="availability" class="note" role="status"></p><form id="intake"><p class="clear-row"><button type="button" class="clear-form" data-confirm="${esc(clearTexts[lang][1])}">${clearTexts[lang][0]}</button></p><p class="note req-note">* ${requiredNote[lang]}</p><label>${t[1]}<input name="website" type="url" placeholder="https://" maxlength="500" value="${esc(prefill.website)}"></label><p class="note" id="website-note">${websiteHints[lang]}</p>
    <label>${t[2]}<span class="req" aria-hidden="true">*</span><input name="keyword" maxlength="300" required value="${esc(prefill.keyword)}"></label>
    <label>${slugTexts[lang][0]}<input name="slug" maxlength="120" placeholder="/seo-checker/" autocomplete="off" value="${esc(prefill.slug)}"></label><p class="note">${slugTexts[lang][1]}</p>
    <label>${limitTexts[lang][0]}<span class="req" aria-hidden="true">*</span><input name="email" type="email" maxlength="200" autocomplete="email" required></label><p class="note">${weekly ? weeklyNotice(lang, weekly) + " " + limitTexts[lang][1] : ""}</p>
    <label>${t[3]}<span class="req" aria-hidden="true">*</span><select name="country" required>${countryOptions(lang)}</select></label><label>${searchLanguageTexts[lang][0]}<select name="search-language"><option value="">${searchLanguageTexts[lang][1]}</option><option value="en">${searchLanguageTexts[lang][2]}</option><option value="nl">${searchLanguageTexts[lang][3]}</option><option value="es">${searchLanguageTexts[lang][4]}</option></select></label><p class="note search-language-note">${searchLanguageTexts[lang][5]}</p><label>${competitorTexts[lang][0]}<select name="competitors"><option value="">${competitorTexts[lang][1]}</option><option value="name">${competitorTexts[lang][2]}</option><option value="avoid">${competitorTexts[lang][3]}</option></select></label><label>${reportLanguageTexts[lang][0]}<select name="report-language"><option value="">${reportLanguageTexts[lang][1]}</option><option value="en">${reportLanguageTexts[lang][2]}</option><option value="nl">${reportLanguageTexts[lang][3]}</option><option value="es">${reportLanguageTexts[lang][4]}</option></select></label><p class="note report-language-note">${reportLanguageTexts[lang][5]}</p>
    ${priceInput}${expertHtml}${aiFields(lang)}<button type="submit">${t[4]}</button></form><p id="status" role="status"></p>
    <form id="reopen"><h2>${t[19]}</h2><label>${t[20]}<span class="req" aria-hidden="true">*</span><input name="link" type="url" required></label><button>${t[21]}</button></form>`;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${t[0]}</title>
    <style>.wb-status{display:inline-block;margin-inline-start:6px;padding:1px 7px;border-radius:999px;font-size:11px;font-weight:700;vertical-align:middle}.wb-verified{background:#dcfce7;color:#166534}.wb-observed{background:#dbeafe;color:#1e40af}.wb-recommended{background:#ede9fe;color:#5b21b6}.wb-potential{background:#fef3c7;color:#92400e}.wb-needs_verification{background:#ffedd5;color:#9a3412}.wb-section{border-inline-start:3px solid #c7d2fe;padding:2px 0 2px 12px;margin:12px 0}.wb-quote{border-inline-start:3px solid #94a3b8;margin:6px 0;padding:2px 10px;color:#334155;font-style:italic}.wb-evidence summary{cursor:pointer;color:#475569;font-size:13px}.growth-why{font-size:15px;line-height:1.5}.growth-go{display:inline-block;margin:6px 0 4px;font-size:16px;padding:12px 20px}.wb-list-ready{background:#f0fdf4;border:1px solid #86efac;border-radius:10px;padding:12px 16px;margin:12px 0}.wb-recipe{background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:12px 16px;margin:12px 0}.wb-recipe>summary{cursor:pointer;font-weight:700;color:#3730a3}.wb-formula{font-weight:600;background:#eef2ff;border-left:4px solid #4338ca;border-radius:6px;padding:8px 10px}.wb-prompt{background:#fff;border:1px solid #e2e8f0;border-radius:6px;padding:10px;font-size:13px;max-height:320px;overflow:auto}.wb-links{list-style:none;margin:6px 0 10px;padding:0}.wb-links li{padding:4px 0;border-bottom:1px solid #eef2f7;font-size:13px}.wb-links li:last-child{border-bottom:0}.wb-links a{font-weight:600;text-decoration:none}.wb-links a:hover{text-decoration:underline}.wb-cited-by{color:#64748b}.wb-says{margin:10px 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:#64748b}.wb-evidence blockquote{margin:4px 0 8px;padding:2px 10px;border-inline-start:2px solid #cbd5e1;color:#475569;font-size:13px}.wb-research>summary{cursor:pointer;font-weight:700;margin-top:18px;padding-top:12px;border-top:2px solid #cbd5e1}</style><style>#owner-edit{margin-top:16px}#owner-edit summary{cursor:pointer;width:fit-content}#owner-edit form{padding:12px 0}#owner-edit button+button{background:#475569;margin-inline-start:10px}main{overflow-wrap:anywhere}.clear-row{display:flex;justify-content:flex-end;margin:0 0 6px}.clear-form{background:transparent;color:#475569;border:1px solid #cbd5e1;border-radius:7px;padding:6px 12px;font-weight:600;cursor:pointer}.clear-form:hover{border-color:#b91c1c;color:#b91c1c}body.owner-view #implementation,body.owner-view:not(.owner-can-edit) #intent-adjust,body.owner-view #approve,body.owner-view #approve-status,body.owner-view #repair-pricing,body.owner-view:not(.owner-can-edit) #same-seed-adjustments,body.owner-view #reopen{display:none!important}body.shared-view #implementation,body.shared-view #intent-adjust,body.shared-view #approve,body.shared-view #approve-status,body.shared-view #repair-pricing,body.shared-view #same-seed-adjustments,body.shared-view #reopen,body.shared-view #owner-edit{display:none!important}.req{color:#b91c1c;font-weight:700;margin-left:3px}.req-note{margin-top:0}.not-passed{background:#fff7ed;border:1px solid #fed7aa;border-left:4px solid #c2410c;border-radius:10px;padding:12px 16px;margin:12px 0;color:#431407}.not-passed ul{margin:6px 0 6px 18px;padding:0}.readable{background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:14px 18px;margin:12px 0}.readable h3{margin:18px 0 6px;font-size:15px;padding-top:12px;border-top:1px solid #e2e8f0}.readable h4{margin:10px 0 2px;font-size:14px}.readable-table{max-width:100%;overflow-x:auto}.readable table{width:100%;min-width:34rem;border-collapse:collapse;font-size:13px}.readable td,.readable th{border:1px solid #e2e8f0;padding:6px;vertical-align:top;text-align:left}.readable .url{word-break:break-all;color:#475569}.readable dl{display:grid;grid-template-columns:minmax(0,max-content) minmax(0,1fr);gap:4px 12px;margin:6px 0}.readable dt{font-weight:600}.readable dd{margin:0}@media(max-width:540px){.readable dl{grid-template-columns:minmax(0,1fr)}.readable dd{margin-bottom:6px}}.current-intent{font-weight:600;background:#eef2ff;border-left:4px solid #4338ca;border-radius:6px;padding:10px 12px;margin:10px 0}button{transition:transform .12s ease,box-shadow .2s ease,filter .2s ease;cursor:pointer}button:hover:not(:disabled){transform:translateY(-1px);box-shadow:0 6px 16px rgba(67,56,202,.28);filter:brightness(1.06)}button:active:not(:disabled){transform:translateY(0) scale(.97);box-shadow:none}button:disabled{cursor:default;opacity:.75}button[aria-busy=true]{opacity:1;cursor:progress}button[aria-busy=true]::before{content:'';display:inline-block;width:12px;height:12px;margin-right:8px;vertical-align:-2px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:pw-spin .7s linear infinite}@keyframes pw-spin{to{transform:rotate(360deg)}}.ai-prompt-copy.done,#copy-brief.done{animation:pw-pop .45s ease}@keyframes pw-pop{0%{transform:scale(1)}40%{transform:scale(1.08)}100%{transform:scale(1)}}@media (prefers-reduced-motion:reduce){button,button:hover,button:active{transition:none;transform:none}button[aria-busy=true]::before{animation-duration:2s}.ai-prompt-copy.done,#copy-brief.done{animation:none}}#progress{background:white;border:1px solid #cbd5e1;border-radius:10px;padding:20px;margin:16px 0}#progress .kicker{font-weight:700;color:#4338ca;margin:8px 0}.pulse{display:flex;gap:8px;height:18px;align-items:center}.pulse span{width:12px;height:12px;border-radius:50%;background:#4338ca;animation:pw-bounce 1.2s ease-in-out infinite}.pulse span:nth-child(2){animation-delay:.15s}.pulse span:nth-child(3){animation-delay:.3s}@keyframes pw-bounce{0%,80%,100%{transform:scale(.6);opacity:.4}40%{transform:scale(1);opacity:1}}#progress-list{padding-left:22px;margin:12px 0}#progress-list li{margin:6px 0;color:#64748b}#progress-list li.done{color:#15803d}#progress-list li.done::marker{content:'✓  '}#progress-list li.now{color:#172337;font-weight:700}.bar{height:8px;background:#e2e8f0;border-radius:99px;overflow:hidden}#progress-bar{height:100%;width:8%;border-radius:99px;transition:width .8s ease;background:linear-gradient(90deg,#4338ca,#818cf8,#4338ca);background-size:200% 100%;animation:pw-shine 1.6s linear infinite}@keyframes pw-shine{from{background-position:200% 0}to{background-position:0 0}}.note{color:#64748b;font-size:14px}#availability{margin:12px 0 0}#implementation button[data-complete="true"]{background:#047857;opacity:1}#implementation button[data-complete="true"]::before{content:"✓ ";}#implementation button[data-complete="true"][aria-busy="true"]::before{content:"";}.workflow-status{margin:10px 0;padding:9px 12px;border-radius:6px;background:#eff6ff;color:#1e3a8a}.workflow-status[data-kind="success"]{background:#ecfdf5;color:#065f46}.workflow-status[data-kind="error"]{background:#fef2f2;color:#991b1b}#handoff{border:2px solid #4338ca}#handoff h2,#implementation h2,#intent-adjust h2{font-size:1.1rem;margin:18px 0 4px}#handoff h2{margin-top:0}.actions{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.button-link{display:inline-block;padding:8px 12px;border:1px solid #1d4ed8;color:#1d4ed8;border-radius:6px;text-decoration:none;font-weight:600}#editor{width:100%;box-sizing:border-box}#availability.blocked{color:#b91c1c;font-weight:700;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:10px 12px}@media (prefers-reduced-motion:reduce){.pulse span,#progress-bar{animation:none}#progress-bar{transition:none}}body{margin:0;padding:24px;background:#f5f7fc;color:#172337;font:16px system-ui}main{margin:auto;max-width:750px}form,section{background:white;border:1px solid #cbd5e1;border-radius:10px;padding:20px;margin:16px 0}label{display:block;margin:12px 0}fieldset{min-inline-size:0;border:1px solid #cbd5e1;border-radius:8px;margin:12px 0}input,textarea,select{display:block;width:100%;box-sizing:border-box;padding:8px;border:1px solid #64748b;border-radius:4px;font:inherit}button{padding:8px 12px;background:#1d4ed8;color:white;border:0;border-radius:6px;cursor:pointer}pre{white-space:pre-wrap;overflow-wrap:anywhere}a{color:#1d4ed8}</style></head>
    <body><main><nav aria-label="Language">${["en","nl","es"].map(code => `<a href="${ROOT}${result ? "/r" : ""}?lang=${code}" data-lang-switch="${code}">${code.toUpperCase()}</a>`).join(" · ")}</nav><h1>${t[0]}</h1>${result ? "" : require("./tool-hero.cjs").prewriteHero(lang)}${control}</main><script>window.prewriteQuality=${JSON.stringify(qualityTexts[lang])};window.prewriteSeeds=${JSON.stringify(seed)};window.prewriteOffers=${JSON.stringify(offerTexts[lang])};window.prewriteLabels=${JSON.stringify(t)};window.prewritePricingHelp=${JSON.stringify(price[1])};window.prewriteSteps=${JSON.stringify(steps || stepTexts[lang])};window.prewriteCountryLanguage=${JSON.stringify(require('./country-language.cjs').DEFAULT_LANGUAGE)};window.prewriteFailures=${JSON.stringify(failureTexts[lang])};window.prewritePromptTexts=${JSON.stringify(promptLabels[lang])};window.prewriteReadable=${JSON.stringify(readableTexts[lang])};window.prewriteNotPassed=${JSON.stringify(notPassedLabels(lang))};window.prewriteIntentTexts=${JSON.stringify({ ...currentIntentTexts[lang], labels: Object.fromEntries(intents.slice(1).map((value, index) => [value, intentLabels[lang][index + 2]])) })};window.prewriteFetchTexts=${JSON.stringify(fetchLabels[lang])};window.prewriteWorkflow=${JSON.stringify({ copied: workflowTexts[lang].copied, ...workflowFeedback[lang], verificationErrors: verificationFeedback[lang] })};</script><script src="/prewrite-ai-answer-research.js?v=${assetVersion('prewrite-ai-answer-research.js')}" defer></script>
    <script src="/free-prewrite.js?v=${assetVersion('free-prewrite.js')}" defer></script></body></html>`;
}

// Research only (no website): the page address is a path, the writer gets the brief without CMS or publication steps.
const researchTexts = {
  en: { note: 'Research only: no website was given, so existing pages, internal links and your own offer were not checked. Check your site for a page on this topic before creating a new one; for the full brief, start again with your website.',
    instructions: 'RESEARCH ONLY — write a new page at the proposed path on your own website.\nNo website was given: existing pages, internal links and the own offer were not checked. Check the site for a page on this topic first; if one exists, expand it instead.\nUse the blueprint below. Do not invent prices, statistics or quotes; every figure needs a source page.' },
  nl: { note: 'Alleen onderzoek: er is geen website opgegeven, dus bestaande pagina’s, interne links en uw eigen aanbod zijn niet gecontroleerd. Kijk eerst of uw site al een pagina over dit onderwerp heeft; voor de volledige brief begint u opnieuw met uw website.',
    instructions: 'ALLEEN ONDERZOEK — schrijf een nieuwe pagina op het voorgestelde pad op uw eigen website.\nEr is geen website opgegeven: bestaande pagina’s, interne links en het eigen aanbod zijn niet gecontroleerd. Kijk eerst of de site al een pagina over dit onderwerp heeft; zo ja, breid die uit.\nGebruik de blauwdruk hieronder. Verzin geen prijzen, statistieken of citaten; elk getal heeft een bronpagina nodig.' },
  es: { note: 'Solo investigación: no se indicó ningún sitio web, así que no se revisaron las páginas existentes, los enlaces internos ni su propia oferta. Compruebe si su sitio ya tiene una página sobre este tema antes de crear una nueva; para el brief completo, empiece de nuevo con su sitio web.',
    instructions: 'SOLO INVESTIGACIÓN — escriba una página nueva en la ruta propuesta de su propio sitio web.\nNo se indicó ningún sitio web: no se revisaron las páginas existentes, los enlaces internos ni la oferta propia. Compruebe primero si el sitio ya tiene una página sobre este tema; si existe, amplíela.\nUse el esquema de abajo. No inventes precios, estadísticas ni citas; cada cifra necesita una página de origen.' }
};
const websiteHints = {
  en: 'Optional. Empty: research only (Google, the ranking pages and the AI answers), without checking your existing pages or internal links.',
  nl: 'Optioneel. Leeg: alleen onderzoek (Google, de pagina’s die scoren en de AI-antwoorden), zonder controle van uw bestaande pagina’s of interne links.',
  es: 'Opcional. Vacío: solo investigación (Google, las páginas que posicionan y las respuestas de IA), sin revisar sus páginas existentes ni enlaces internos.'
};
function researchPath(brief, keyword) {
  const own = normalizeSlug(brief?.meta_package?.url_slug);
  if (own) return own;
  const words = String(keyword || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]+/g) || [];
  return '/' + (words.slice(0, 8).join('-') || 'new-page') + '/';
}
function view(row, strip) {
  const { failure: storedFailure, ...brief } = strip(row.brief_json) || {};
  // Rules, reasons and intent labels in the brief's language (owner 2026-12-14: English warnings in a Dutch report).
  require('./prewrite-research-only.cjs').localizeReport(brief);
  // A brief saved before 2026-12-20 can still hold the English internal-links notice in a Dutch or Spanish report.
  require('./prewrite-research-only.cjs').localizeLinkNotice(brief, row.language);
  let target, instructions, growth_url;
  const revised=researchQuestions(row);
  if(revised)brief.ai_quality_check=revised;
  if(row.status==='open')require('./prewrite-replay.cjs').finalize(brief);
  let quality = row.status === 'failed' || brief.ai_quality_check?.list_section===false ? notPassed(brief) : null;
  if (!row.public_site) {
    // Research only: readable whenever a brief was made (open, or made but not passed); otherwise the failure is shown.
    const made = ['open', 'approved', 'published'].includes(row.status) || quality || revised?.ready_for_generation;
    if (made) {
      const lang = Object.hasOwn(researchTexts, row.language) ? row.language : 'en';
      target = { mode: 'RESEARCH', url: researchPath(brief, row.keyword) };
      instructions = require('./prewrite-research-only.cjs').researchInstructions(brief, researchTexts[lang].instructions);
    }
    return { status: revised?.ready_for_generation ? 'open' : row.status, language: row.language, research_only: true, target, instructions, brief, website: null, keyword: row.keyword, region: row.region,
      ...(made ? { editor_brief: require('./prewrite-quality.cjs').writerBrief(brief), research_note: researchTexts[Object.hasOwn(researchTexts, row.language) ? row.language : 'en'].note } : {}),
      ...(made && quality ? { not_passed: quality } : {}),
      ...(row.status === 'failed' && !made ? { failure: publicFailure(storedFailure) } : {}) };
  }
  if (quality) {
    // A brief that did not pass may be incomplete: if its page address or writer instructions cannot be made, the page
    // says the research could not be completed, as before.
    try { target = resolveTarget(brief, row.public_site); if (target.mode === 'CREATE') instructions = editorInstructions(brief, row.public_site); }
    catch { target = undefined; instructions = undefined; quality = null; }
    if (target && target.mode !== 'CREATE') growth_url = '/free-growth?' + new URLSearchParams({
      url: target.url, query: row.keyword, lang: row.language, language: row.language,
      market: String(row.region || '').toUpperCase().replace(/^UK$/, 'GB')
    });
  } else if (['open', 'approved', 'published'].includes(row.status)) {
    target = resolveTarget(brief, row.public_site);
    if (target.mode === 'CREATE') instructions = editorInstructions(brief, row.public_site);
    else growth_url = '/free-growth?' + new URLSearchParams({
      url: target.url, query: row.keyword, lang: row.language, language: row.language,
      market: String(row.region || '').toUpperCase().replace(/^UK$/, 'GB')
    });
  }
  return { status: row.status, language: row.language, target, instructions, growth_url, brief, website: row.public_site, keyword: row.keyword, region: row.region,
    ...(quality ? { not_passed: quality } : {}),
    ...(row.status === 'failed' && !target ? { failure: publicFailure(storedFailure) } : {}) };
}

// Site discovery (owner 2026-11-28): the homepage links, robots.txt "Sitemap:" lines, a sitemap index (Rank Math, Yoast) and
// its child sitemaps, plus pages on a sister subdomain that the site itself links to (a scanner on app.example.com).
async function discoverSite(site, { fetchHtml = fetchPublicGrowthHtml, homeReader } = {}) {
  const { publicDiscoveryUrl } = require('./prewrite-quality.cjs');
  // Owner 2026-12-10: the reason travels with the error, so the visitor sees why (a bot block is respected, never bypassed).
  const unreadable = (reason, redirectedTo) => Object.assign(Error('Website unavailable'),
    { code: 'WEBSITE_UNREADABLE', stage: 'website', reason, ...(redirectedTo ? { redirected_to: redirectedTo } : {}) });
  let home, canonical;
  try {
    home = await (homeReader || fetchHtml)(site, { redirects: 2, limit: 300000 });
    canonical = validateUrl(home.final_url);
  } catch (error) { throw unreadable(FAILURE_REASON.test(String(error?.code || '')) ? error.code : 'UNREACHABLE'); }
  if (home.status !== 200) throw unreadable('HTTP_' + (Number(home.status) || 0));
  if (isBotCheck(home.html)) throw unreadable('BOT_CHECK');
  if (canonical.hostname.replace(/^www\./, '') !== new URL(site).hostname.replace(/^www\./, '')) throw unreadable('OTHER_DOMAIN', canonical.hostname.toLowerCase());
  site = canonical.origin + '/';
  const urls = new Set();
  const sister = new Set();
  const pending = [parse(home.html)];
  while (pending.length && urls.size < 500) {
    const node = pending.pop();
    const href = node.tagName === 'a' && node.attrs.find(attr => attr.name === 'href')?.value;
    if (href && !href.startsWith('#')) {
      try {
        const url = validateUrl(new URL(href, home.final_url).href);
        if (publicDiscoveryUrl(url, canonical.href)) {
          if (url.origin === canonical.origin) urls.add(url.href);
          else if (sister.size < 10) sister.add(url.href);
        }
      } catch {}
    }
    pending.push(...(node.childNodes || []));
  }
  const { importSitemap } = require('./growth-free/sitemap-import.cjs');
  const locs = xml => [...String(xml).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map(match => match[1].replace(/&amp;/g, '&'));
  const sameOrigin = value => { try { return new URL(value).origin === canonical.origin; } catch { return false; } };
  const read = async (url, options) => { try { return await fetchHtml(url, options); } catch { return null; } };
  const candidates = [];
  const robots = await read(new URL('/robots.txt', site).href, { redirects: 1, allowText: true, limit: 100000 });
  if (robots?.status === 200) for (const match of String(robots.html || '').matchAll(/^\s*sitemap:\s*(\S+)/gim)) if (sameOrigin(match[1])) candidates.push(match[1]);
  const defaults = [new URL('/sitemap_index.xml', site).href, new URL('/sitemap.xml', site).href, new URL('/wp-sitemap.xml', site).href];
  candidates.push(...defaults);
  const seen = new Set();
  let fromSitemaps = 0;
  const queue = [...new Set(candidates)];
  while (queue.length && seen.size < 12 && fromSitemaps < 1000) {
    const url = queue.shift();
    if (seen.has(url) || (fromSitemaps && defaults.includes(url))) continue;
    seen.add(url);
    const file = await read(url, { redirects: 2, allowSitemapXml: true, limit: 500000 });
    if (file?.status !== 200 || file.truncated || !file.html) continue;
    if (/<(?:[A-Za-z_][\w.-]*:)?sitemapindex(?:\s|>)/i.test(file.html)) {
      // Pages first, then posts; skip media, tag, author and category sitemaps.
      const children = locs(file.html).filter(sameOrigin).filter(child => !/(?:attachment|media|image|video|author|tag|category|product_cat)/i.test(child))
        .sort((a, b) => (/page/i.test(b) - /page/i.test(a)) || (/post/i.test(b) - /post/i.test(a)));
      queue.unshift(...children.slice(0, 6));
      continue;
    }
    try {
      for (const value of importSitemap({ content_base64: Buffer.from(file.html).toString('base64') }, site).urls) {
        const candidate = new URL(value);
        if (candidate.origin === canonical.origin && !candidate.search && !urls.has(candidate.href)) { urls.add(candidate.href); fromSitemaps++; }
        else if (candidate.origin === canonical.origin && !candidate.search) fromSitemaps++;
      }
    } catch {}
  }
  for (const url of sister) urls.add(url);
  return { site, urls: Array.from(urls), sitemap_urls: fromSitemaps };
}

function publicBriefData(brief) {
  return JSON.parse(JSON.stringify(brief), (key, value) =>
    /(?:^|_)(?:generation_usage|api_key|prompt|access_token)(?:_|$)/i.test(key) ? undefined : value);
}

// The authenticated owner-id route can diagnose a failed or incomplete brief.
// Deliberately never return counters tied to content, prompts, models, pages,
// snapshots, tokens, keys, or arbitrary provider strings.
function ownerDiagnostics(brief) {
  const usage=brief?.generation_usage;
  if(!usage || typeof usage!=='object')return undefined;
  const label=v=>typeof v==='string'&&/^(?:full_brief(?:_parse_retry)?|language_repair|part[123]_[a-z_]+|quality_[a-z_]+|evidence_quality_[a-z0-9_]+|opening_evidence|plain_opening|brief_review|paa_answers_(?:fill|retry)|prewrite_evidence(?:_retry)?|ai_merge_text|link_rivals|list_(?:section|review|retry))(?:_json_repair)?$/.test(v)&&v.length<=80;
  const reasons=new Set(['max_calls','max_input_tokens','max_billable_output_tokens','editorial_reserve']);
  const calls=(Array.isArray(usage.calls)?usage.calls:[]).filter(c=>label(c?.label)).map(c=>c.label);
  const skipped=(Array.isArray(usage.cost_guard?.skipped_calls)?usage.cost_guard.skipped_calls:[])
    .filter(c=>label(c?.label)&&reasons.has(c?.reason)&&Number.isSafeInteger(c.after_calls))
    .map(c=>({label:c.label,reason:c.reason,after_calls:c.after_calls}));
  // The list's own budget (owner 2026-12-30): its calls apart.
  const list_calls=(Array.isArray(usage.list?.calls)?usage.list.calls:[]).filter(c=>/^list_(?:section|review|retry)$/.test(c?.label||'')).map(c=>c.label);
  return {calls,skipped,...(list_calls.length?{list_calls}:{}),...(['Error','TypeError','ReferenceError','RangeError','SyntaxError','AbortError'].includes(usage.failure_kind)?{failure_kind:usage.failure_kind}:{})};
}

const defaultDiscover = site => discoverSite(site, { homeReader: require('./growth-free-firecrawl-reader.cjs').createFallbackReader({ module:'FREE_PREWRITE' }) });

// The running step of a free brief, for the waiting page. Its own small table, so prewrite_briefs is not changed.
const progressReady = new WeakMap();
function ensureProgress(pool) {
  if (!progressReady.has(pool)) progressReady.set(pool, pool.query(`CREATE TABLE IF NOT EXISTS free_prewrite_progress(
    brief_id INTEGER PRIMARY KEY, progress JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`).catch(error => { progressReady.delete(pool); throw error; }));
  return progressReady.get(pool);
}
async function saveProgress(pool, briefId, stage, extra = {}) {
  if (!Object.hasOwn(STEP_OF, stage)) return;
  try {
    await ensureProgress(pool);
    await pool.query(`INSERT INTO free_prewrite_progress(brief_id,progress,updated_at) VALUES($1,$2,NOW())
      ON CONFLICT(brief_id) DO UPDATE SET progress=EXCLUDED.progress,updated_at=NOW()`, [briefId, { stage, ...extra }]);
  } catch { /* The waiting page falls back to the general message; research continues. */ }
}
async function readProgress(pool, row) {
  let stage = 'website', elapsed = null, ai = null;
  try {
    await ensureProgress(pool);
    const found = (await pool.query(`SELECT p.progress, GREATEST(0, EXTRACT(EPOCH FROM (LOCALTIMESTAMP - b.created_at)))::int AS elapsed
      FROM prewrite_briefs b LEFT JOIN free_prewrite_progress p ON p.brief_id=b.id WHERE b.id=$1`, [row.id])).rows[0];
    stage = found?.progress?.stage || stage;
    if (Array.isArray(found?.progress?.ai)) ai = found.progress.ai.filter(engine => aiEngines.includes(engine));
    elapsed = Number.isFinite(found?.elapsed) ? found.elapsed : null;
  } catch {}
  return { stage, step: STEP_OF[stage] || 1, steps: 5, elapsed_seconds: elapsed, ...(ai ? { ai } : {}) };
}

function registerFreePrewrite(app, pool, { generate, strip = publicBriefData, discover = defaultDiscover, dailyLimit = 5, verification,
  perWeek = weeklyLimit.perWeek('FREE_PREWRITE'), fetchAiAnswer = aiFetch.fetchAiAnswer, aiEnv = process.env } = {}) {
  const privateHeaders = (req, res, next) => {
    res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer')
      .set('X-Robots-Tag', 'noindex').set('Content-Security-Policy', "frame-ancestors 'none'");
    next();
  };
  app.use([ROOT, API], privateHeaders);
  for (const path of [ROOT, ROOT + '/r']) {
    app.get(path, (req, res) => res.type('html').send(page(Object.hasOwn(texts, req.query.lang) ? req.query.lang : 'en', path.endsWith('/r'), prefillOf(req.query), ownerSessionValid(req) ? 0 : perWeek)));
  }

  async function lookup(req) {
    const key = credentials(req);
    if (!key) return null;
    return (await pool.query(`SELECT id,status,keyword,language,region,public_site,brief_json,published_url,created_at
      FROM prewrite_briefs WHERE client_id IS NULL AND public_access_hash=$1`, [hash(key)])).rows[0] || null;
  }

  // Share links (owner 2026-12-20: "als ik de link doorstuur moet het verschijnen"): a separate private key per link,
  // only its hash stored. It reads the brief and nothing else: scope() and every action keep using lookup().
  const shareReady = new Map();
  const ensureShares = () => { if (!shareReady.has(pool)) shareReady.set(pool, pool.query(`CREATE TABLE IF NOT EXISTS free_prewrite_share_keys(
    key_hash TEXT PRIMARY KEY, brief_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`).catch(e => { shareReady.delete(pool); throw e; })); return shareReady.get(pool); };
  async function shareLookup(req) {
    const key = credentials(req);
    if (!key) return null;
    await ensureShares();
    return (await pool.query(`SELECT b.id,b.status,b.keyword,b.language,b.region,b.public_site,b.brief_json,b.published_url,b.created_at
      FROM prewrite_briefs b JOIN free_prewrite_share_keys s ON s.brief_id=b.id WHERE s.key_hash=$1 AND b.client_id IS NULL`, [hash(key)])).rows[0] || null;
  }

  async function scope(req) {
    const row = await lookup(req);
    if (!row) return { error: 'Brief not found', code: 404 };
    // Research only has no website: nothing to approve, publish or verify there.
    if (!row.public_site) return { error: 'Research only', code: 409 };
    // A brief that was made but did not pass may be read (its editor brief), never approved, saved or published.
    if(req.method!=='GET' && row.status==='open' && require('./prewrite-replay.cjs').incomplete(row.brief_json))
      return { error: 'Incomplete list', code: 409 };
    const readable = req.method === 'GET' && row.status === 'failed' && notPassed(row.brief_json);
    if (!['open', 'approved', 'published'].includes(row.status) && !readable) return { error: 'Brief unavailable', code: 409 };
    const historyRead = req.method === 'GET' && req.path === API + '/implementation-report' && ownerSessionValid(req);
    if (!historyRead && resolveTarget(row.brief_json, row.public_site).mode !== 'CREATE') return { error: 'Continue in Free Growth', code: 409 };
    return { briefId: row.id, clientId: null };
  }

  app.post(API, async (req, res) => {
    let site, priceSource, market = null;
    const { keyword: rawKeyword, region, language, intentOverride = '', pricingSource, searchLanguage: rawSearchLanguage = '', expertInput: rawExpertInput } = req.body || {};
    const expertInput = require('./prewrite-expert-input.cjs').clean(rawExpertInput);
    const searchLanguage = typeof rawSearchLanguage === 'string' && Object.hasOwn(texts, rawSearchLanguage) ? rawSearchLanguage : '';
    const keyword = typeof rawKeyword === 'string' ? cleanTopic(rawKeyword) : rawKeyword;
    // Every refusal says which field is wrong, in the page language (owner 2026-11-28: a bare 400 told him nothing).
    const lang = Object.hasOwn(texts, language) ? language : 'en';
    const refuse = code => res.status(400).json({ success: false, code, error: inputErrors[lang][code] || inputErrors.en[code] });
    const manualAiEvidence = manualEvidence(req.body?.manualAiEvidence);
    if (!manualAiEvidence) return refuse('AI_ANSWERS');
    const slug = normalizeSlug(req.body?.slug);
    if (slug === null) return res.status(400).json({ success: false, code: 'SLUG', error: slugTexts[Object.hasOwn(slugTexts, language) ? language : 'en'][2] });
    // An empty website is research only (owner 2026-12-10): Google, the ranking pages and the AI answers, no site checks.
    const researchOnly = req.body?.website == null || (typeof req.body.website === 'string' && !req.body.website.trim());
    if (researchOnly) site = null;
    else try {
      const url = validateUrl(req.body?.website);
      site = url.origin + '/';
      market = marketOf(url.href);
    } catch { return refuse('WEBSITE'); }
    if (researchOnly && pricingSource) return refuse('PRICING_URL');
    try { priceSource = researchOnly ? null : pricingEvidenceUrl(site, pricingSource); } catch { return refuse('PRICING_URL'); }
    const key = credentials(req);
    if (!key) return refuse('LINK');
    if (typeof keyword !== 'string' || !keyword.trim() || keyword.length > 300) return refuse('TOPIC');
    if (typeof region !== 'string' || !/^[a-z]{2}$/i.test(region)) return refuse('COUNTRY');
    if (typeof language !== 'string' || !Object.hasOwn(texts, language) || !intents.includes(intentOverride)) return refuse('LANGUAGE');
    const briefLanguage = briefLanguageOf({ market, region, language, searchLanguage });
    const briefRegion = market ? market.region : region.toLowerCase();
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 200) : '';
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    const revisionOf = typeof req.body?.revisionOf === 'string' && /^[a-f0-9]{64}$/.test(req.body.revisionOf) ? req.body.revisionOf : null;
    if (email && !emailOk) return refuse('EMAIL');
    const ownerRevision = ownerSessionValid(req) && /^\d{1,12}$/.test(String(req.body?.ownerRevisionId || ''))
      ? Number(req.body.ownerRevisionId) : null;
    if (req.body?.ownerRevisionId && !ownerRevision) return refuse('LINK');
    if (!emailOk && !revisionOf && !ownerRevision) return refuse('EMAIL');
    if (!generate || dailyLimit < 1) return res.status(503).json({ success: false, code: 'UNAVAILABLE', error: unavailableTexts[lang] });
    const owner = ownerSessionValid(req);
    let db;
    let row;
    let weekly = null;
    let seedRevision = null;
    let changedSeed = false, replay = null, previousUrls = null;
    try {
      // The same private link sent twice is the same brief.
      if ((await pool.query('SELECT id FROM prewrite_briefs WHERE public_access_hash=$1', [hash(key)])).rows[0]) return res.status(202).json({ success: true });
      const previous = ownerRevision ? (await pool.query(
        `SELECT id, public_site, keyword, language, region, status, brief_json->'seed_research' AS seed_research, brief_json
           FROM prewrite_briefs WHERE id=$1 AND client_id IS NULL AND public_access_hash IS NOT NULL`, [ownerRevision])).rows[0]
        : revisionOf ? (await pool.query(
        `SELECT id, public_site, keyword, language, region, status, brief_json->'seed_research' AS seed_research, brief_json
           FROM prewrite_briefs WHERE public_access_hash=$1 AND client_id IS NULL`, [hash(revisionOf)])).rows[0] : null;
      const validRevision = previous && previous.public_site === site && previous.language === briefLanguage &&
        previous.region === briefRegion && ['open', 'approved', 'failed'].includes(previous.status);
      if (req.body?.reuseResearch === true) {
        if (!validRevision || previous.keyword !== keyword.trim() || previous.status !== 'open' ||
          !require('./prewrite-replay.cjs').available(previous.brief_json)) return refuse('LINK');
        replay = previous;
      } else if (validRevision && previous.keyword === keyword.trim()) {
        previousUrls = previous.brief_json?.generation_usage?.snapshot?.urls;
      }
      if (ownerRevision && !validRevision) return refuse('LINK');
      if (!validRevision && !emailOk) return refuse('LINK');
      if (validRevision) {
        changedSeed = previous.keyword !== keyword.trim();
        seedRevision = {
          original_seed: previous.seed_research?.original_seed || previous.keyword,
          previous_seed: changedSeed ? previous.keyword : previous.seed_research?.previous_seed
        };
      }
      // Both intent and seed corrections use the existing per-report correction allowance.
      if (!owner && perWeek > 0) {
        const rootRef = validRevision ? 'prewrite:' + previous.id : null;
        weekly = await weeklyLimit.reserve(pool, { tool: 'FREE_PREWRITE', id: weeklyLimit.identity(req, res, { email }), limit: perWeek, rootRef });
        if (!weekly.ok) {
          return res.status(429).json({ success: false, code: 'WEEKLY_LIMIT', retry_at: weekly.retry_at,
            error: weeklyLimit.limitMessage('FREE_PREWRITE', weekly.limit, weekly.retry_at, language, { contactUrl: process.env.GROWTH_FREE_CONTACT_URL || '' }) });
        }
        if (!weekly.correction && !emailOk) { await weeklyLimit.refund(pool, weekly.usage_id); weekly = null; return refuse('EMAIL'); }
      }
      db = await pool.connect();
      await db.query('BEGIN');
      await db.query("SELECT pg_advisory_xact_lock(hashtext('free-prewrite-generation'))");
      const existing = (await db.query('SELECT id FROM prewrite_briefs WHERE public_access_hash=$1', [hash(key)])).rows[0];
      if (existing) {
        await db.query('COMMIT');
        if (weekly) await weeklyLimit.refund(pool, weekly.usage_id).catch(() => {});
        return res.status(202).json({ success: true });
      }
      const { rows: [quota] } = await db.query(`SELECT COUNT(*) FILTER (
        WHERE created_at >= date_trunc('day', NOW() AT TIME ZONE 'UTC') AND ${COUNTS_TOWARD_DAILY} AND to_jsonb(prewrite_briefs)->>'growth_check_id' IS NULL)::int AS daily,
        COUNT(*) FILTER (WHERE status='generating' AND created_at >= NOW() - INTERVAL '15 minutes')::int AS active
        FROM prewrite_briefs WHERE public_access_hash IS NOT NULL`);
      if ((!owner && quota.daily >= dailyLimit) || quota.active >= 2) {
        await db.query('ROLLBACK');
        if (weekly) await weeklyLimit.refund(pool, weekly.usage_id).catch(() => {});
        const busyNow = quota.active >= 2;
        return res.status(429).json({ success: false, code: busyNow ? 'BUSY' : 'DAILY_TOTAL', error: (busyNow ? busyTexts : dailyTexts)[lang] });
      }
      row = (await db.query(`INSERT INTO prewrite_briefs (keyword,language,region,brief_json,status,public_site,public_access_hash)
        VALUES ($1,$2,$3,'{}','generating',$4,$5) RETURNING id`, [keyword.trim(), briefLanguage, briefRegion, site, hash(key)])).rows[0];
      await db.query('COMMIT');
    } catch (error) {
      if (db) await db.query('ROLLBACK').catch(() => {});
      if (weekly) await weeklyLimit.refund(pool, weekly.usage_id).catch(() => {});
      console.error('[free-prewrite]', error.code || error.name);
      return res.status(503).json({ success: false, code: 'UNAVAILABLE', error: unavailableTexts[lang] });
    } finally { db?.release(); }
    if (weekly) await weeklyLimit.attach(pool, weekly.usage_id, 'prewrite:' + row.id).catch(() => {});
    res.status(202).json({ success: true });
    let lastStage = 'website';
    let failure = null;
    const checkedAi = aiChecked(changedSeed ? {} : manualAiEvidence, aiEnv);
    const stage = name => { if (Object.hasOwn(STEP_OF, name)) lastStage = name; return saveProgress(pool, row.id, name, { ai: checkedAi }); };
    try {
      if (replay) {
        await stage('quality_gate');
        await generate({id:row.id, replay, keyword:keyword.trim(), language:briefLanguage, region:briefRegion, stage});
        return;
      }
      await stage('website');
      const discovered = researchOnly ? { site: null, urls: [], sitemap_urls: 0 } : await discover(site);
      if (!researchOnly && discovered.site !== site) {
        await pool.query("UPDATE prewrite_briefs SET public_site=$2 WHERE id=$1 AND status='generating'", [row.id, discovered.site]);
      }
      const evidence = await withAutomaticAnswers(changedSeed ? manualEvidence({}) : manualAiEvidence,
        { keyword: keyword.trim(), region: briefRegion, language: briefLanguage, searchLanguage, env: aiEnv, fetchAiAnswer });
      await generate({ id: row.id, site: discovered.site, researchOnly, urls: discovered.urls, sitemapUrls: discovered.sitemap_urls || 0, keyword: keyword.trim(), language: briefLanguage, region: briefRegion,
        intentOverride: changedSeed ? '' : intentOverride, pricingSource: changedSeed ? null : priceSource,
        manualAiEvidence: evidence, stage, slug, seedRevision, expertInput, previousUrls,
        // Owner decision 2026-12-30: the owner's briefs name competitors by default, client briefs do not; per brief.
        competitorMode: ['name', 'avoid'].includes(req.body?.competitors) ? req.body.competitors : owner ? 'name' : 'avoid' });
    } catch (error) {
      failure = failureOf(error, lastStage);
    } finally {
      // A generator that returned without a brief leaves it 'generating': that is a failure too, at the last step reached.
      failure = failure || { stage: lastStage, reason: 'NO_RESULT' };
      const failed = await pool.query(`UPDATE prewrite_briefs SET status='failed',
        brief_json=COALESCE(brief_json,'{}'::jsonb)||jsonb_build_object('failure',$2::jsonb) WHERE id=$1 AND status='generating'`,
        [row.id, JSON.stringify(failure)]).catch(() => null);
      if (failed?.rowCount) console.warn('[free-prewrite] failed brief=%s stage=%s reason=%s', row.id, failure.stage, failure.reason);
      // A brief that could not be made is given back.
      if (failed?.rowCount && weekly) await weeklyLimit.refund(pool, weekly.usage_id).catch(() => {});
    }
  });
  // The owner fetches the answer of each AI system for the question (owner 2026-11-28: "per vraag moet ik de search in AI
  // kunnen opvragen"). Owner only: every call is a paid API call. A visitor keeps pasting answers by hand.
  app.get(API + '/ai-answer/engines', (req, res) => {
    if (!ownerSessionValid(req)) return res.json({ owner: false });
    res.json({ owner: true, engines: aiFetch.configuredEngines(aiEnv) });
  });
  // Like the owner overview, exclude client briefs. Never return whole brief JSON or private links.
  app.post(API + '/ai-answer/saved', async (req,res) => {
    if (!ownerSessionValid(req)) return res.status(403).json({success:false,code:'OWNER_ONLY'});
    const {question,country,language,searchLanguage} = req.body || {};
    if (typeof question !== 'string' || !question.trim() || question.length > 300 ||
        typeof country !== 'string' || !/^[a-z]{2}$/i.test(country)) return res.status(400).json({success:false});
    const region = country.toLowerCase();
    const locale = briefLanguageOf({region,language,searchLanguage});
    if (!Object.hasOwn(texts,locale)) return res.status(400).json({success:false});
    try {
      const {rows} = await pool.query(`SELECT brief_json->'ai_system_evidence' AS evidence
        FROM prewrite_briefs WHERE client_id IS NULL AND public_access_hash IS NOT NULL
        AND region=$2 AND language=$3 AND status NOT IN ('generating','failed')
        AND lower(trim(coalesce(nullif(brief_json#>>'{prewrite_ai_answer_research,ai_question,text}',''),
          nullif(brief_json#>>'{ai_system_evidence,ai_question}',''),keyword)))=lower($1)
        ORDER BY created_at DESC,id DESC LIMIT 50`,[question.trim(),region,locale]);
      const answers = {};
      let google_source = '';
      for (const {evidence} of rows) for (const id of aiEngines) {
        const answer = evidence?.[id];
        if (answers[id] || answer?.checked !== true || typeof answer.text !== 'string' || !answer.text.trim()) continue;
        if (id === 'google_aio') {
          if (!['ai_overview','gemini'].includes(answer.google_source)) continue;
          google_source = answer.google_source;
        }
        answers[id] = answer.text;
      }
      res.json({success:true,answers,google_source});
    } catch { res.status(503).json({success:false}); }
  });
  app.post(API + '/ai-answer', async (req, res) => {
    if (!ownerSessionValid(req)) return res.status(403).json({ success: false, code: 'OWNER_ONLY' });
    const { engine, question, language = '', country = '', searchLanguage = '' } = req.body || {};
    if (!aiFetch.ENGINES.includes(engine)) return res.status(400).json({ success: false, code: 'ENGINE' });
    if (typeof question !== 'string' || !question.trim() || question.length > 300) return res.status(400).json({ success: false, code: 'QUESTION' });
    // The answer language follows the search country, not the language of the page (owner 2026-12-12).
    const market = /^[a-z]{2}$/i.test(country) ? country.toLowerCase() : '';
    const out = await fetchAiAnswer(engine, question.trim(), { env: aiEnv,
      language: (typeof searchLanguage === 'string' && Object.hasOwn(texts, searchLanguage) ? searchLanguage : '') || countryLanguage(market) || (/^[a-z]{2}$/i.test(language) ? language.toLowerCase() : ''), country: market });
    const ok = out && (out.status === 'SUCCESS' || out.status === 'NO_AI_OVERVIEW');
    res.status(ok ? 200 : out && out.status === 'NOT_CONFIGURED' ? 409 : 502).json({ success: !!ok, engine, status: out && out.status,
      text: ok ? String(out.text || '') : '', google_source: out && out.google_source || '', provider: out && out.provider || '', note: out && out.note || '',
      ...(ok ? {} : { code: out && out.code || '', detail: out && out.detail || '' }) });
  });
  app.get(API + '/availability', async (req, res) => {
    const lang = Object.hasOwn(texts, req.query.lang) ? req.query.lang : 'en';
    const t = availabilityTexts[lang];
    try {
      const { rows: [quota] } = await pool.query(`SELECT COUNT(*) FILTER (
        WHERE created_at >= date_trunc('day', NOW() AT TIME ZONE 'UTC') AND ${COUNTS_TOWARD_DAILY} AND to_jsonb(prewrite_briefs)->>'growth_check_id' IS NULL)::int AS daily,
        COUNT(*) FILTER (WHERE status='generating' AND created_at >= NOW() - INTERVAL '15 minutes')::int AS active
        FROM prewrite_briefs WHERE public_access_hash IS NOT NULL`);
      const now = new Date();
      const resets = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();
      const left = Math.max(0, dailyLimit - quota.daily);
      const owner = ownerSessionValid(req);
      const base = { success: true, daily_limit: dailyLimit, daily_left: left, weekly_limit: owner ? 0 : perWeek, daily_resets_at: resets, owner };
      if (quota.active >= 2) return res.json({ ...base, can_start: false, reason: 'BUSY', message: busyTexts[lang] });
      if (owner) return res.json({ ...base, can_start: true, reason: null, message: t.owner });
      if (left <= 0) return res.json({ ...base, can_start: false, reason: 'DAILY_TOTAL', message: t.daily(dailyLimit) });
      if (perWeek > 0) {
        const week = await weeklyLimit.peek(pool, { tool: 'FREE_PREWRITE', id: weeklyLimit.identity(req, res, {}), limit: perWeek });
        if (!week.ok) return res.json({ ...base, can_start: false, reason: 'WEEKLY_LIMIT', weekly_retry_at: week.retry_at,
          message: weeklyLimit.limitMessage('FREE_PREWRITE', week.limit, week.retry_at, lang, { contactUrl: process.env.GROWTH_FREE_CONTACT_URL || '' }) });
      }
      res.json({ ...base, can_start: true, reason: null, message: [t.ok(left, dailyLimit), weeklyNotice(lang, perWeek)].filter(Boolean).join(' ') });
    } catch {
      res.status(503).json({ success: false, code: 'UNAVAILABLE', error: unavailableTexts[lang] });
    }
  });
  async function ownerBriefs() {
    const { rows } = await pool.query(`SELECT id,created_at,keyword,language,region,public_site,status,published_url,
      CASE WHEN status='open' THEN brief_json#>'{list_section,checked}' END AS list_check,
      CASE WHEN status IN ('open','failed') THEN brief_json->>'editorial_status' END AS editorial_status,
      CASE WHEN status='failed' THEN brief_json->'ai_quality_check' END AS ai_quality_check,
      CASE WHEN status='failed' THEN brief_json->'customer_question' END AS customer_question,
      CASE WHEN status='failed' THEN brief_json#>>'{prewrite_ai_answer_research,ai_question,text}' END AS ai_question_text,
      CASE WHEN status='failed' THEN brief_json#>>'{ai_system_evidence,ai_question}' END AS evidence_question,
      CASE WHEN status='failed' THEN brief_json->'content_decision' END AS content_decision
      FROM prewrite_briefs WHERE public_access_hash IS NOT NULL AND client_id IS NULL ORDER BY created_at DESC LIMIT 500`);
    return rows.map(row => {
      const [state, label] = ownerStatus({ ...row, brief_json: { ai_quality_check: row.ai_quality_check, content_decision: row.content_decision,
        customer_question:row.customer_question,prewrite_ai_answer_research:{ai_question:{text:row.ai_question_text}},ai_system_evidence:{ai_question:row.evidence_question} } });
      return { id: Number(row.id), created_at: new Date(row.created_at).toISOString(), keyword: row.keyword, language: row.language,
        region: row.region, website: row.public_site || null, status: row.status, status_label: label, state, published_url: row.published_url || null, open_url: ownerOpenUrl(row) };
    });
  }
  app.get(API + '/owner/briefs', async (req, res) => {
    if (!ownerSessionValid(req)) return res.status(404).json({ success: false });
    try { res.json({ success: true, briefs: await ownerBriefs() }); } catch { res.status(503).json({ success: false }); }
  });
  app.post(API + '/owner/briefs/:id/edit', async (req,res) => {
    if (!ownerSessionValid(req) || !/^\d{1,12}$/.test(req.params.id) || req.get('X-Owner-Edit')!=='1' ||
        !req.is('application/json') || (req.get('Sec-Fetch-Site') && req.get('Sec-Fetch-Site')!=='same-origin'))
      return res.status(404).json({success:false});
    try { return await require('./prewrite-owner-edit.cjs').save(pool,Number(req.params.id),req.body,res); }
    catch { return res.status(503).json({success:false}); }
  });
  app.post(API + '/owner/briefs/:id/share', async (req, res) => {
    if (!ownerSessionValid(req) || !/^\d{1,12}$/.test(req.params.id) || req.get('X-Owner-Edit') !== '1' ||
        (req.get('Sec-Fetch-Site') && req.get('Sec-Fetch-Site') !== 'same-origin')) return res.status(404).json({ success: false });
    try {
      const row = (await pool.query(`SELECT id,language FROM prewrite_briefs WHERE id=$1 AND client_id IS NULL AND public_access_hash IS NOT NULL`, [Number(req.params.id)])).rows[0];
      if (!row) return res.status(404).json({ success: false });
      await ensureShares();
      const key = require('node:crypto').randomBytes(32).toString('hex');
      await pool.query('INSERT INTO free_prewrite_share_keys (key_hash,brief_id) VALUES ($1,$2)', [hash(key), row.id]);
      res.set('Cache-Control', 'no-store').json({ success: true, url: '/free-pre-write/r?lang=' + (Object.hasOwn(texts, row.language) ? row.language : 'en') + '#' + key });
    } catch { res.status(503).json({ success: false }); }
  });
  app.post(API + '/owner/briefs/:id/delete', async (req, res) => {
    if (!ownerSessionValid(req) || !/^\d{1,12}$/.test(req.params.id)) return res.status(404).json({ success: false });
    const id = Number(req.params.id);
    try {
      const gone = await pool.query(`DELETE FROM prewrite_briefs WHERE id=$1 AND client_id IS NULL AND public_access_hash IS NOT NULL`, [id]);
      if (!gone.rowCount) return res.status(404).json({ success: false });
      await pool.query('DELETE FROM free_prewrite_progress WHERE brief_id=$1', [id]).catch(() => {});
      await pool.query('DELETE FROM free_prewrite_share_keys WHERE brief_id=$1', [id]).catch(() => {});
      res.json({ success: true });
    } catch { res.status(503).json({ success: false }); }
  });
  app.get('/owner/pre-write', async (req, res) => {
    res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer').set('X-Robots-Tag', 'noindex').set('Content-Security-Policy', "frame-ancestors 'none'");
    if (!ownerSessionValid(req)) return res.type('html').send(ownerBriefsPage(null));
    try { res.type('html').send(ownerBriefsPage(await ownerBriefs())); } catch { res.status(503).type('html').send(ownerBriefsPage([])); }
  });
  app.get(API + '/result', async (req, res) => {
    try {
      const ownerId = credentials(req) ? null : ownerBriefId(req);
      if (!credentials(req) && !ownerId) return res.status(404).json({ success: false });
      // A brief still running after 15 minutes is given up, with the step it was stuck at.
      await ensureProgress(pool).catch(() => {});
      await pool.query(`UPDATE prewrite_briefs b SET status='failed', brief_json=COALESCE(b.brief_json,'{}'::jsonb)||jsonb_build_object('failure',
          jsonb_build_object('stage',COALESCE((SELECT p.progress->>'stage' FROM free_prewrite_progress p WHERE p.brief_id=b.id),'website'),'reason','TIMEOUT'))
        WHERE b.public_access_hash=$1 AND b.status='generating' AND b.created_at < NOW() - INTERVAL '15 minutes'`, [hash(credentials(req) || '')])
        .catch(() => pool.query(`UPDATE prewrite_briefs SET status='failed' WHERE public_access_hash=$1
          AND status='generating' AND created_at < NOW() - INTERVAL '15 minutes'`, [hash(credentials(req) || '')]));
      let row = ownerId
        ? (await pool.query(`SELECT id,status,keyword,language,region,public_site,brief_json,published_url,created_at
            FROM prewrite_briefs WHERE id=$1 AND client_id IS NULL AND public_access_hash IS NOT NULL`, [ownerId])).rows[0] || null
        : await lookup(req);
      const shared = !row && !ownerId ? await shareLookup(req).catch(() => null) : null;
      if (shared) row = shared;
      if (!row) return res.status(404).json({ success: false });
      const progress = row.status === 'generating' ? await readProgress(pool, row) : undefined;
      const result = view(row, strip);
      if (!shared && row.status==='open' && require('./prewrite-replay.cjs').available(row.brief_json)) result.can_rewrite = true;
      // The writer brief (owner 2026-12-18): what helps to write, with checkable sources; the research stays folded.
      if (result.brief && (result.editor_brief || result.target) && !result.growth_url && result.status !== 'generating') {
        const wv = require('./prewrite-writer-view.cjs');
        // The check details per sentence are for the owner; a customer sees one plain reason per point (owner 2026-12-29).
        // The parts the final check rejected are marked on their card, for owner and customer (owner 2026-12-29).
        const review = require('./prewrite-editorial.cjs').marks(row.brief_json);
        result.writer = wv.build(result.brief, { language: row.language, researchOnly: !!result.research_only, targetUrl: result.target?.url, technical: ownerSessionValid(req), review });
        result.writer_text = wv.text(result.writer);
      }
      if (!shared && ownerSessionValid(req) && row.status === 'open') {
        const note = require('./prewrite-editorial.cjs').diagnosis(row.brief_json);
        if (note) result.editorial_note = note;
      }
      const handoff = ownerSessionValid(req) ? publishedGrowthTarget(row) : null;
      const growth_handoff_url = handoff && !shared ? '/free-growth?' + new URLSearchParams({
        url: handoff.url, query: handoff.query, lang: row.language, language: row.language,
        market: String(row.region || '').toUpperCase().replace(/^UK$/, 'GB')
      }) : null;
      res.json({ success: true, ...result, ...(growth_handoff_url ? {growth_handoff_url} : {}), ...(progress ? { progress } : {}), ...(shared ? { shared_view: true } : {}), ...(ownerId ? { owner_view: true, owner_edit: require('./prewrite-owner-edit.cjs').describe(row), owner_diagnostics: ownerDiagnostics(row.brief_json) } : {}) });
    } catch {
      res.status(503).json({ success: false });
    }
  });
  app.post(API + '/approve', async (req, res) => {
    try {
      const access = await scope(req);
      if (access.error) return res.status(access.code).json({ success: false });
      const text = req.body?.text;
      if (typeof text !== 'string' || text.trim().length < 200 || text.length > 12000) return res.status(400).json({ success: false });
      const approved = await pool.query(`UPDATE prewrite_briefs
        SET status=CASE WHEN status='published' THEN status ELSE 'approved' END,approved_at=NOW(),specialist_html=$2
        WHERE id=$1 AND client_id IS NULL AND (
          status IN ('open','approved') OR (status='published' AND NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(COALESCE(implementation_reports,'[]'::jsonb)) AS entry
            WHERE entry->'live_verification'->'content_check'='true'::jsonb
          ))
        )`, [access.briefId, '<p>' + esc(text.trim()) + '</p>']);
      res.status(approved.rowCount ? 200 : 409).json({ success: Boolean(approved.rowCount) });
    } catch {
      res.status(503).json({ success: false });
    }
  });
  registerRoutes(app, pool, (_token, _id, req) => scope(req), {
    ...verification, publicPath: API,
    resolveRepair: async (_token, _id, req) => {
      const row = await lookup(req);
      return row ? { briefId: row.id, clientId: null } : { code: 404, error: 'Brief not found' };
    }
  });
}

function publishedGrowthTarget(row) {
  if (row?.status !== 'published' || !row.published_url ||
      resolveTarget(row.brief_json, row.public_site).mode !== 'CREATE') return null;
  const checked = require('./growth-free/engine.cjs').validatePublicUrl(row.published_url);
  const query = require('./growth-prewrite-ai-evidence.cjs').exactQuestion(row.brief_json) || row.keyword;
  if (checked.error || !query || new URL(checked.url).origin !== new URL(row.public_site).origin) return null;
  return {mode:'CREATE',url:checked.url,query};
}

async function resolveOwnerGrowthHandoff(pool, key, url, query) {
  if (typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key)) return null;
  const {rows:[row]} = await pool.query(`SELECT id,status,brief_json,public_site,keyword,published_url,created_at,region,language
    FROM prewrite_briefs WHERE public_access_hash=$1 AND client_id IS NULL AND status='published'`, [hash(key)]);
  const target = publishedGrowthTarget(row);
  if (!target || target.url !== url || target.query !== query) return null;
  const ai = require('./growth-free/ai-answers.cjs');
  const {answerOf} = require('./growth-prewrite-ai-evidence.cjs');
  const answers = [];
  for (const engine of ai.ENGINE_IDS) {
    const alias = engine === 'google_aio' ? 'google' : engine;
    const record = answerOf(row.brief_json,engine,alias);
    if (!record.raw.trim() || record.raw.length > ai.MAX_PASTE || record.observation_status === 'invalid') continue;
    const time = Date.parse(record.at || row.created_at || '');
    const parsed = ai.parseAiAnswer(record.raw,{pageUrl:url});
    answers.push({engine,text:record.raw,parsed:{...parsed,prewrite_baseline:true,source:record.source || null},
      recordedAt:Number.isFinite(time) ? new Date(time).toISOString() : null});
  }
  return {id:row.id,answers,market:row.region,language:row.language};
}

// An existing page goes to Free Growth (owner 2026-12-20): an open brief, or one that was made but did not pass (Growth
// finishes it, e.g. the unanswered price question).
async function growthSourceRow(pool, key, url, query) {
  if (typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key)) return null;
  const { rows: [row] } = await pool.query(`SELECT id,status,brief_json,public_site,keyword,created_at
    FROM prewrite_briefs WHERE public_access_hash=$1 AND client_id IS NULL AND status IN ('open','failed')`, [hash(key)]);
  if (!row || row.keyword !== query || (row.status === 'failed' && !notPassed(row.brief_json))) return null;
  let target;
  try { target = resolveTarget(row.brief_json, row.public_site); } catch { return null; }
  return target.mode !== 'CREATE' && target.url === url ? row : null;
}
async function resolveGrowthSource(pool, key, url, query) {
  const row = await growthSourceRow(pool, key, url, query);
  return row ? row.id : null;
}
// Owner 2026-12-20: "naar free growth moet alles overgaan dus zeker de ai search tekst". The AI answers saved with the
// brief, for the same page and question, before the page changed: they are the Growth check's answers.
async function growthSourceAnswers(pool, key, url, query) {
  const row = await growthSourceRow(pool, key, url, query);
  if (!row) return [];
  const ai = require('./growth-free/ai-answers.cjs');
  const { answerOf } = require('./growth-prewrite-ai-evidence.cjs');
  const out = [];
  for (const engine of ai.ENGINE_IDS) {
    const record = answerOf(row.brief_json, engine, engine === 'google_aio' ? 'google' : engine);
    if (!record.raw.trim() || record.raw.length > ai.MAX_PASTE || record.observation_status === 'invalid') continue;
    out.push({ engine, text: record.raw });
  }
  return out;
}

async function sourceForGrowth(pool, id, url, query, {owner = false} = {}) {
  const { rows: [row] } = await pool.query(`SELECT brief_json,public_site,keyword,created_at,status,published_url
    FROM prewrite_briefs WHERE id=$1 AND public_access_hash IS NOT NULL AND client_id IS NULL AND status IN ('open','published')`, [id]);
  if (!row) return null;
  const published = owner ? publishedGrowthTarget(row) : null;
  if (!published && (row.status === 'published' || row.keyword !== query)) return null;
  const target = published || resolveTarget(row.brief_json, row.public_site);
  if (target.url !== url || (published ? published.query !== query : target.mode === 'CREATE')) return null;
  const brief = publicBriefData(row.brief_json);
  const competitionGaps = require('./prewrite-quality.cjs').writerBrief(brief).competition_gaps || [];
  const additions = competitionGaps.filter(item =>
    item.gap && item.add && ![item.gap, item.add].some(text => /^insufficient[ _]data\.?$/i.test(text.trim())))
    .sort((a, b) => a.position - b.position).slice(0, 10);
  return { target, recorded_at: row.created_at, brief, additions };
}

async function metadataForWordPressPreview(pool, key, url) {
  if (typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key)) return null;
  const {rows:[row]} = await pool.query(`SELECT id,status,public_site,brief_json
    FROM prewrite_briefs WHERE client_id IS NULL AND public_access_hash=$1`,[hash(key)]);
  if (!row || !['open','approved'].includes(row.status) || !row.brief_json || require('./prewrite-replay.cjs').incomplete(row.brief_json) || notPassed(row.brief_json)) return null;
  let target;
  try { target = resolveTarget(row.brief_json,row.public_site); } catch { return null; }
  if (target.mode === 'CREATE' || target.url !== url) return null;
  const meta = row.brief_json.meta_package || {};
  return {id:row.id,snapshot:row.brief_json,fields:Object.fromEntries([
   ['title',meta.seo_title],['description',meta.meta_description],['focus_keyword',meta.focus_keyword]
  ].filter(([,value])=>typeof value === 'string' && value.trim()))};
}

async function recordWordPressApproval(pool,{id,key,snapshot,report}) {
  const result = await pool.query(`UPDATE prewrite_briefs SET implementation_reports=COALESCE(implementation_reports,'[]'::jsonb)
   || CASE WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(implementation_reports,'[]'::jsonb)) entry
      WHERE entry->'report'=$2::jsonb) THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object(
       'recorded_at',to_char(NOW() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'report',$2::jsonb)) END
   WHERE id=$1 AND client_id IS NULL AND public_access_hash=$3 AND brief_json=$4::jsonb
     AND status IN ('open','approved') RETURNING id`,[id,JSON.stringify(report),hash(key),JSON.stringify(snapshot)]);
  return result.rows[0] || null;
}

// Free Growth: the complete brief for an existing page (owner 2026-12-16, "hetzelfde principe als de free pre write").
// Same generator and same table as a free brief. The row carries its Growth check, so it does not count toward the free
// Pre-Write daily total and it is opened with its own private key, from the Growth result.
const growthColumn = new WeakMap();
function ensureGrowthColumn(pool) {
  if (!growthColumn.has(pool)) growthColumn.set(pool, pool.query('ALTER TABLE prewrite_briefs ADD COLUMN IF NOT EXISTS growth_check_id BIGINT')
    .catch(error => { growthColumn.delete(pool); throw error; }));
  return growthColumn.get(pool);
}
async function startGrowthBrief(pool, { generate, discover = defaultDiscover, checkId, url, keyword, language, region, aiEvidence, growthContext,
  fetchAiAnswer = aiFetch.fetchAiAnswer, aiEnv = process.env }) {
  if (typeof generate !== 'function') throw Object.assign(Error('No brief generator'), { code: 'UNAVAILABLE' });
  await ensureGrowthColumn(pool);
  const key = require('node:crypto').randomBytes(32).toString('hex');
  const target = new URL(url);
  const site = target.origin + '/';
  const briefLanguage = Object.hasOwn(texts, language) ? language : 'en';
  const briefRegion = /^[a-z]{2}$/i.test(String(region || '')) ? String(region).toLowerCase() : 'us';
  const topic = cleanTopic(keyword).slice(0, 300);
  const row = (await pool.query(`INSERT INTO prewrite_briefs (keyword,language,region,brief_json,status,public_site,public_access_hash,growth_check_id)
    VALUES ($1,$2,$3,'{}','generating',$4,$5,$6) RETURNING id`, [topic, briefLanguage, briefRegion, site, hash(key), checkId])).rows[0];
  const done = (async () => {
    let lastStage = 'website', failure = null;
    const evidence0 = manualEvidence(aiEvidence || {}) || manualEvidence({});
    const checkedAi = aiChecked(evidence0, aiEnv);
    const stage = name => { if (Object.hasOwn(STEP_OF, name)) lastStage = name; return saveProgress(pool, row.id, name, { ai: checkedAi }); };
    try {
      await stage('website');
      const discovered = await discover(site);
      // The page Growth checked is always among the pages of the site, also when the sitemap does not list it.
      const urls = [...new Set([target.href, ...(discovered.urls || [])])];
      const evidence = await withAutomaticAnswers(evidence0, { keyword: topic, region: briefRegion, language: briefLanguage, searchLanguage: '', env: aiEnv, fetchAiAnswer });
      await generate({ id: row.id, site: discovered.site || site, researchOnly: false, urls, sitemapUrls: discovered.sitemap_urls || 0, keyword: topic,
        language: briefLanguage, region: briefRegion, intentOverride: '', pricingSource: null, manualAiEvidence: evidence, stage, slug: '',
        seedRevision: null, expertInput: null, targetUrl: target.href, growthContext });
    } catch (error) {
      failure = failureOf(error, lastStage);
    } finally {
      failure = failure || { stage: lastStage, reason: 'NO_RESULT' };
      const failed = await pool.query(`UPDATE prewrite_briefs SET status='failed',
        brief_json=COALESCE(brief_json,'{}'::jsonb)||jsonb_build_object('failure',$2::jsonb) WHERE id=$1 AND status='generating'`,
        [row.id, JSON.stringify(failure)]).catch(() => null);
      if (failed?.rowCount) console.warn('[free-growth-brief] failed brief=%s stage=%s reason=%s', row.id, failure.stage, failure.reason);
    }
  })();
  return { id: row.id, key, done };
}
// The brief as the Growth result shows it: the readable brief, the writer instructions and the full brief to copy.
async function growthBriefResult(pool, key) {
  if (!/^[a-f0-9]{64}$/.test(String(key || ''))) return null;
  await ensureProgress(pool).catch(() => {});
  await pool.query(`UPDATE prewrite_briefs b SET status='failed', brief_json=COALESCE(b.brief_json,'{}'::jsonb)||jsonb_build_object('failure',
      jsonb_build_object('stage',COALESCE((SELECT p.progress->>'stage' FROM free_prewrite_progress p WHERE p.brief_id=b.id),'website'),'reason','TIMEOUT'))
    WHERE b.public_access_hash=$1 AND b.status='generating' AND b.created_at < NOW() - INTERVAL '15 minutes'`, [hash(key)]).catch(() => {});
  const row = (await pool.query(`SELECT id,status,keyword,language,region,public_site,brief_json,published_url,created_at,created_at::timestamptz AS made_at
    FROM prewrite_briefs WHERE client_id IS NULL AND public_access_hash=$1`, [hash(key)])).rows[0];
  if (!row) return null;
  if (row.status === 'generating') return { status: 'generating', language: row.language, keyword: row.keyword, progress: await readProgress(pool, row) };
  const v = view(row, publicBriefData);
  const out = { status: row.status, language: row.language, keyword: row.keyword, region: row.region, website: row.public_site, target: v.target,
    brief: v.brief, ...(v.not_passed ? { not_passed: v.not_passed } : {}), ...(v.failure ? { failure: v.failure } : {}), growth: true,
    // created_at has no time zone; the database reads it in its own zone (as NOW() wrote it), node would read it in local time.
    made_at: row.made_at ? new Date(row.made_at).toISOString() : null };
  if (v.target) {
    out.editor_brief = require('./prewrite-quality.cjs').writerBrief(v.brief);
    try { out.instructions = editorInstructions(v.brief, row.public_site); } catch {}
    // Owner 2026-12-18: Free Growth gets the same writer brief as Free Pre-Write, for the existing page.
    try {
      const wv = require('./prewrite-writer-view.cjs');
      out.writer = wv.build(v.brief, { language: row.language, targetUrl: v.target.url, growth: true });
      out.writer_text = wv.text(out.writer);
    } catch {}
  }
  return out;
}
// The texts the readable brief uses, for a page that shows a brief without the Pre-Write form (the Growth result).
function readableEmbed(lang) {
  const l = Object.hasOwn(texts, lang) ? lang : 'en';
  return '<script>window.prewriteEmbedOnly=true;window.prewriteQuality=' + JSON.stringify(qualityTexts[l]) + ';window.prewriteOffers=' + JSON.stringify(offerTexts[l]) +
    ';window.prewriteReadable=' + JSON.stringify(readableTexts[l]) + ';window.prewriteFailures=' + JSON.stringify(failureTexts[l]) + ';window.prewriteSteps=' + JSON.stringify(stepTexts[l]) + ';window.prewriteIntentTexts=' + JSON.stringify({ ...currentIntentTexts[l], labels: Object.fromEntries(intents.slice(1).map((value, index) => [value, intentLabels[l][index + 2]])) }) +
    ';</script><script src="/free-prewrite.js?v=' + assetVersion('free-prewrite.js') + '" defer></script>';
}
module.exports = { growthSourceAnswers, __test: { view, ownerDiagnostics, reportTexts: readableTexts, aiFieldsHtml: lang => aiFields(lang) }, aiChecked, briefLanguageOf, withPerplexityAnswer, withGoogleAnswer, withClaudeAnswer, withAutomaticAnswers, cleanTopic, prefillOf, marketOf, registerFreePrewrite, resolveGrowthSource, resolveOwnerGrowthHandoff, sourceForGrowth, metadataForWordPressPreview, recordWordPressApproval, discoverSite, normalizeSlug, generatorResponse, startGrowthBrief, growthBriefResult, readableEmbed };
