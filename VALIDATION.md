# Portable acceptance test

Validated against an **existing Oracle AI Database 26ai Free 23.26.4** instance running in a local container, using a local (no GitHub) Git clone and a fresh Python 3.14 environment installed from requirements.txt. The tested client used the published listener; it did not use container tools, SYSDBA, or local database installation paths. A DBA separately provisioned a fixture schema in FREEPDB1 and a read-only common observer in the root. The fixture owner ran the supplied prepare and reset scripts.

| Acceptance case | Observed |
|---|---|
| Explicit Dedicated connection and fixture lookup | PASS |
| Explicit pooled connection, tagged broker activity and fixture lookup | PASS |
| Tagged Dedicated servers and attributable isolated default-pool open count | PASS |
| Another DRCP class connected | Footprint run refused at preflight |
| No observer supplied | Footprint run refused at preflight; explicit performance-only profile allowed |

Measured smoke experiment **EXP_076F1568BBE3**: four sequential runs, ten measured seconds each, 5 replicas × 4 persistent clients, 200/200 successful requests per run. Time-weighted open counts in order: **20, 4, 9, 20**. These values verify functioning counters and ZIP generation; they are not sizing targets, a latency benchmark, or whole-instance process totals. The database and pool were not restarted. A different DRCP count on the next run is valid; the default pool is not recreated between runs.

Performance-only control **EXP_0EC7C6DB5615**: no observer, five seconds measured per run, 100/100 successful requests in each of four runs. All four ZIPs explicitly report "not measured" and omit process-count values. Both experiments passed offline verification of ZIP integrity and request evidence. No results were uploaded to OCI.

## Integrated repository smoke test

From a clean local clone before the publication cleanup, using the separately prepared 26ai Free database and external credentials:

* Dedicated, DRCP and process visibility all passed preflight. Experiment **EXP_DE00C8FB7ACF** completed 100/100 requests in each of four five-second measurement windows. Time-weighted mean open servers: **20.0 → 7.269 → 11.0 → 20.0**. All four archives passed the offline verifier. This was a functional test, not a latency or sizing benchmark. The smoke ZIPs were not added to the viewer history.
* `python apex/verify_package.py` verified the SQL includes, exported JavaScript against the editable sources, versioned help URL and documentation links.
* On the existing OCI Planner, both links to **About this lab**, the two diagrams, animation controls and all four clipboard commands passed a browser test. The workspace mapping query and install API names were checked on APEX 26.1.6 without allocating an application or running the fresh-install driver. These checks do **not** substitute for a fresh installation in an empty APEX parsing schema.
