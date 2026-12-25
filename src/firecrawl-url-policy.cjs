'use strict';
// Addresses that never go to Firecrawl (owner 2026-12-03). The Firecrawl logs showed credits spent on Google redirect
// links, YouTube videos, the owner's own tracker page and Chrome Web Store pages; none of them is a page worth paying for.
// - A Google redirect (google.*/url or /goto) that names its target plainly (?url= / ?q= / ?u=https://…) is replaced by
//   that target, which is then checked like any address. An encoded one (goto?url=CAES…) is skipped: the normal reader
//   follows it for free.
// - Google search pages, video pages, ContentScale's own domains and browser extension stores are skipped.
const VIDEO=/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com|tiktok\.com|dailymotion\.com|twitch\.tv)$/i;
const OWN=/(^|\.)contentscale\.site$/i;
const GOOGLE=/(^|\.)google\.[a-z.]+$/i;
// Google's documentation and help hosts are pages to read, not search pages (owner 2026-12-25).
const GOOGLE_DOCS=/^(developers|support|business)\.google\.[a-z.]+$/i;
// Owner 2026-12-18: a document is billed per page by Firecrawl (368 credits for 5 jobs). Never a page to pay for.
const DOCUMENT=/\.(pdf|docx?|pptx?|xlsx?|odt|ods|odp|rtf|epub)$/i;

function plainTarget(url){
 for(const k of ['url','q','u']){
  const v=url.searchParams.get(k);
  if(v&&/^https?:\/\//i.test(v))return v;
 }
 return null;
}

function firecrawlUrlDecision(raw,depth=0){
 let url;
 try{url=new URL(String(raw))}catch{return {url:null,skip:'INVALID_URL'}}
 if(!/^https?:$/.test(url.protocol))return {url:null,skip:'INVALID_URL'};
 const host=url.hostname.toLowerCase();
 if(GOOGLE.test(host)&&/^\/(goto|url)$/.test(url.pathname)){
  const target=plainTarget(url);
  if(!target||depth>0)return {url:null,skip:'GOOGLE_REDIRECT'};
  return firecrawlUrlDecision(target,depth+1);
 }
 if(host==='chromewebstore.google.com'||(host==='chrome.google.com'&&url.pathname.startsWith('/webstore'))||
    host==='microsoftedge.microsoft.com'||host==='addons.mozilla.org')return {url:null,skip:'APP_STORE'};
 if((GOOGLE.test(host)&&!GOOGLE_DOCS.test(host))||/(^|\.)bing\.com$/i.test(host)||/(^|\.)duckduckgo\.com$/i.test(host))return {url:null,skip:'SEARCH_ENGINE'};
 if(VIDEO.test(host))return {url:null,skip:'VIDEO'};
 if(OWN.test(host))return {url:null,skip:'OWN_SITE'};
 if(DOCUMENT.test(url.pathname))return {url:null,skip:'DOCUMENT'};
 return {url:url.href,skip:null};
}

function skippedError(reason){
 return Object.assign(Error('FIRECRAWL_URL_SKIPPED'),{code:'FIRECRAWL_URL_SKIPPED',reason});
}

module.exports={firecrawlUrlDecision,skippedError};
