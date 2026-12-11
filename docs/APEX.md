# Install the Planner and results viewer

Use the repository root as the SQLcl working directory. The application export is from APEX 26.1.6. Use a compatible APEX installation and a database supporting the supplied model DDL (including CREATE TABLE IF NOT EXISTS). This database can be separate from the Orders database. No SYS login, observer credentials, AI key, wallet or pre-existing run history is included.

| Order | Who / where | Action |
|---|---|---|
| 1 | DBA and workspace administrator, viewer PDB | Assign a fresh dedicated parsing schema with quota to a workspace. Provide CREATE SESSION, TABLE, VIEW, TRIGGER and PROCEDURE, and direct EXECUTE on SYS.DBMS_CRYPTO for ZIP validation. Provision a workspace login for the application's APEX Accounts authentication. Do not use the Orders login. |
| 2 | Parsing schema, SQLcl | Run `@apex/model/03_install.sql` once. The entry point refuses an existing CAP_ model. Do **not** run every numbered file alphabetically. |
| 3 | Same parsing schema, optional | On the unchanged synthetic fixture only, run `@apex/model/11_demo_pooling_evidence.sql` for example Fraud Check and Transfers profiles. These are illustrative inputs, not measured Orders results. |
| 4 | Same parsing schema, fresh SQLcl session | Run `@apex/install_app.sql MY_WORKSPACE`, substituting your workspace name. The driver allocates a new ID and alias and imports the UI. Do not directly import the payload `application.sql`; this is a fresh-install path, not an upgrade procedure. |
| 5 | Workspace user, browser | Launch the new app from App Builder. Check Home → Components → Reports, then Demo Runs → About this lab. Sign in with an authorized workspace account. Reports and experiment comparison do not require AI. |

The model driver runs 01 (tables), 02 (API), 05–07 (views and editing), then refreshes 05 and 02; 08–10 add snapshots, evidence and advisor logic; 12–14 add conversation, ZIP registration and management. It seeds the synthetic architecture and checks for invalid objects. File 04 is a historical upgrade, **not** a fresh-install step. Oracle DDL commits: after a partial failure inspect the error and use a clean schema; do not rerun or drop objects in a shared schema.

No user has run-deletion rights by default. If required, the model owner can explicitly insert the uppercase authorized APEX login into `CAP_LAB_MANAGER(LOGIN_NAME)` and commit. Keep workspace access restricted to trusted lab participants. Optional AI functionality requires separate provider configuration and an APEX Web Credential; do not add keys to the export or source control. The core lab needs neither outbound AI access nor a cloud subscription.

Generate archives using the [runner guide](RUNNER.md). In Demo Runs choose **Register run**, supply a name, optional notes and one ZIP. Repeat for all four ZIPs from one experiment, select a member and open **Compare experiment**. The registration helper is optional. Do not register smoke tests as performance evidence. To start another experiment, run the runner again; no Planner reinstall, reseed or history purge is needed.
