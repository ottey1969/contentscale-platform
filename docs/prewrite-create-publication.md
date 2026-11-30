# Recording a different publication URL in Pre-Write

A CREATE brief keeps its approved research target. If the owner chose another path on the same origin, the publication report records the published URL in `url` and the exact original target in the optional `original_target_url` field of `contentscale.implementation.v1`. An ordinary report for the original target needs no additional field.

This applies to the explicit Pre-Write publication action. Drafts and existing-page optimizations still use their exact approved target. Neither action edits the website, creates redirects, or changes an approved brief's slug.

Before Tracker enrols the alternate URL, a live read must return that exact URL without redirects and contain the approved content. If a canonical is declared, it must match the published URL. The publication entry and verification remain in the existing Proof & History storage. Existing Tracker rows and baselines are reused without rewriting them. Free Pre-Write continues to operate without Tracker.
