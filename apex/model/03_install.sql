whenever sqlerror exit failure rollback
whenever oserror exit failure rollback
set define off
declare
  n number;
begin
  select count(*) into n from user_objects where substr(object_name,1,4)='CAP_';
  if n<>0 or user in ('SYS','SYSTEM','ADMIN') or sys_context('USERENV','CURRENT_SCHEMA')<>user then
    raise_application_error(-20190,'Use a fresh dedicated parsing schema with no CAP_ objects.');
  end if;
end;
/
prompt Installing the Planner model in the connected parsing schema
@@01_model.sql
@@02_planner_api.sql
@@05_reporting_views.sql
@@06_editable_components.sql
@@07_assessment_experience.sql
@@05_reporting_views.sql
@@02_planner_api.sql
@@08_assessment_snapshots.sql
@@09_evidence.sql
@@10_advisor.sql
@@12_report_chat.sql
@@13_lab_runs.sql
@@14_run_management.sql
begin
    cap_planner_api.seed_demo_data;
end;
/
declare n number;
begin
  select count(*) into n from user_objects where substr(object_name,1,4)='CAP_' and status<>'VALID';
  if n<>0 then raise_application_error(-20191,'Invalid Planner objects: inspect USER_ERRORS before proceeding.'); end if;
end;
/
set define on
prompt Installation complete. Synthetic data loaded.
