-- Read-models for the APEX assessment overview, component contribution charts
-- and report history. The UI intentionally treats the current database as one
-- editable assessment; prior reports are immutable snapshots of that state.

create or replace view cap_v_component_capacity as
select e.event_id,
       e.event_name,
       e.event_type,
       e.replica_multiplier,
       ss.scenario_id,
       ss.scenario_service_id,
       ss.component_name,
       ss.domain_name,
       ss.pod_type,
       ss.schema_name,
       ss.criticality,
       ceil((case when e.event_type = 'NORMAL' then ss.replicas_normal else ss.replicas_max end)
            * e.replica_multiplier * ss.pool_max_per_pod) dedicated_connections,
       ceil((case when e.event_type = 'NORMAL' then ss.replicas_normal else ss.replicas_max end)
            * e.replica_multiplier * least(ss.pool_max_per_pod, ss.concurrent_db_per_pod)) drcp_backend_estimate
  from cap_scenario_event e
  join cap_scenario_service ss on ss.scenario_id = e.scenario_id;

create or replace view cap_v_report_history as
select r.report_id,
       r.generated_at,
       r.report_status,
       r.event_name,
       r.dedicated_peak_total,
       r.drcp_peak_total,
       r.dedicated_peak_per_node,
       r.drcp_peak_per_node,
       r.risk_level,
       r.summary_text,
       row_number() over (partition by r.scenario_id order by r.generated_at desc) report_version
  from cap_report r;

comment on table cap_scenario is 'Single editable assessment header. Physical name is retained for compatibility with the first version.';
