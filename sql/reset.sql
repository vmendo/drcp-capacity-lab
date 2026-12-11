-- Explicit fixture reset only. The runner itself never changes these rows.
whenever sqlerror exit failure rollback
begin
 if user in ('SYS','SYSTEM') or sys_context('USERENV','CON_NAME')='CDB$ROOT' then
   raise_application_error(-20001,'Wrong schema');
 end if;
end;
/
delete from drcp_lab_orders;
insert into drcp_lab_orders select level,level from dual connect by level<=120;
commit;
