-- SQLcl: connect as the model owner, then @apex/install_app.sql WORKSPACE_NAME
whenever sqlerror exit failure rollback
whenever oserror exit failure rollback
set define on serveroutput on
declare
  ws varchar2(255) := upper('&1');
  app number;
  n number;
begin
  select count(*) into n from apex_workspace_schemas where workspace_name=ws and schema=user;
  if n<>1 then raise_application_error(-20192,'Workspace must map to the connected parsing schema.'); end if;
  select count(*) into n from user_objects where object_name in ('CAP_LAB_UPLOAD','CAP_REPORT_CHAT','CAP_PLANNER_API') and status='VALID' and object_type in ('PACKAGE','PROCEDURE');
  if n<>3 then raise_application_error(-20193,'Install and validate the model first.'); end if;
  apex_application_install.clear_all;
  apex_application_install.set_workspace(ws);
  apex_application_install.set_schema(user);
  apex_application_install.generate_application_id;
  app:=apex_application_install.get_application_id;
  apex_application_install.set_application_alias('DRCP-LAB-'||app);
  apex_application_install.generate_offset;
  apex_application_install.set_auto_install_sup_obj(false);
  dbms_output.put_line('New application ID: '||app||'; alias: DRCP-LAB-'||app);
end;
/
@@application.sql
