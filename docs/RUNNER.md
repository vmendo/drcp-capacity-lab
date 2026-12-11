# Oracle connection footprint lab — bring your own database

Run all commands from the repository root. Orders is one simulated microservice: each replica is an OS process with its own four persistent client connections, not a separately deployed HTTP API. The workload is an indexed lookup on synthetic orders. The optional APEX viewer is installed separately. No database, VM or wallet is supplied. The client uses Python 3.10+ and python-oracledb Thin. The full measurement adapter targets a **single Oracle instance, an isolated default DRCP pool, CDB root visibility and a service supporting implicit STATEMENT pooling**. Other deployments must pass the checks.

## 1. Prepare an existing Oracle service (DBA + schema owner)

**Tested deployment:** an already-running local Oracle AI Database 26ai Free 23.26.4 container. This is a validation target, not a component of the deliverable. See [validation evidence](../VALIDATION.md).

* Choose a non-production service and agree a window for five clients with four connections each. Have the DBA check that the default pool is already active, its capacity permits the test, and no other users use it throughout the measurement. The owner of the database controls whether DRCP is enabled: **this project never starts, stops or resizes it**. Never designate a production/shared default pool as exclusive. Both connection modes must reach the same database, instance and container. This adapter does not target named pools.
* Use a dedicated workload schema with CREATE SESSION, CREATE TABLE and a small quota (2 MiB suffices on the tested Free lab). As that schema in the target service, execute **`@sql/prepare.sql` once** using SQLcl or SQL*Plus. It creates only DRCP_LAB_ORDERS and its 120 synthetic rows. It fails instead of replacing an existing table. The runner only reads this table. If the fixture was changed, the schema owner may explicitly execute `@sql/reset.sql`; it restores rows in this table only. For cleanup the owner may drop this one table; the runner never does so.
* For **optional footprint measurement**, use a separate read-only observer able to connect to the **CDB root on the same instance**. Example grants for an existing common observer account (DBA runs in root; adapt names, PDB and local security policy):

  ```sql
  grant create session to C##DRCP_LAB_OBS container=current;
  grant select on sys.gv_$instance to C##DRCP_LAB_OBS container=current;
  grant select on sys.v_$session to C##DRCP_LAB_OBS container=current;
  grant select on sys.v_$process to C##DRCP_LAB_OBS container=current;
  grant select on sys.v_$cpool_stats to C##DRCP_LAB_OBS container=current;
  grant select on sys.v_$cpool_conn_info to C##DRCP_LAB_OBS container=current;
  alter user C##DRCP_LAB_OBS set container_data=(CDB$ROOT,FREEPDB1) container=current;
  ```

  These fixed views can expose other sessions; use a lab-scoped, DBA-approved account. Never run the client as SYS. Dedicated counts processes mapped to the uniquely tagged workload sessions. DRCP counts **all open servers of the isolated default pool**, including idle/authentication servers. It is not a per-class server count. The check verifies tagged broker activity and foreign clients; sampling cannot prove exclusivity between observations. DBA confirmation is also required. The default pool stays online even in Dedicated: its idle background footprint is **not** included in the tagged Dedicated count. Neither metric is total instance processes or proof of CPU/memory savings.

## 2. Configure the client

```sh
python -m venv .venv
# Activate .venv for your shell, then:
python -m pip install -r requirements.txt
cp config.example.json local.json
```

Replace the example services and logins. Use an Oracle Easy Connect DSN or an alias in your client configuration (`config_dir` optionally locates tnsnames.ora). Supply an external `wallet_dir` and `LAB_WALLET_PASSWORD` if your Thin TLS configuration needs a wallet. Do not put credentials in the DSN or JSON. Let the client prompt, or provide **LAB_PASSWORD** and **LAB_OBSERVER_PASSWORD** from a secret manager. Set `exclusive_default_pool` to true only after DBA confirmation. Omit observer settings for an application-only comparison. Output defaults to ./Executions relative to the invocation directory. Config, credentials, wallets and output are not repository files.

## 3. Check before generating load

```sh
python lab.py check
python lab.py run --experiment
```

`check` opens one real persistent client connection per mode, reads the fixture, then (if permitted) checks tagged Dedicated processes, DRCP broker gets and the open-server counter while the connections remain open. Dedicated/DRCP PASS means an explicitly requested connection mode served a real lookup; it is **not** evidence of backend process reuse. Footprint PASS also requires single-instance root visibility, correct tagged client counts, matching targets, no foreign broker clients and a positive open count. Login errors, unreachable services, missing fixture, invisible counters or lack of isolation are not reported as zero. Exit status: 0 = ready for the selected profile, 2 = capability unavailable, 1 = invalid input/runtime failure. `run` repeats preflight and refuses to start a footprint experiment if a prerequisite fails; contamination during a run invalidates that run.

For applications where no attributable process counter is available:

```sh
python lab.py check --performance-only
python lab.py run --experiment --performance-only
```

These runs omit process metrics and explicitly report **not measured**. All four executions use fresh clients: Dedicated → DRCP → DRCP → Dedicated, five replica processes, four threads/connections per process, four seconds of warm-up and 120 s measured at 20 ops/s total. No runs overlap; neither the database nor the pool is restarted between runs. `--seconds 10` is a *functional smoke test*, not a performance benchmark.

Each run saves one manifest-checked ZIP (effective config, result, request timings, samples, notes). Throughput counts successful completions in the window. Nearest-rank p95 runs from scheduled arrival to complete response. Latency is local to the test environment, not a production prediction. **No VM access or server CPU is assumed**; global host CPU and Oracle SQL/queue diagnostics from the original instrumented local lab are not part of this portable baseline.

## Optional visualization

Offline verification: `python verify_experiment.py ZIP1 ZIP2 ZIP3 ZIP4` checks the archive checksums, configuration, run order, request totals and p95 without needing Oracle.

The four ZIPs work without a viewer. With a compatible Demo Runs installation: register each ZIP, choose any member and click **Compare experiment**. No APEX/OCI URL is embedded. Optional upload helper: install Playwright locally (`npm install --no-save playwright`, `npx playwright install chromium`), then run `node register-experiment.cjs HTTPS_DEMO_RUNS_URL ZIP1 ZIP2 ZIP3 ZIP4` and sign in yourself. The old filename `register-pair.cjs` forwards to the same entry point. The viewer is not in the load path.
