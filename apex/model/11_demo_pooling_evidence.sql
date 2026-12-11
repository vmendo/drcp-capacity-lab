-- Optional, synthetic data only. Run after 09/10 in the seeded DEMO planner.
-- No Oracle/network/pool settings are changed. Do not run against customer data.
whenever sqlerror exit failure rollback
declare
  sid number; n number;
  tag constant varchar2(64) := 'Synthetic demo: paired client pool telemetry v1';
begin
  if user in ('SYS','SYSTEM','ADMIN') or sys_context('USERENV','CURRENT_SCHEMA')<>user then raise_application_error(-20100,'Use the isolated synthetic Planner schema'); end if;
  select scenario_id into sid from cap_scenario where scenario_name='Core Banking - Peak Day'
    and lower(description) like '%synthetic%' for update;
  update cap_scenario set db_release='Oracle Database 19c RU 19.25',db_deployment='Exadata on-premises',
    drcp_policy='Allowed in test',cman_present='No'
    where scenario_id=sid and (db_release is null or db_release='Oracle Database 19c RU 19.25')
    and (db_deployment is null or db_deployment='Exadata on-premises')
    and (drcp_policy is null or drcp_policy='Allowed in test') and (cman_present is null or cman_present='No') and cman_release is null;
  if sql%rowcount<>1 then raise_application_error(-20101,'Different environment; not overwriting'); end if;
  select count(*) into n from cap_scenario_service where scenario_id=sid and component_name in ('Fraud Check','Transfers');
  if n<>2 then raise_application_error(-20102,'Unexpected fixture'); end if;
  for c in (select * from cap_scenario_service where scenario_id=sid and component_name in ('Fraud Check','Transfers') for update) loop
    declare
      b number:=c.concurrent_db_per_pod; op number:=c.pool_max_per_pod-1; pods number;
      normal_obs clob; rolling_obs clob;
    begin
      if b is null or b<=0 or op<=b then raise_application_error(-20103,'Not a matching synthetic pool'); end if;
      select ceil(c.replicas_max*replica_multiplier) into pods from cap_scenario_event where scenario_id=sid and event_type='ROLLING_DEPLOYMENT';
      select json_object('source' value tag,'window' value '2026-12-09 10:00–11:00 CET','condition' value 'Normal','scope' value 'One pod','stat' value 'Mean','opened' value op,'borrowed' value b),
             json_object('source' value tag,'window' value '2026-12-09 12:00–12:30 CET','condition' value 'Rolling','scope' value 'All replicas','stat' value 'Mean','opened' value op*pods,'borrowed' value (case when c.component_name='Transfers' then least(b,3) else b end)*pods)
      into normal_obs,rolling_obs from dual;
      if c.detail_json is null then
        update cap_scenario_service set detail_json=json_object('revision' value 1,'origin' value 'Measured',
          'measured' value normal_obs format json,'driver' value 'Oracle JDBC Thin 19.25','library' value 'Oracle UCP 19.25',
          'mode' value 'Dedicated','via' value 'No','release' value 'After each request','state' value 'None identified',
          'changeable' value 'Yes','replicaOrigin' value 'Configured','replicaSource' value 'Synthetic OpenShift manifest' returning clob)
        where scenario_service_id=c.scenario_service_id;
      elsif nvl(json_value(c.detail_json,'$.measured.source'),'other')<>tag then
        raise_application_error(-20104,'Existing profile; not overwriting');
      end if;
      for i in 1..2 loop
        if i=2 then
          update cap_observation set evidence=rolling_obs where component_id=c.scenario_service_id and
            json_value(evidence,'$.source')=tag and json_value(evidence,'$.condition')='Rolling';
        end if;
        insert into cap_observation(component_id,evidence)
        select c.scenario_service_id,case i when 1 then normal_obs else rolling_obs end from dual
        where not exists (select 1 from cap_observation where component_id=c.scenario_service_id and
          json_value(evidence,'$.source')=tag and json_value(evidence,'$.condition')=case i when 1 then 'Normal' else 'Rolling' end);
      end loop;
    end;
  end loop;
  commit;
end;
/
