'use strict';

const { validateUrl, fetchPublicGrowthHtml } = require('../growth-public-html-reader.cjs');
const { firstPartyOffers, sameSite, websitePage } = require('../prewrite-quality.cjs');
const { isBotCheck } = require('../gsc-report/site-audit.cjs');

const VIEWPORTS = { desktop: { width: 1280, height: 800 }, mobile: { width: 390, height: 844 } };

// Runs inside the same restricted Chromium page as the existing publication check.
function observeToolControls() {
 const label = node => [node.innerText, node.value, node.getAttribute('aria-label'), node.getAttribute('title')].filter(Boolean).join(' ').trim();
 const action = /\b(?:scan(?:nen|ear)?|analy[sz]e|analyseer|analizar|analiza|escanear|escanea|comprobar|comprueba|check(?:en)?|controleer|controleren|bereken(?:en)?|calculate|calcular)\b/i;
 const tool = /\b(?:checker|scanner|analy[sz]er|analizador|comprobador|herramienta|tool|hulpmiddel|calculator|calculadora|scan|seo|website|sitio web|(?:tu|mi|su) web)\b/i;
 function visible(element) {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 && !element.closest('[inert], [hidden], [aria-hidden="true"]') &&
   (element.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) ?? getComputedStyle(element).visibility === 'visible');
 }
 function inFirstScreen(element) {
  if (!visible(element)) return false;
  const rect = element.getBoundingClientRect();
  const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
  return x >= 0 && x < innerWidth && y >= 0 && y < innerHeight && element.contains(document.elementFromPoint(x, y));
 }
 const pairs = [];
 for (const input of document.querySelectorAll('input[type="url"], input[name="website"], input[name="url"], input[name="domain"]')) {
  if (input.disabled || input.readOnly || !visible(input)) continue;
  const scope = input.form || input.parentElement?.parentElement;
  for (const button of scope?.querySelectorAll('button, input[type="submit"], [role="button"]') || []) {
   if (!button.matches(':disabled,[aria-disabled="true"]') && visible(button) && action.test(label(button))) pairs.push([input, button]);
  }
 }
 const links = [];
 let jump = false;
 for (const link of document.links) {
  const text = label(link);
  if (!inFirstScreen(link) || !tool.test(text) || (!action.test(text) && !/\b(?:open|abrir|usar|start|gebruik|use|probar)\b/i.test(text))) continue;
  let target;
  try { target = new URL(link.href); } catch { continue; }
  if (target.hash && target.origin + target.pathname + target.search === location.origin + location.pathname + location.search) {
   let anchor;
   try { anchor = document.getElementById(decodeURIComponent(target.hash.slice(1))); } catch {}
   if (anchor && pairs.some(pair => pair.every(control => anchor.contains(control)))) jump = true;
  } else if (links.length < 6 && !links.includes(link.href)) links.push(link.href);
 }
 const inline = pairs.some(pair => pair.every(inFirstScreen)) ? 'first_screen'
  : pairs.some(pair => pair.some(node => node.getBoundingClientRect().top >= innerHeight)) ? 'below_first_screen' : 'not_observed';
 return { inline, jump, links };
}

async function checkToolAccess({ report, url, render, fetchLive = fetchPublicGrowthHtml }) {
 const { serp_intent: intent, search_discovery: search } = report;
 const count = intent?.class_counts?.PRODUCT_TOOL;
 const total = intent?.organic_leads_considered;
 if (!['SERPER_GOOGLE_ORGANIC', 'SERPAPI_GOOGLE_ORGANIC'].includes(search?.source) ||
     search.status !== 'FRESH_GOOGLE_ORGANIC_LEADS' || intent?.status !== 'SERP_INTENT_OBSERVED' ||
     count < 2 || !Number.isInteger(total) || !(count > total / 2)) return null;

 let live;
 try { ({ live } = await render(url, { verifyDocument: true, inspectToolControls: true })); } catch {}
 const valid = live?.status === 200 && live.final_url === url && !live.truncated && !live.redirect_chain?.length && !isBotCheck(live.html);
 const captures = valid ? live.tool_controls : null;
 const verified = new Map();
 async function checkLink(raw) {
  let target;
  try { target = validateUrl(raw); } catch { return false; }
  if (target.href === url || !sameSite(target.href, url) || (target.search && !/^\?lang=(?:en|nl|es)$/i.test(target.search))) return false;
  if (!verified.has(target.href) && verified.size < 3) {
   let confirmed = false;
   try {
    const page = await fetchLive(target.href, { redirects: 0, timeout: 3500, limit: 600000 });
    if (page?.status === 200 && page.final_url === target.href && !page.truncated && !page.redirect_chain?.length && !isBotCheck(page.html)) {
     const toolPage = websitePage(target.href, page.html);
     confirmed = toolPage.type === 'interactive_tool' && firstPartyOffers(intent.query, [toolPage]).length > 0;
    }
   } catch {}
   verified.set(target.href, confirmed);
  }
  return verified.get(target.href) === true;
 }
 const viewports = {};
 for (const [name, size] of Object.entries(VIEWPORTS)) {
  const capture = captures?.[name];
  const result = { ...size, status: 'UNVERIFIED' };
  viewports[name] = result;
  if (!capture) continue;
  if (capture.inline === 'first_screen' || capture.jump) {
   result.status = capture.inline === 'first_screen' ? 'INLINE' : 'DIRECT_JUMP';
   continue;
  }
  for (const link of capture.links || []) {
   if (await checkLink(link)) {
    result.status = 'DIRECT_LINK';
    result.url = link;
    break;
   }
  }
  if (result.status !== 'DIRECT_LINK' && !capture.links?.length) {
   result.status = capture.inline === 'below_first_screen' ? 'BELOW_FIRST_SCREEN' : 'NOT_OBSERVED';
  }
 }
 return { url, query: intent.query, observed_at: valid ? live.retrieved_at || null : null, viewports };
}

module.exports = { VIEWPORTS, observeToolControls, checkToolAccess };
