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
