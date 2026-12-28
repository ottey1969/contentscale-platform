'use strict';
// Intro block above the form of the free tools (owner 2026-12-05, "doen"): a badge, the lead and three short, true
// benefits with an icon. Styled by src/tool-theme.cjs (these pages always get that theme). No scripts.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ICON={
 search:'<path d="M11 4a7 7 0 1 0 4.2 12.6L20 21.4 21.4 20l-4.8-4.8A7 7 0 0 0 11 4Zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z"/>',
 clock:'<path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 2a7 7 0 1 1 0 14 7 7 0 0 1 0-14Zm-1 2v5.4l4.3 2.6 1-1.7-3.3-2V7h-2Z"/>',
 mail:'<path d="M3 6h18v12H3V6Zm2 2v.3l7 4.4 7-4.4V8H5Zm14 2.7-7 4.4-7-4.4V16h14v-5.3Z"/>',
 pin:'<path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Zm0 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z"/>',
 spark:'<path d="M12 2l2.2 6.3L20.5 10l-6.3 2.2L12 18.5l-2.2-6.3L3.5 10l6.3-1.7L12 2Zm7 12 1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1 1-2.6Z"/>',
 lock:'<path d="M12 2a5 5 0 0 0-5 5v3H5v12h14V10h-2V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Zm3 4a2 2 0 0 1 1 3.7V20h-2v-2.3A2 2 0 0 1 12 14Z"/>',
 link:'<path d="M10.6 13.4a1 1 0 0 1 0-1.4l3.5-3.5a3 3 0 1 1 4.2 4.2l-2 2-1.4-1.4 2-2a1 1 0 1 0-1.4-1.4l-3.5 3.5a1 1 0 0 1-1.4 0ZM13.4 10.6a1 1 0 0 1 0 1.4l-3.5 3.5a3 3 0 1 1-4.2-4.2l2-2 1.4 1.4-2 2a1 1 0 1 0 1.4 1.4l3.5-3.5a1 1 0 0 1 1.4 0Z"/>',
 doc:'<path d="M6 2h8l5 5v15H6V2Zm7 1.5V8h4.5L13 3.5ZM8 11h8v2H8v-2Zm0 4h8v2H8v-2Z"/>'
};
function heroHtml({badge,lead,points}){
 return '<div class="cs-hero"><p class="cs-hero-badge"><span aria-hidden="true"></span>'+esc(badge)+'</p>'
  +'<p class="cs-hero-lead">'+esc(lead)+'</p><ul class="cs-hero-points">'
  +points.map(([icon,text])=>'<li><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">'+(ICON[icon]||ICON.spark)+'</svg><span>'+esc(text)+'</span></li>').join('')
  +'</ul></div>';
}
const RANK={
 en:{badge:'Free · no credit card',points:[['search','Up to 10 keywords, in the country you choose'],['clock','Checked automatically every week'],['mail','An e-mail when your positions change']]},
 nl:{badge:'Gratis · geen creditcard',points:[['search','Tot 10 zoekwoorden, in het land dat je kiest'],['clock','Elke week automatisch gecontroleerd'],['mail','Een e-mail als je posities veranderen']]},
 es:{badge:'Gratis · sin tarjeta de crédito',points:[['search','Hasta 10 palabras clave, en el país que elijas'],['clock','Comprobado automáticamente cada semana'],['mail','Un e-mail cuando cambian tus posiciones']]}
};
const PREWRITE={
 en:{badge:'Free Pre-Write Brief',lead:'Plan a new page before you write it: we research the customer question in Google and in AI answers, and give you a brief to use in your own AI editor.',points:[['search','Google results for your question'],['spark','AI answers compared, Google AI, Perplexity and Claude automatic'],['doc','A brief ready for your AI editor']]},
 nl:{badge:'Gratis paginaplan',lead:'Plan een nieuwe pagina voordat je schrijft: we onderzoeken de klantvraag in Google en in AI-antwoorden, en je krijgt een brief voor je eigen AI-editor.',points:[['search','Google-resultaten voor je vraag'],['spark','AI-antwoorden vergeleken, Google AI, Perplexity en Claude automatisch'],['doc','Een brief klaar voor je AI-editor']]},
 es:{badge:'Plan de página gratuito',lead:'Planifica una página nueva antes de escribirla: investigamos la pregunta del cliente en Google y en las respuestas de IA, y recibes un brief para tu propio editor de IA.',points:[['search','Resultados de Google para tu pregunta'],['spark','Respuestas de IA comparadas, Google AI, Perplexity y Claude automáticos'],['doc','Un brief listo para tu editor de IA']]}
};
const LINKAUDIT={
 en:{badge:'Free · one audit per week',points:[['search','Up to 5 public pages read'],['lock','Read-only: no WordPress login, nothing is changed'],['link','Link proposals inside your own paragraphs']]},
 nl:{badge:'Gratis · één audit per week',points:[['search','Tot 5 openbare pagina\'s gelezen'],['lock','Alleen lezen: geen WordPress-login, er verandert niets'],['link','Linkvoorstellen in je eigen alinea\'s']]},
 es:{badge:'Gratis · una auditoría por semana',points:[['search','Hasta 5 páginas públicas leídas'],['lock','Solo lectura: sin acceso a WordPress, no se cambia nada'],['link','Propuestas de enlaces dentro de tus propios párrafos']]}
};
const pick=(map,lang)=>map[lang]||map.en;
const rankHero=(lang,lead)=>heroHtml({...pick(RANK,lang),lead});
const prewriteHero=lang=>heroHtml(pick(PREWRITE,lang));
const linkAuditHero=(lang,lead)=>heroHtml({...pick(LINKAUDIT,lang),lead});
module.exports={heroHtml,rankHero,prewriteHero,linkAuditHero,RANK,PREWRITE,LINKAUDIT};
