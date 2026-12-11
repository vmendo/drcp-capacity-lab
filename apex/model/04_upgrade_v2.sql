-- Upgrade an already installed first version to the component-oriented model.
declare
    procedure add_column(p_sql varchar2) is
    begin
        execute immediate p_sql;
    exception
        when others then
            if sqlcode != -1430 then
                raise;
            end if;
    end;
begin
    add_column('alter table cap_scenario_service add (component_name varchar2(120))');
    add_column('alter table cap_scenario_service add (domain_name varchar2(80))');
    add_column('alter table cap_scenario_service add (pod_type varchar2(30))');
    add_column('alter table cap_scenario_service add (workload_role varchar2(240))');
end;
/

update cap_scenario_service ss
   set (component_name, domain_name, pod_type, workload_role) = (
       select s.service_name,
              s.domain_name,
              case when s.service_pattern = 'BATCH' then 'WORKER' else 'API' end,
              case when s.service_pattern = 'BATCH' then 'Scheduled or asynchronous processing' else 'Online request processing' end
         from cap_service s
        where s.service_id = ss.service_id
   )
 where component_name is null;

alter table cap_scenario_service modify (component_name not null, domain_name not null, pod_type not null);

create or replace view cap_v_scenario_services as
select ss.scenario_service_id,
       ss.scenario_id,
       ss.component_name,
       ss.domain_name,
       ss.pod_type,
       ss.workload_role,
       s.service_name,
       s.domain_name service_catalog_domain,
       s.service_pattern,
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
  join cap_service s on s.service_id = ss.service_id;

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
