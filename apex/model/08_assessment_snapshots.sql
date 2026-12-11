-- Additive migration. Never reseed or replace existing single-condition reports.
create table if not exists cap_arch_snapshot (
    snapshot_id number generated always as identity primary key,
    scenario_id number not null references cap_scenario on delete cascade,
    generated_at timestamp default systimestamp not null,
    payload clob not null check (payload is json)
);

create table if not exists cap_arch_report_label (
    snapshot_id number primary key references cap_arch_snapshot on delete cascade,
    report_name varchar2(160 char) not null,
    comments_text varchar2(1000 char)
);

create or replace view cap_current_arch as
    select s.scenario_id, json_object(
        'name' value s.scenario_name, 'platform' value s.platform_name,
        'nodes' value s.db_nodes, 'limit' value s.per_node_limit,
        'target' value s.target_util_pct, 'method' value 1,
        'events' value (select json_arrayagg(json_object(
            'name' value e.event_name,'type' value e.event_type,'factor' value e.replica_multiplier)
            order by e.display_sequence,e.event_id returning clob)
            from cap_scenario_event e where e.scenario_id=s.scenario_id),
        'components' value (select json_arrayagg(json_object(
            'id' value c.scenario_service_id,'name' value c.component_name,
            'normal' value c.replicas_normal,'max' value c.replicas_max,
            'pool' value c.pool_max_per_pod,'busy' value c.concurrent_db_per_pod,
            'candidate' value c.drcp_candidate,'pattern' value c.service_pattern,
            'criticality' value c.criticality,'grp' value c.capacity_group)
            order by c.scenario_service_id returning clob)
            from cap_v_scenario_services c where c.scenario_id=s.scenario_id)
        returning clob) payload
    from cap_scenario s where s.scenario_id=(select min(scenario_id) from cap_scenario);

create or replace procedure cap_capture_architecture(
    p_name varchar2, p_comments varchar2, p_seen clob, p_id out number
) as
    l_payload clob;
    l_scenario number;
begin
    if trim(p_name) is null or length(trim(p_name))>160 or length(trim(p_comments))>1000 then
        raise_application_error(-20001,'Enter a report name (up to 160 characters) and optional comments (up to 1000).');
    end if;
    select scenario_id,payload into l_scenario,l_payload from cap_current_arch;
    if p_seen is null or dbms_lob.compare(l_payload,p_seen)<>0 then
        raise_application_error(-20002,'Settings changed since this preview. Reload Reports before saving.');
    end if;
    insert into cap_arch_snapshot(scenario_id,payload) values(l_scenario,l_payload) returning snapshot_id into p_id;
    insert into cap_arch_report_label values(p_id,trim(p_name),trim(p_comments));
end;
/
