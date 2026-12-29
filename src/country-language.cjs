'use strict';
// The main search language per country, one list for the whole platform (rank tracker, Free Pre-Write AI answers).
// The main search language per country (the visitor can change it). Not a claim about the country; only a default.
const DEFAULT_LANGUAGE = { us: 'en', gb: 'en', ca: 'en', au: 'en', ie: 'en', nz: 'en', za: 'en', in: 'en', sg: 'en', ph: 'en', my: 'en',
  nl: 'nl', be: 'nl', de: 'de', at: 'de', ch: 'de', fr: 'fr', es: 'es', mx: 'es', ar: 'es', cl: 'es', co: 'es', pe: 'es', ec: 'es', bo: 'es', py: 'es', uy: 'es', ve: 'es', cr: 'es', pa: 'es', gt: 'es', hn: 'es',
  sv: 'es', ni: 'es', do: 'es', pr: 'es', it: 'it',
  pt: 'pt', br: 'pt', pl: 'pl', se: 'sv', dk: 'da', no: 'no', fi: 'fi', tr: 'tr', ru: 'ru', ae: 'ar', sa: 'ar', qa: 'ar', kw: 'ar',
  bh: 'ar', om: 'ar', eg: 'ar', ma: 'ar', cn: 'zh', hk: 'zh', tw: 'zh', jp: 'ja', kr: 'ko', id: 'id', th: 'th', vn: 'vi', lu: 'fr' };
// The language for a search country code ("uk" is Google's code for gb); '' when unknown.
function countryLanguage(code) {
  const c = String(code || '').trim().toLowerCase();
  return DEFAULT_LANGUAGE[c === 'uk' ? 'gb' : c] || '';
}
module.exports = { DEFAULT_LANGUAGE, countryLanguage };
