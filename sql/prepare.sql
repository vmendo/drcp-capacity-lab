-- Run once as the assigned workload schema in the TARGET PDB, never as SYS.
whenever sqlerror exit failure rollback
begin
 if user in ('SYS','SYSTEM') or sys_context('USERENV','CON_NAME')='CDB$ROOT' then
   raise_application_error(-20001,'Use a dedicated workload schema in the target service');
 end if;
end;
/
create table drcp_lab_orders (order_id number primary key, amount number not null);
insert into drcp_lab_orders select level,level from dual connect by level<=120;
commit;
