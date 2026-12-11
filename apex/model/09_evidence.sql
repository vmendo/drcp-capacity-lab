-- Additive upgrade: retain all existing component values and snapshot CLOBs.
declare
 n number;
 procedure col(t varchar2,c varchar2,def varchar2) is n number; begin
 select count(*) into n from user_tab_columns where table_name=t and column_name=c;
 if n=0 then execute immediate 'alter table '||t||' add ('||c||' '||def||')';end if;end;
begin
 col('CAP_SCENARIO','DB_DEPLOYMENT','varchar2(100)');
 col('CAP_SCENARIO','DB_RELEASE','varchar2(80)');
 col('CAP_SCENARIO','DRCP_POLICY','varchar2(60)');
 col('CAP_SCENARIO','CMAN_PRESENT','varchar2(20)');
 col('CAP_SCENARIO','CMAN_RELEASE','varchar2(80)');
 col('CAP_SCENARIO_SERVICE','DETAIL_JSON','clob check (detail_json is json)');
 select count(*) into n from user_tab_columns where table_name='CAP_SCENARIO_SERVICE' and column_name='CONCURRENT_DB_PER_POD' and nullable='N';
 if n=1 then execute immediate 'alter table cap_scenario_service modify (concurrent_db_per_pod null)';end if;
end;
/
alter table cap_scenario_service modify (concurrent_db_per_pod default null);
create table if not exists cap_observation (
 id number generated always as identity primary key,
 component_id number not null references cap_scenario_service(scenario_service_id) on delete cascade,
 captured_at timestamp default systimestamp not null,
 evidence clob not null check(evidence is json)
);
create or replace trigger cap_busy_provenance before update of concurrent_db_per_pod on cap_scenario_service for each row
begin
 if not updating('DETAIL_JSON') and nvl(:new.concurrent_db_per_pod,-1)<>nvl(:old.concurrent_db_per_pod,-1) then
 select json_mergepatch(nvl(:old.detail_json,'{}'), '{"origin":null,"reason":null,"measured":null}' returning clob) into :new.detail_json from dual;
 end if;
end;
/
create or replace view cap_current_arch as
    select s.scenario_id, json_object(
        'name' value s.scenario_name, 'platform' value s.platform_name,
        'nodes' value s.db_nodes, 'limit' value s.per_node_limit,
        'target' value s.target_util_pct, 'method' value 2, 'environment' value json_object('deployment' value s.db_deployment,'dbVersion' value s.db_release,'drcpPolicy' value s.drcp_policy,'cman' value s.cman_present,'cmanVersion' value s.cman_release),
        'events' value (select json_arrayagg(json_object(
            'name' value e.event_name,'type' value e.event_type,'factor' value e.replica_multiplier)
            order by e.display_sequence,e.event_id returning clob)
            from cap_scenario_event e where e.scenario_id=s.scenario_id),
        'components' value (select json_arrayagg(json_object(
            'id' value c.scenario_service_id,'name' value c.component_name,
            'normal' value c.replicas_normal,'max' value c.replicas_max,
            'pool' value c.pool_max_per_pod,'busy' value c.concurrent_db_per_pod,
            'profile' value ss.detail_json format json, 'observations' value (select json_arrayagg(o.evidence format json order by o.id desc returning clob) from cap_observation o where o.component_id=c.scenario_service_id), 'candidate' value c.drcp_candidate,'pattern' value c.service_pattern,
            'criticality' value c.criticality,'grp' value c.capacity_group returning clob)
            order by c.scenario_service_id returning clob)
            from cap_v_scenario_services c join cap_scenario_service ss on ss.scenario_service_id=c.scenario_service_id where c.scenario_id=s.scenario_id)
        returning clob) payload
    from cap_scenario s where s.scenario_id=(select min(scenario_id) from cap_scenario);
