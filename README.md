# Oracle connection footprint lab

How many Oracle server processes stay open when five replicas of **one Orders microservice** do the same work with Dedicated connections and with Database Resident Connection Pooling (DRCP)?

Created by Victor Mendo. This independent demo is not an official Oracle project.

| Start here | What you get | What you need |
|---|---|---|
| [Capacity Planner and results viewer (APEX)](docs/APEX.md) | Model an architecture in Home and Components, inspect estimates in Reports, then register measured runs and compare their results in Demo Runs. | An APEX workspace and its own parsing schema. No workload database credentials. |
| [Experiment runner](docs/RUNNER.md) | Generate comparable Dedicated and DRCP executions against an existing Oracle database, one ZIP per execution. | Python, an Orders runtime login, and optionally a read-only process observer. No APEX requirement. |

The ZIP is the hand-off. APEX neither launches the experiment nor sits between Orders and Oracle. The Planner's estimates are not measurements. You can model other services without running them, or run the entire Orders experiment without installing the Planner.

## Run this lab with an AI assistant

Open this checkout in your assistant and paste the prompt below. It reads the [drcp-lab skill](skills/drcp-lab/SKILL.md) directly; no skill installation or APEX AI configuration is required.

```text
Read skills/drcp-lab/SKILL.md and help me run this lab. Start with read-only checks.
Ask whether I want the Orders experiment, the APEX Planner, or both. Tell me what
is ready, what is missing, and what needs my approval before making changes.
Do not ask me to paste passwords into chat.
```

## What actually runs?

![One coordinator starts five parallel Orders replicas](docs/figures/lab-architecture.svg)

Each Orders replica opens **four persistent client connections**. All five use the same Orders credentials and, in a DRCP run, the same connection class. The coordinator starts five fresh replicas per execution, waits for them to exit and then starts the next execution: **Dedicated → DRCP → DRCP → Dedicated**. Neither the database nor the pool is restarted. See the [experiment sequence](docs/figures/experiment-sequence.svg).

Adding another Orders replica is not the same as adding an Inventory microservice. Inventory needs its own workload, pool settings and identity decision; for a separately secured service, provision its runtime schema, grants and data, and configure its own connection class. A class is not a security boundary and a different service does not automatically require a separate named database pool. The supplied runner tests Orders only; simultaneous unrelated pool clients invalidate attribution of the pool-wide process count.

## First experiment

1. Prepare an existing non-production Oracle service following the [SQL order and roles](docs/RUNNER.md). A local 26ai Free image was tested; no database image is distributed.
2. Set the workload and observer DSNs in your private configuration. Run `python lab.py check` before generating load.
3. Run `python lab.py run --experiment`. Keep the four ZIPs under `Executions/`; verify them with `python verify_experiment.py ZIP1 ZIP2 ZIP3 ZIP4` in execution order.
4. Optionally install [APEX](docs/APEX.md), register the ZIPs in **Demo Runs**, then choose **Compare experiment**. **About this lab** explains both diagrams and provides copyable commands.

Read **open server processes first**, followed by completed throughput, errors and end-to-end p95. Twenty client connections in both modes need not mean twenty open Oracle server processes in both modes. A lower process count does not establish lower CPU or memory consumption. Latency reflects the generator, network and database in this test, not production. If process visibility or isolation is unavailable, choose performance-only mode: missing evidence is **not measured**, not zero. See [validation and limitations](VALIDATION.md).

Keep local configuration, wallets, credentials and execution archives out of version control. The repository contains synthetic fixtures, not a customer's architecture or run history.
