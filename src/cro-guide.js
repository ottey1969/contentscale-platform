const phases=['Business Profile','Tracking Health','Traffic & Search Intent','Conversion Funnel','Visitor Behaviour','Recommendations','Testing & Proof'];
const topics=['What to investigate','Why it matters','Where to find the data','Possible causes','Recommended actions','How to validate'];
const guidance=[
 [
 ['Define the offer, audience and primary outcome. When does a lead qualify?','Wat verkoop je, aan wie en wanneer telt een aanvraag als gekwalificeerd?'],
 ['A scan, an enquiry and a paying customer have different business value.','Maak onderscheid tussen een scan, een aanvraag en een betalende klant.'],
 ['Interview the owner. Review the offer, CRM stages and confirmed orders.','Vraag de eigenaar naar verkoopdoelen en controleer de CRM-fasen en bestellingen.'],
 ['Teams may count clicks as leads or use different qualification criteria.','Mogelijk telt het team klikken als leads of verschillen de criteria.'],
 ['Agree on the goal, the eligible group, the time window and who confirms success.','Spreek doel, doelgroep, meetperiode en verantwoordelijke af.'],
 ['Classify a sample of recent enquiries together. Resolve disagreements before measuring.','Beoordeel samen enkele aanvragen. Los verschillen op voordat je gaat meten.']
 ],[
 ['Does one consented test journey generate exactly one confirmed outcome across domains?','Controleer of één toegestane test van landingspagina tot app één bevestigd resultaat oplevert.'],
 ['A missing confirmation can look like abandonment.','Een ontbrekende bevestiging kan op uitval lijken.'],
 ['Compare tag diagnostics, GA4 DebugView, application records and CRM confirmations.','Vergelijk tagcontrole, GA4 DebugView, appgegevens en CRM-bevestigingen.'],
 ['Check duplicate triggers, consent changes and lost source information at redirects.','Controleer dubbele triggers, toestemming en bronverlies bij doorsturen.'],
 ['Trace one test per language and device. Record each event and timestamp without personal data.','Volg één test per taal en apparaat. Noteer gebeurtenissen en tijdstippen zonder persoonsgegevens.'],
 ['Repeat after fixes. Verify deduplication, attribution and refusal of analytics consent.','Herhaal de test. Controleer dubbeltellingen, herkomst en weigering van toestemming.']
 ],[
 ['Which queries and channels bring eligible visitors to this landing page?','Welke zoekopdrachten en kanalen brengen relevante bezoekers naar deze pagina?'],
 ['Visitors looking for instructions may be earlier in their decision process.','Wie uitleg zoekt, is mogelijk nog niet klaar om te kopen.'],
 ['Use Search Console by query and page, GA4 by channel, device and landing page, and the page itself.','Bekijk zoekopdracht en pagina in Search Console en kanaal, apparaat en instappagina in GA4.'],
 ['Consider language mismatches, irrelevant search terms or a misleading promise.','Onderzoek verkeerde taal, irrelevante zoekwoorden en een onduidelijke belofte.'],
 ['Compare the headline and first action with the main query. Separate English and Spanish routes.','Vergelijk kop en eerste actie met de zoekvraag. Onderzoek Engels en Spaans apart.'],
 ['Track qualified leads per eligible landing session. Keep clicks and sessions separate.','Meet gekwalificeerde leads per relevante sessie. Houd klikken en sessies apart.']
 ],[
 ['Trace ordered steps from the landing page to a confirmed outcome. Where do people stop?','Volg de stappen van landingspagina tot bevestiging. Waar stopt de bezoeker?'],
 ['The highest percentage loss can differ from the largest number of lost visitors.','De grootste procentuele uitval kan bij een andere stap zitten dan het grootste aantal afhakers.'],
 ['Use a GA4 funnel, verified application events and CRM outcomes for the same cohort.','Gebruik een GA4-funnel, bevestigde appgebeurtenissen en CRM-resultaten voor dezelfde groep.'],
 ['Investigate missing events, waiting times, failed scans or a hidden next step.','Onderzoek ontbrekende metingen, wachttijd, mislukte scans en een moeilijk vindbare vervolgstap.'],
 ['Enter unique visitor counts in the calculator. Split starts, completions and result views.','Vul unieke bezoekers in. Onderscheid gestarte scans, afgeronde scans en bekeken resultaten.'],
 ['Divide by the starting count of each step. Overall compares the final count with the first.','Deel per stap door het beginaantal. Voor overall deel je het laatste aantal door het eerste.']
 ],[
 ['What do visitors encounter just before leaving? Reproduce the journey on mobile and desktop.','Wat ziet iemand vlak voor uitval? Doorloop de route op mobiel en desktop.'],
 ['A drop-off rate identifies a location. Behaviour helps you investigate the reason.','Uitval laat zien waar mensen stoppen. Gedrag geeft aanwijzingen over de oorzaak.'],
 ['Review permitted, masked Clarity recordings, heatmaps, error logs and customer feedback.','Bekijk toegestane, afgeschermde opnames, heatmaps, foutmeldingen en klantfeedback.'],
 ['Repeated taps can indicate an unresponsive control, slow loading or unclear feedback.','Herhaald tikken kan wijzen op een defecte knop, traag laden of onduidelijke feedback.'],
 ['Group recurring obstacles by device and step. Record only anonymised observations.','Groepeer terugkerende problemen per apparaat en stap. Noteer alleen anonieme observaties.'],
 ['Reproduce the issue and compare affected journeys with successful ones.','Probeer het probleem te herhalen en vergelijk met geslaagde routes.']
 ],[
 ['Which obstacle has evidence and a plausible effect on a business outcome?','Welk obstakel is onderbouwd en kan het bedrijfsdoel beïnvloeden?'],
 ['Separating observation from hypothesis prevents an assumption becoming a diagnosis.','Houd waarneming en hypothese uit elkaar om voorbarige conclusies te voorkomen.'],
 ['Combine funnel counts, recordings, audit evidence and sales feedback.','Combineer de funnel, opnames, auditbevindingen en feedback van verkoop.'],
 ['Check competing explanations such as traffic quality, seasonality and measurement errors.','Onderzoek alternatieven zoals verkeerskwaliteit, seizoen en meetfouten.'],
 ['Rank options by impact, confidence and ease. Propose one change and a measurable prediction.','Prioriteer op impact, zekerheid en gemak. Kies één wijziging en voorspel een meetbaar effect.'],
 ['Define the primary metric, quality safeguards and a result that would disprove the hypothesis.','Kies een hoofdmeting, bewaak kwaliteit en bepaal wanneer je hypothese niet klopt.']
 ],[
 ['Compare baseline, intervention, dates, sample sizes and confirmed outcomes.','Vergelijk nulmeting, wijziging, datums, groepsgrootte en bevestigde resultaten.'],
 ['A difference over time can reflect other changes in the business.','Een verschil tussen periodes kan ook een andere oorzaak hebben.'],
 ['Review experiment assignments, analytics, CRM results and Proof & History.','Bekijk testgroepen, bezoekgegevens, CRM-resultaten en Proof & History.'],
 ['Check campaign changes, unequal groups, early stopping and missing late conversions.','Controleer campagnes, ongelijke groepen, te vroeg stoppen en late conversies.'],
 ['Report the percentage-point difference and relative change against the original rate.','Noteer het verschil in procentpunten en de relatieve verandering ten opzichte van de oude waarde.'],
 ['Use a controlled comparison where feasible. Document uncertainty, lead quality and the next decision.','Gebruik waar mogelijk een controlegroep. Noteer onzekerheid, leadkwaliteit en het vervolg.']
 ]
];
