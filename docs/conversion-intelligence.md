# Conversion Intelligence voor de eigenaar

Open `/owner/metrics` met de bestaande eigenaarsessie. Het app-overzicht blijft gescheiden van de drie WordPress-sites. De rapporten zijn alleen voor de eigenaar. Het openbare telpunt geeft geen cijfers terug.

## Aansluiten

Begin met één website. Gebruik uitsluitend de serverconfiguratie voor sleutels en tokens. Neem deze gegevens nooit op in een WordPress-pagina, een browser of een commit.

| Domein | Voorvoegsel voor serverinstellingen |
|---|---|
| contentscale.site | CS_CI_EN_ |
| nl.contentscale.site | CS_CI_NL_ |
| es.contentscale.site | CS_CI_ES_ |

Voeg per voorvoegsel de gewenste instelling toe, bijvoorbeeld `CS_CI_NL_TRACKER_ID`.

- `TRACKER_ID` verwijst naar het eigen tracker_clients.id. Projectdomein en pagina moeten bij de gekozen website horen. GSC gebruikt alleen geverifieerde zoekopdrachten bij de exacte URL. Het overzicht toont per pagina één zoekopdracht uit de laatste import. De GRAAF-vergelijking gebruikt de opgeslagen score vóór de wijziging en de actuele score bij een geregistreerde verificatie.
- `GA4_PROPERTY` is het numerieke property-ID. Stel ook `CS_GA4_CLIENT_ID`, `CS_GA4_CLIENT_SECRET` en `CS_GA4_REFRESH_TOKEN` in voor een Google-account met leestoegang en de scope analytics.readonly. Activeer de Analytics Data API in het Google-project. Controleer de exacte hostnaam en tijdzone. Sessieduur bewijst niet dat iemand de tekst las.
- `CLARITY_TOKEN` is een Data Export API-token voor een exclusief project van dat domein. Controleer de koppeling handmatig. De projecttotalen worden niet per host gefilterd. De laatste drie dagen worden per serverproces maximaal één keer per zes uur opgehaald. Inspecteer de precieze kliklocaties in Clarity zelf.

## Eigen meting

1. Controleer de privacytekst, toestemming en het cachebeleid. Gebruik een toestemmingsoplossing die expliciet statistiektoestemming vastlegt via WP Consent API. De plug-in vereist zowel wp_has_consent('statistics') als de cookie wp_consent_statistics=allow. Zonder beide signalen blijft de teller stil.
2. Zet `CS_SITE_CONVERSIONS=true` in de app. De bestaande app-meting heeft een eigen schakelaar. De server maakt bij de eerste geldige melding de tabel cs_site_counts aan.
3. Maak een back-up. Installeer na uitrol de nieuwe versie van ContentScale Connect via `/wp-connect/contentscale-connect.zip`. Activeer de meting per site onder Instellingen → ContentScale Connect. Leeg de paginacache. Controleer dat de browser verbinding met https://app.contentscale.site mag maken.
4. Test uitgelogd zonder toestemming, met toestemming en na intrekking. Controleer in het netwerkpaneel dat alleen toegestane acties een POST naar /api/site-conversions geven. Controleer afzonderlijk de drie domeinen. Eigen uitgelogde tests tellen mee.
5. Test Contact Form 7 met een afgesproken testaanvraag. Per paginalading volgt de teller het eerste bewerkte formulier en telt elke stap hoogstens één keer. Alleen wpcf7mailsent na een gemeten verzendpoging telt als bevestiging. Andere formulieren en CRM-kwalificatie vallen buiten deze meting.
6. Schakel de optie per site uit en leeg de cache om te stoppen. Zet de servervariabele uit om alle inzendingen te stoppen.

De browser stuurt alleen toestemming, paginacategorie en actietype. De server bepaalt het domein uit de toegestane Origin. Er worden geen formulierwaarden, volledige pagina-URL’s of bezoekers-ID’s in de meettabel opgeslagen. De server verwerkt normale netwerkgegevens voor de aanvraag en de limiet. Controleer afzonderlijk het logbeleid van de hosting. De rapportage beslaat maximaal 90 UTC-kalenderdagen. Oudere rijen worden bij een volgende melding verwijderd. Publieke browsermeldingen kunnen ontbreken of worden nagebootst. Gebruik ze voor onderzoek, niet als bewijs van een individuele lead of omzet.

## Extra websites

Gebruik een eigen project per exact HTTPS-domein, met voorafgaande toestemming van de website-eigenaar. Voeg in de serveromgeving de variabele `CS_CI_SITES` toe. Voorbeeld met een fictieve website:

```json
[{"host":"example.org","key":"DEMO","goal":"Bevestigde offerteaanvragen"}]
```

De sleutel bevat 2–21 hoofdletters of cijfers en begint met een letter. Gebruik geen dubbele sleutels of domeinen. Gebruik voor dit voorbeeld `CS_CI_DEMO_TRACKER_ID`, `CS_CI_DEMO_GA4_PROPERTY` en `CS_CI_DEMO_CLARITY_TOKEN`. Ook de drie standaardprojecten ondersteunen een doel via het achtervoegsel `GOAL`. Alleen een serverbeheerder kan projecten instellen. Een klant krijgt geen toegang tot het overzicht.

- Voor een externe WordPress-site stel je in wp-config.php de constante `CS_CONVERSION_HOST` in op de exacte host zonder protocol. Activeer daarna pas de optie in de plugin.
- Voor een ander CMS host je het bestand `wordpress/contentscale-connect/conversions.js` op de eigen site. Laad het met `<script defer src="/conversions.js" data-cs-consent="explicit"></script>`. Verbind de toestemmingsmanager met de functie `window.csConversionConsent()`. Die moet uitsluitend bij actuele, expliciete toestemming voor statistieken de booleaanse waarde true teruggeven. Laat de toestemmingsmanager na wijzigingen `document.dispatchEvent(new Event('cs:conversion-consent'))` uitvoeren. Bij ontbrekende toestemming blijft het script stil. Generieke links en paginaweergaven werken zonder WordPress. Voor formulierbevestigingen is een integratie met het gebruikte formulier nodig.
- Het openbare telpunt accepteert uitsluitend aangemelde origins. Dit wijzigt de algemene CORS-configuratie niet. Bezoekers kunnen geen project kiezen via het bericht.

## CRO-werkblad

Leg per website de primaire actie vast en kies een passende noemer. Noteer één waarneming, alternatieve verklaringen en één toetsbare hypothese. Controleer meetkwaliteit vóór een test. Download het werkblad voordat je een andere periode of website kiest. De notities worden niet automatisch in Proof & History opgeslagen.

## Bedrijfsprofiel en conversiedoelen

Kies de website in het eigenaarsdashboard en open stap 01. Leg per markt het aanbod, de doelgroep, de belangrijkste conversie en de bevestiging vast. Beschrijf de route met één stap per regel. Vermeld bij cijfers de meetperiode, bron en gebruikte noemer. Lege velden blijven onbekend. Gebruik geen persoonsgegevens of inloggegevens.

Het profiel wordt in PostgreSQL opgeslagen per domein en projectsleutel. De eerste opslag maakt cs_conversion_profiles aan. De laatst opgeslagen intake is beschikbaar bij de volgende sessie. Bij gelijktijdige bewerking voorkomt een versiecontrole overschrijven. Het primaire doel vervangt de geconfigureerde standaard in het werkblad. Een lege doelwaarde herstelt de standaard. De opgegeven route dient voor analyse en activeert geen tracking. De losse werkbladnotities blijven lokaal en moeten apart worden gedownload.

## Automatic form analysis

In Conversion & Drop-off, each site uses its own consented Contact Form 7 counts for the selected UTC period. The table divides each difference by the preceding count. A dash indicates no denominator. The first investigation targets the largest absolute difference, breaking ties toward confirmation. Page types are checked independently before aggregation. An impossible sequence pauses recommendations. Missing events can still look like real gaps, so verify tracking before making changes.

For a selected site, the optional scenario multiplies the gap by the assumed recovery percentage. For the first transition it then applies observed confirmations per attempt. With no observed downstream yield, that scenario is unavailable. Additional confirmations times the assumed close rate times profile customer value gives hypothetical additional customer value. This assumes unchanged lead quality and excludes costs. Scenarios stay in the browser. A confirmed submission is neither a unique lead nor a sale.

## Van binnenkomst tot verkoop in GA4

In het eigenaarsdashboard onder Acquisition & Engagement verschijnt de route bij een gekoppelde GA4-property. De server gebruikt het bestaande leesaccount voor één extra Analytics Data API-aanvraag per geopend websiteoverzicht. Laat de instelling leeg om deze aanvraag uit te schakelen.

Kies de sleutel van de website. Voor het Nederlandse project zijn er twee opties.

- `CS_CI_NL_GA4_FUNNEL=lead` volgt session_start → generate_lead → qualify_lead → close_convert_lead.
- `CS_CI_NL_GA4_FUNNEL=shop` volgt session_start → view_item → add_to_cart → begin_checkout → purchase.

Optioneel beperkt `CS_CI_NL_GA4_ENTRY=/advies/` de eerste stap tot dat exacte pad, inclusief hoofdletters en afsluitende slash. Gebruik geen queryparameters of persoonsgegevens.

Controleer eerst de events in GA4 en vergelijk bevestigde verkopen met het CRM of de webshop. De koppeling verzendt zelf geen events. Elke stap vereist dezelfde hostnaam en een door GA4 herkende gebruiker. Externe betaalpagina’s en CRM-events zonder passende host of koppeling kunnen buiten beeld vallen.

De gesloten funnel gebruikt actieve gebruikers in volgorde binnen 7, 30 of 90 kalenderdagen volgens de tijdzone van de property. Tussenstappen en latere sessies zijn toegestaan. De uitkomst telt gebruikers die de route voltooien. Eén gebruiker kan meerdere bestellingen plaatsen. Vergelijk alleen perioden met een vergelijkbare opvolgtijd. De grootste absolute daling is het eerste onderzoekspunt. Bij gelijke dalingen verschijnt de vroegste stap.
