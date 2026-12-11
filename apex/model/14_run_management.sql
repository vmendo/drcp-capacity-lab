create table if not exists cap_lab_manager (login_name varchar2(255) primary key);
-- The installer does not grant run-deletion rights to any APEX login.

create or replace procedure cap_lab_remove(p_scope varchar2,p_target varchar2,p_phrase varchar2) as
 n number; token varchar2(120);
begin
 select count(*) into n from cap_lab_manager where login_name=upper(v('APP_USER'));
 if n<>1 then raise_application_error(-20111,'Run manager access required.');end if;
 if p_scope='one' and p_phrase='DELETE' then
  delete from cap_lab_run where id=to_number(p_target);
  if sql%rowcount<>1 then raise_application_error(-20112,'Run no longer exists.');end if;
 elsif p_scope='all' and p_phrase='DELETE ALL' then
  lock table cap_lab_run in exclusive mode nowait;
  select count(*)||':'||nvl(max(id),0) into token from cap_lab_run;
  if p_target is null or token<>p_target then raise_application_error(-20113,'Registry changed. Refresh first.');end if;
  delete from cap_lab_run;
 else raise_application_error(-20114,'Confirmation does not match.');end if;
end;
/
