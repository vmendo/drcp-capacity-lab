---
name: drcp-lab
description: Guide users through the Orders Dedicated vs DRCP experiment, the APEX Capacity Planner, or both in the drcp-capacity-lab repository. Use it to assess readiness, install the chosen track, or interpret measured run archives.
---

# DRCP lab

Start in the user's checkout of `drcp-capacity-lab`. If this skill was installed elsewhere, locate the checkout first and use the guides from that revision. Ask which outcome the user wants **only if unclear**: run Orders, use the Planner, or connect the two via ZIPs. If they already have results, offer offline verification before proposing another run.

Start with read-only local checks: identify the revision, relevant tools, configuration **keys** and available inputs. Tell the user what is ready, what is missing and which target you would use. Never ask for passwords in chat or print secret values. Use an interactive login or an existing secret reference. Before installing, changing a schema, generating load or uploading ZIPs, identify the target, expected effects and scope, and get approval. A request to review readiness is not permission to deploy.

## Runner: measure Orders

Use the [runner guide](../../docs/RUNNER.md) for roles, grants, SQL order, configuration and commands. No APEX login is needed.

1. Confirm the non-production workload service and runtime login. For a process comparison, also confirm the observer target and ask whether the DBA can reserve the default pool exclusively for this experiment. Do not infer exclusivity from a quiet sample. For existing ZIPs alone, no database access is needed.
2. Before load, agree what counts as success: fewer open servers at comparable completed throughput, error count and end-to-end p95. Record the user's tolerances if supplied; otherwise report differences without inventing a pass threshold.
3. Use the documented preflight. If attribution fails, stop and explain why. Offer performance-only mode as a different question; label the footprint **not measured**, never zero. Do not change or restart the database or pool to pass a check.
4. Separate the short functional smoke test from the full four-run experiment. Keep the workload unchanged across Dedicated → DRCP → DRCP → Dedicated. Verify the four archives from **one** experiment in execution order; never substitute a smoke ZIP for a full run.
5. Report each run's measured open server count (time-weighted mean), completed throughput, errors and p95. Compare both repetitions. Twenty clients do not imply twenty open servers. A result such as 20 vs 4 is not a target. If the footprint falls but p95 worsens, state both; do not infer CPU or memory savings or predict production latency.

## APEX: plan or visualize

Use the [APEX guide](../../docs/APEX.md) for prerequisites, SQL ownership and installation order. The viewer can use a different database from Orders and does not need workload credentials or an AI key.

1. Ask whether to use an existing Planner or install a new one. For an existing viewer, ask only for its intended URL and login method; do not request DBA credentials or reinstall. For a new install, confirm compatible APEX, target workspace and a fresh mapped parsing schema. If existing Planner objects are present, stop rather than treating the fresh installer as an upgrade.
2. For capacity planning, confirm Home → Components → Reports works without AI. Label architecture inputs and estimates as such: a modeled pooling opportunity is not measured savings.
3. For measured results, verify the ZIPs offline first. With permission, register them in the chosen viewer and check **Demo Runs → Compare experiment** against the verified archive values. Do not register smoke runs as performance evidence or clear previous history.

Finish with what was actually checked or executed, what remains unverified, and the next decision. For an experiment, include the ID, four archive paths and the performance trade-off; for a viewer-only task, give the verified app location and pages instead. Do not report a tested installation or a resource saving unless the evidence supports it.
