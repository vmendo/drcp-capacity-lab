-- Components are managed directly by the assessment. The legacy service catalog
-- remains optional, so new components can be entered without a technical ID.
begin
    execute immediate 'alter table cap_scenario_service modify (service_id null)';
exception
    when others then
        if sqlcode != -1451 then
            raise;
        end if;
end;
/
alter table cap_scenario_service modify (domain_name default 'General');
alter table cap_scenario_service modify (pod_type default 'API');

create or replace trigger cap_scenario_service_bi
before insert on cap_scenario_service
for each row
begin
    if :new.scenario_id is null then
        select min(scenario_id) into :new.scenario_id from cap_scenario;
    end if;
end;
/

create or replace view cap_v_scenario_services as
select ss.scenario_service_id,
       ss.scenario_id,
       ss.component_name,
       ss.domain_name,
       ss.pod_type,
       ss.workload_role,
       s.service_name,
       s.domain_name service_catalog_domain,
       nvl(s.service_pattern, case when ss.pod_type = 'WORKER' then 'BATCH' else 'STATELESS' end) service_pattern,
       ss.replicas_min,
       ss.replicas_normal,
       ss.replicas_max,
       ss.pool_min_per_pod,
       ss.pool_max_per_pod,
       ss.concurrent_db_per_pod,
       ss.schema_name,
       ss.capacity_group,
       ss.connection_class,
       ss.criticality,
       ss.drcp_candidate,
       ss.notes
  from cap_scenario_service ss
  left join cap_service s on s.service_id = ss.service_id;
