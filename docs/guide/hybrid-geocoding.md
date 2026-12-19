# Optional external geocoding

The offline index works without credentials. A local street-number match ends the automatic lookup. When the address includes a street and number but the match is missing or less precise, the worker tries the configured providers in order and uses the first unambiguous street-number match. The local result remains available when the external providers return no sufficiently precise match. Address edits invalidate previous pins, and the automatic worker leaves manually confirmed pins in place.

## Enable providers

In the installation's backend environment, set `GEOCODING_PROVIDER_ORDER` to a comma-separated list such as `tomtom,geoapify`. Set `TOMTOM_GEOCODING_KEY` or `GEOAPIFY_GEOCODING_KEY` for the providers in use and recreate the backend container so it reads the updated environment. Keep the keys in the server's environment file or secret store. The browser never receives them. A provider with a missing key is skipped.

External lookups send only locality, street and street number. They are restricted to Romania. Dedicated member name, family and apartment fields stay in the app. Keep apartment and other unit details in their separate fields in the directory. Enabling a provider sends these address components to that provider and uses the plan's allowance. Check the provider's [Geoapify terms](https://www.geoapify.com/terms-and-conditions/) or [TomTom terms](https://docs.tomtom.com/legal/terms-and-conditions/) and your organization's arrangements for processing personal data.

## Compare sources

In “Calitatea adreselor”, choose “Compară sursele”. Choose all eligible active records or select individual records in the list. “Calculează estimarea” shows the number of people, distinct addresses and maximum external requests for the selected scope. The estimate groups equal locality, street and number within the batch. Start the batch when the scope is correct.

Each batch runs on the geocoding worker and shows its progress. Results show each source's precision, the largest difference between returned positions, and unavailable or rate-limited sources. “Verifică propunerea” opens the proposed building position. Confirm it to create or replace a pin. Comparisons keep confirmed pins in place and discard results when an address or membership status changes. The requesting user can reopen their latest comparison. Comparison rows expire after seven days. Applied pins become part of the member record.

## Usage and storage

- Geoapify allows storing geocoding results subject to applicable attribution. Forward geocoding normally costs one credit per request. Check the daily credits and rate limit of the subscription. [Geoapify usage and pricing](https://www.geoapify.com/pricing/) · [Geoapify terms and attribution](https://www.geoapify.com/terms-and-conditions/)
- TomTom's standard terms restrict server-side storage of results and require written approval for comparison with competing products. Enable `TOMTOM_GEOCODING_STORAGE_APPROVED=true` only if your agreement permits storing automatic and confirmed geocodes. Enable `TOMTOM_GEOCODING_COMPARISON_APPROVED=true` only if written approval covers the comparison, its seven-day result storage, grouping repeat addresses within a batch, and any backup copies. [TomTom terms, section 11](https://docs.tomtom.com/legal/terms-and-conditions/) · [TomTom usage limits](https://docs.tomtom.com/platform/documentation/status-and-support/faqs)
- The worker serializes requests per database and spaces requests to each provider by at least 250 ms. Limits can be shared across applications using the same key. On an HTTP 429 the worker marks that source as rate limited and waits at least one minute before trying it again, or longer when the provider supplies a longer retry interval. An external outage does not prevent offline lookup or calls to the other available provider.
- Provider responses are reduced to coordinates, precision and outcome. Automatic external matches are stored on the matching member record and are never reused as an address cache for other members. Comparison outputs are stored with their batch until expiration. Database backups follow the installation's independent retention policy.
