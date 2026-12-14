# App homepage counts

Disabled by default. Set CS_HOME_TRAFFIC=true only after reviewing the consent notice, retention and proxy configuration. Restart to apply changes. Leave it unset to disable the client, collection and reporting. This change does not instrument WordPress or customer sites.

With the flag enabled, the first accepted event creates cs_home_counts in PostgreSQL. The app needs CREATE permission for that first write. Each accepted write removes counts older than the current and previous 89 UTC calendar days. A disabled or idle collector does not purge data automatically. Review existing counts when decommissioning.

Open /owner/metrics with an owner session. Verify the collector from a separate profile on an app homepage. Before consent, on rejection and after withdrawal, no event should reach /api/home-traffic. After accepting analytics, expect a view and at most one click per supported group per page load. Reloading counts again. Owner sessions, common bot user agents, DNT and GPC are excluded. The per-IP rate limiter uses transient process memory. Verify reverse proxy headers and infrastructure logging separately.

The dashboard groups counts by app host language and referring category. Direct includes missing referrers. Classifications are approximate. No raw referrer, URL, form fields or visitor ID go in the payload. These are client-reported events and may be blocked or spoofed. Do not treat them as unique visitors, sessions, completed scans or attributed sales.

The top single-page scanner reports a trusted button click, a request attempt after client validation, and a successful result rendered by the page. The request hook passes no URL, HTML, score or result data. Each stage counts at most once per page load across both URL and paste modes. A retry can still advance the page to a later stage. The separate full scanner and bulk tools are excluded. Counts are independent aggregates. Differences may reflect consent changes, network loss or a reporting window boundary. Do not label the difference as confirmed abandonment.
