create or replace package cap_planner_api as
    procedure seed_demo_data;
    procedure reset_demo_data;
    procedure generate_report(
        p_scenario_id in cap_scenario.scenario_id%type,
        p_event_id    in cap_scenario_event.event_id%type default null,
        p_report_id   out cap_report.report_id%type
    );
end cap_planner_api;
/

create or replace package body cap_planner_api as
    procedure reset_demo_data is
    begin
        delete from cap_report_finding;
        commit;
        delete from cap_report;
        commit;
        delete from cap_scenario_event;
        commit;
        delete from cap_scenario_service;
        commit;
        delete from cap_scenario;
        commit;
        delete from cap_service;
        commit;
    end reset_demo_data;

    procedure seed_demo_data is
        l_scenario_id number;
        procedure add_service(
            p_name varchar2, p_domain varchar2, p_pattern varchar2, p_schema varchar2,
            p_min number, p_normal number, p_max number, p_pool_min number, p_pool_max number,
            p_concurrent number, p_group varchar2, p_class varchar2, p_criticality varchar2, p_candidate varchar2
        ) is
            l_service_id number;
        begin
            insert into cap_service(service_name, domain_name, service_pattern, description, default_schema_name)
            values (p_name, p_domain, p_pattern, 'Synthetic service supplied with the DRCP capacity-planner demonstration.', p_schema)
            returning service_id into l_service_id;
            insert into cap_scenario_service(
                scenario_id, service_id, component_name, domain_name, pod_type, workload_role,
                replicas_min, replicas_normal, replicas_max,
                pool_min_per_pod, pool_max_per_pod, concurrent_db_per_pod, schema_name,
                capacity_group, connection_class, criticality, drcp_candidate
            ) values (
                l_scenario_id, l_service_id, p_name, p_domain,
                case when p_pattern = 'BATCH' then 'WORKER' else 'API' end,
                case when p_pattern = 'BATCH' then 'Scheduled or asynchronous processing' else 'Online request processing' end,
                p_min, p_normal, p_max,
                p_pool_min, p_pool_max, p_concurrent, p_schema,
                p_group, p_class, p_criticality, p_candidate
            );
        end add_service;
    begin
        reset_demo_data;
        insert into cap_scenario(
            scenario_name, description, platform_name, db_nodes, per_node_limit, target_util_pct
        ) values (
            'Core Banking - Peak Day',
            'Synthetic OpenShift core-banking platform. Values are illustrative and must be calibrated with observed workload data.',
            'OpenShift', 4, 20000, 70
        ) returning scenario_id into l_scenario_id;

        add_service('Customer Profile', 'Customer', 'STATELESS', 'CUSTOMER_APP', 4, 12, 30, 3, 15, 2, 'STANDARD', 'CB.CUSTOMER_V1', 'MEDIUM', 'Y');
        add_service('Accounts API', 'Core Banking', 'TRANSACTIONAL', 'ACCOUNTS_APP', 8, 24, 60, 5, 25, 5, 'CRITICAL', 'CB.ACCOUNTS_V1', 'CRITICAL', 'Y');
        add_service('Accounts Daily Batch', 'Core Banking', 'BATCH', 'ACCOUNTS_APP', 2, 6, 12, 2, 12, 8, 'BATCH', 'CB.ACCOUNTS_BATCH', 'HIGH', 'N');
        add_service('Transfers', 'Payments', 'TRANSACTIONAL', 'TRANSFERS_APP', 10, 30, 80, 5, 30, 6, 'CRITICAL', 'CB.TRANSFERS_V1', 'CRITICAL', 'Y');
        add_service('Cards', 'Cards', 'STATELESS', 'CARDS_APP', 6, 20, 50, 4, 20, 3, 'STANDARD', 'CB.CARDS_V1', 'HIGH', 'Y');
        add_service('Fraud Check', 'Risk', 'STATELESS', 'FRAUD_APP', 8, 32, 90, 4, 25, 4, 'CRITICAL', 'CB.FRAUD_V1', 'CRITICAL', 'Y');
        add_service('Reference Data', 'Reference', 'STATELESS', 'REFERENCE_APP', 3, 10, 24, 2, 12, 1, 'STANDARD', 'CB.REFERENCE_V1', 'LOW', 'Y');
        add_service('Notifications', 'Engagement', 'STATELESS', 'NOTIFY_APP', 4, 16, 40, 2, 15, 2, 'STANDARD', 'CB.NOTIFY_V1', 'MEDIUM', 'Y');
        add_service('Regulatory Reporting', 'Reporting', 'BATCH', 'REPORTING_APP', 2, 6, 12, 2, 18, 10, 'BATCH', 'CB.REPORTING_V1', 'HIGH', 'N');

        insert into cap_scenario_event(scenario_id, event_name, event_type, replica_multiplier, description, display_sequence)
        values (l_scenario_id, 'Normal operation', 'NORMAL', 1, 'Expected business-day load using normal replicas.', 10);
        insert into cap_scenario_event(scenario_id, event_name, event_type, replica_multiplier, description, display_sequence)
        values (l_scenario_id, 'HPA demand peak', 'HPA_PEAK', 1, 'All services at their configured maximum replica count.', 20);
        insert into cap_scenario_event(scenario_id, event_name, event_type, replica_multiplier, description, display_sequence)
        values (l_scenario_id, 'Rolling deployment', 'ROLLING_DEPLOYMENT', 1.25, '25 percent maxSurge: old and new pods coexist during deployment.', 30);
        insert into cap_scenario_event(scenario_id, event_name, event_type, replica_multiplier, description, display_sequence)
        values (l_scenario_id, 'Recovery burst', 'RECOVERY', 1.10, '10 percent temporary surge after service recovery.', 40);
        commit;
    end seed_demo_data;

    procedure generate_report(
        p_scenario_id in cap_scenario.scenario_id%type,
        p_event_id    in cap_scenario_event.event_id%type default null,
        p_report_id   out cap_report.report_id%type
    ) is
        l_nodes number;
        l_limit number;
        l_target number;
        l_dedicated_peak number := 0;
        l_drcp_peak number := 0;
        l_dedicated_per_node number;
        l_drcp_per_node number;
        l_risk varchar2(10);
        l_threshold number;
        l_summary varchar2(4000);
        l_event_name varchar2(120);
        l_event_type varchar2(30);
        l_event_multiplier number;
        l_event_id number;
        l_dedicated number;
        l_drcp number;
    begin
        select db_nodes, per_node_limit, target_util_pct
          into l_nodes, l_limit, l_target
          from cap_scenario
         where scenario_id = p_scenario_id;
        l_threshold := l_limit * l_target / 100;

        for e in (
            select event_id, event_name, event_type, replica_multiplier
              from cap_scenario_event
             where scenario_id = p_scenario_id
               and (p_event_id is null or event_id = p_event_id)
             order by display_sequence
        ) loop
            select nvl(sum(
                       (case when e.event_type = 'NORMAL' then replicas_normal else replicas_max end)
                       * e.replica_multiplier * pool_max_per_pod
                   ), 0),
                   nvl(sum(
                       (case when e.event_type = 'NORMAL' then replicas_normal else replicas_max end)
                       * e.replica_multiplier * least(pool_max_per_pod, concurrent_db_per_pod)
                   ), 0)
              into l_dedicated, l_drcp
              from cap_scenario_service
             where scenario_id = p_scenario_id;
            if l_dedicated > l_dedicated_peak then
                l_dedicated_peak := ceil(l_dedicated);
                l_drcp_peak := ceil(l_drcp);
                l_event_name := e.event_name;
                l_event_id := e.event_id;
            end if;
        end loop;

        l_dedicated_per_node := ceil(l_dedicated_peak / l_nodes);
        l_drcp_per_node := ceil(l_drcp_peak / l_nodes);
        l_risk := case when l_dedicated_per_node >= l_limit then 'HIGH'
                       when l_dedicated_per_node >= l_threshold then 'MEDIUM'
                       else 'LOW' end;
        l_summary := 'Peak event: ' || l_event_name || '. Dedicated capacity potential is '
          || l_dedicated_peak || ' connections (' || l_dedicated_per_node || ' per database node). '
          || 'The DRCP planning estimate is ' || l_drcp_peak || ' concurrently required backend servers ('
          || l_drcp_per_node || ' per node). DRCP is an estimate based on configured concurrency, not a replacement for measured workload validation.';

        update cap_report set report_status = 'SUPERSEDED'
         where scenario_id = p_scenario_id and report_status = 'COMPLETE';
        insert into cap_report(
            scenario_id, event_id, event_name, dedicated_peak_total, drcp_peak_total, dedicated_peak_per_node,
            drcp_peak_per_node, risk_level, summary_text
        ) values (
            p_scenario_id, l_event_id, l_event_name, l_dedicated_peak, l_drcp_peak, l_dedicated_per_node,
            l_drcp_per_node, l_risk, l_summary
        ) returning report_id into p_report_id;

        if l_dedicated_per_node >= l_threshold then
            insert into cap_report_finding(report_id, severity, finding_type, title, explanation, recommendation, calculation_text, display_sequence)
            values (p_report_id, case when l_dedicated_per_node >= l_limit then 'HIGH' else 'MEDIUM' end,
                    'NODE_CAPACITY', 'Dedicated capacity exceeds the operational margin',
                    'The peak event distributes potential dedicated connections above the configured operational margin of ' || l_threshold || ' per node.',
                    'Review poolMax, HPA limits and maxSurge together. Confirm distribution and failover assumptions with the database platform team.',
                    l_dedicated_peak || ' peak connections / ' || l_nodes || ' nodes = ' || l_dedicated_per_node || ' per node; margin = ' || l_limit || ' x ' || l_target || '% = ' || l_threshold || '.', 10);
        end if;

        for s in (
            select component_name, service_pattern, replicas_max, pool_max_per_pod, concurrent_db_per_pod,
                   criticality, capacity_group, drcp_candidate
              from cap_v_scenario_services
             where scenario_id = p_scenario_id
        ) loop
            if s.pool_max_per_pod > s.concurrent_db_per_pod * 3 then
                insert into cap_report_finding(report_id, severity, finding_type, title, explanation, recommendation, calculation_text, display_sequence)
                values (p_report_id, 'MEDIUM', 'OVERSIZED_POOL', s.component_name || ' pool may be oversized',
                        'The configured pool maximum is materially above the service''s configured database concurrency.',
                        'Measure peak concurrent database work and size poolMax near that value, with an explicit operational margin.',
                        'poolMax ' || s.pool_max_per_pod || ' > 3 x concurrent DB work ' || s.concurrent_db_per_pod || '.', 100 + s.pool_max_per_pod);
            end if;
            if s.service_pattern = 'SESSION_STATE' or s.drcp_candidate = 'N' then
                insert into cap_report_finding(report_id, severity, finding_type, title, explanation, recommendation, calculation_text, display_sequence)
                values (p_report_id, 'MEDIUM', 'DRCP_FIT', s.component_name || ' requires session-state review',
                        'The declared pattern is not an automatic DRCP candidate because state or batch behaviour can extend backend-server ownership.',
                        'Review connection state, transaction scope, tagging and fix-up before assigning this workload to DRCP.',
                        'Pattern = ' || s.service_pattern || '; DRCP candidate = ' || s.drcp_candidate || '.', 200 + s.pool_max_per_pod);
            end if;
            if s.criticality = 'CRITICAL' and s.capacity_group = 'STANDARD' then
                insert into cap_report_finding(report_id, severity, finding_type, title, explanation, recommendation, calculation_text, display_sequence)
                values (p_report_id, 'HIGH', 'ISOLATION', s.component_name || ' shares the standard capacity group',
                        'A critical service is not assigned to an explicitly protected capacity group.',
                        'Consider a named DRCP pool or an enforced operational limit for this critical workload.',
                        'Criticality = CRITICAL; capacity group = STANDARD.', 300 + s.pool_max_per_pod);
            end if;
        end loop;
        commit;
    end generate_report;
end cap_planner_api;
/
