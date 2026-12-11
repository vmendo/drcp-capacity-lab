-- Assessment experience upgrade: one editable assessment and immutable report snapshots.
alter table cap_report add (
    event_id number references cap_scenario_event(event_id),
    event_name varchar2(120)
);

create or replace view cap_v_assessment_summary as
select s.scenario_id,
       s.scenario_name,
       s.platform_name,
       s.db_nodes,
       s.per_node_limit,
       s.target_util_pct,
       ceil(s.per_node_limit * s.target_util_pct / 100) operational_budget_per_node,
       s.db_nodes * s.per_node_limit total_technical_limit,
       s.db_nodes * ceil(s.per_node_limit * s.target_util_pct / 100) total_operational_budget,
       (select count(*) from cap_scenario_service ss where ss.scenario_id = s.scenario_id) component_count,
       (select count(*) from cap_scenario_event e where e.scenario_id = s.scenario_id) condition_count,
       (select max(r.generated_at) from cap_report r where r.scenario_id = s.scenario_id) last_report_at
  from cap_scenario s;

create or replace view cap_v_capacity_budget as
select c.scenario_id,
       c.event_id,
       c.event_name,
       c.event_type,
       c.component_name label,
       c.dedicated_connections value,
       'COMPONENT' budget_type
  from cap_v_component_capacity c
union all
select s.scenario_id,
       e.event_id,
       e.event_name,
       e.event_type,
       'Available operational budget' label,
       greatest(0, s.db_nodes * ceil(s.per_node_limit * s.target_util_pct / 100)
          - (select nvl(sum(x.dedicated_connections), 0)
               from cap_v_component_capacity x
              where x.event_id = e.event_id)) value,
       'AVAILABLE' budget_type
  from cap_scenario s
  join cap_scenario_event e on e.scenario_id = s.scenario_id;

