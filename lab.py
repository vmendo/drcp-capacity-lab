"""Client-only, open-loop Oracle experiment. No administrative commands."""
import argparse, concurrent.futures as cf, datetime as dt, getpass, hashlib, json
import math, multiprocessing as mp, os, re, sys, time, uuid, zipfile
from pathlib import Path
import oracledb as ora

LOOKUP='select amount from drcp_lab_orders where order_id=:i'
IDENT="select sys_context('USERENV','DB_UNIQUE_NAME'),sys_context('USERENV','INSTANCE_NAME'),sys_context('USERENV','CON_ID') from dual"
MODES=('dedicated','drcp','drcp','dedicated')
def check(ok,msg):
    if not ok: raise ValueError(msg)
def one(db,sql,**bind):
    with db.cursor() as cur:return cur.execute(sql,bind).fetchone()
def connect(cfg,mode,tag,rep=0):
    obs=mode=='observer';prefix='observer_' if obs else ''
    p=ora.ConnectParams(config_dir=cfg.get('config_dir'),tcp_connect_timeout=8)
    p.parse_connect_string(cfg[prefix+'dsn'])
    p.set(server_type='pooled' if mode=='drcp' else 'dedicated',program=tag+str(rep))
    if mode=='drcp':p.set(cclass=tag,pool_boundary='statement')
    if cfg.get('wallet_dir'):p.set(wallet_location=cfg['wallet_dir'],wallet_password=os.environ.get('LAB_WALLET_PASSWORD'))
    conn=ora.connect(params=p,user=cfg[prefix+'user'],password=cfg[prefix+'password'])
    conn.call_timeout=10000
    return conn
def reason(e):
    if isinstance(e,ora.Error):return getattr(e.args[0],'full_code','Oracle error')
    return str(e) if isinstance(e,ValueError) else type(e).__name__
def snapshot(obs,mode,tag,expected,ident):
    stamp=time.monotonic()
    if mode=='dedicated':
        opened,busy,clients=one(obs,"""select count(distinct p.addr),count(distinct case when s.status='ACTIVE' then p.addr end),count(*)
          from v$session s join v$process p on s.paddr=p.addr where substr(s.program,1,length(:tag))=:tag
          and s.server='DEDICATED' and s.con_id=:cid""",tag=tag,cid=int(ident[2]))
    else:
        opened,busy=one(obs,"select num_open_servers,num_busy_servers from v$cpool_stats where pool_name='SYS_DEFAULT_CONNECTION_POOL'") or (None,None)
        clients,foreign=one(obs,"""select count(case when instr(cclass_name,:tag)>0 then 1 end),
           count(case when instr(cclass_name,:tag)=0 or cclass_name is null then 1 end)
           from v$cpool_conn_info where pool_name='SYS_DEFAULT_CONNECTION_POOL'""",tag=tag)
        check(foreign==0,'Other pool clients present; pool-wide footprint is not attributable')
    check(clients==expected and opened is not None and opened>0,'Missing tagged clients or process visibility')
    return dict(t=stamp,open=opened,busy=busy,clients=clients)
def preflight(cfg):
    results={};ids={};links={}
    tag='CHK'+uuid.uuid4().hex[:12].upper()
    try:
        for mode in ('dedicated','drcp'):
            try:
                db=links[mode]=connect(cfg,mode,tag)
                check(one(db,LOOKUP,i=120)==(120,),'Fixture lookup failed')
                check(one(db,'select count(*) from drcp_lab_orders where order_id between 1 and 120 and amount=order_id')==(120,),'Fixture is incomplete')
                ids[mode]=one(db,IDENT);results[mode]='PASS'
            except Exception as e:results[mode]='FAIL: '+reason(e)
        try:
            check(len(ids)==2 and ids['drcp']==ids['dedicated'],'Modes must reach the same database, instance and container')
            check(cfg.get('exclusive_default_pool') is True,'DBA has not confirmed an isolated default pool')
            check(bool(cfg.get('observer_user') and cfg.get('observer_dsn') and cfg.get('observer_password')),'No observer configured')
            with connect(cfg,'observer','LABOBS') as obs:
                oi=one(obs,IDENT);check(oi[:2]==ids['drcp'][:2] and oi[2]=='1','Observer must reach the same instance and CDB root')
                check(one(obs,'select count(*) from gv$instance')==(1,),'This footprint adapter supports single-instance only')
                for mode in ids:snapshot(obs,mode,tag,1,ids[mode])
                check(one(obs,"select sum(numgets) from v$cpool_conn_info where instr(cclass_name,:tag)>0",tag=tag)[0]>0,'Broker activity not verified')
            results['process_footprint']='PASS'
        except Exception as e:results['process_footprint']='NOT MEASURED: '+reason(e)
        return results,ids
    finally:
        for db in links.values():db.close()
def replica(ch,cfg,mode,tag,r,ident):
    conns=[]
    try:
        for _ in range(4):
            db=connect(cfg,mode,tag,r);conns.append(db);check(one(db,IDENT)==ident,'Workload target changed')
        ch.send('ready')
        with cf.ThreadPoolExecutor(4) as threads:
            while True:
                cmd=ch.recv()
                if cmd is None:return
                start,seconds=cmd
                def lane(j):
                    rows=[]
                    with conns[j].cursor() as cur:
                        for k in range(seconds):
                            i=k*20+j*5+r;due=start+i/20
                            time.sleep(max(0,due-time.monotonic()));t=time.monotonic();err=None
                            try:check(cur.execute(LOOKUP,i=i%120+1).fetchall()==[(i%120+1,)],'Wrong result')
                            except Exception as e:err=reason(e)
                            end=time.monotonic()
                            rows.append(dict(id=i,replica=r,lane=j,scheduled_ms=i*50,elapsed_from_due_ms=round((end-due)*1000,4),client_call_ms=round((end-t)*1000,4),error=err))
                    return rows
                ch.send([x for batch in threads.map(lane,range(4)) for x in batch])
    except Exception as e:ch.send(reason(e))
    finally:
        for db in conns:db.close()
def run(cfg,mode,pos,exp,seconds,measure,ident):
    tag='LAB'+uuid.uuid4().hex[:12].upper();rid=exp+'_'+str(pos)+'_'+mode
    kids=[];obs=None;samples=[];ctx=mp.get_context('spawn')
    def receive(ch):
        check(ch.poll(45),'Replica did not respond');return ch.recv()
    try:
        for r in range(5):
            ch,other=ctx.Pipe();p=ctx.Process(target=replica,args=(other,{k:v for k,v in cfg.items() if not k.startswith('observer_')},mode,tag,r,ident));p.start();other.close();kids.append((ch,p))
        for ch,_ in kids:check(receive(ch)=='ready','Replica connection failed')
        warm=time.monotonic()+.2
        for ch,_ in kids:ch.send((warm,4))
        for ch,_ in kids:
            rows=receive(ch);check(isinstance(rows,list) and len(rows)==16 and not any(x['error'] for x in rows),'Warm-up failed')
        if measure:
            obs=connect(cfg,'observer','LABOBS');before=snapshot(obs,mode,tag,20,ident)
        start=time.monotonic()+.25;epoch=time.time()-time.monotonic();end=start+seconds
        for ch,_ in kids:ch.send((start,seconds))
        time.sleep(max(0,start-time.monotonic()))
        while time.monotonic()<end:
            if obs:samples.append(snapshot(obs,mode,tag,20,ident))
            time.sleep(min(.1,max(0,end-time.monotonic())))
        requests=[]
        for ch,_ in kids:
            rows=receive(ch);check(isinstance(rows,list),'Replica failed');requests.extend(rows)
        if obs:after=snapshot(obs,mode,tag,20,ident)
    finally:
        for ch,p in kids:
            try:ch.send(None)
            except (BrokenPipeError,EOFError):pass
        for ch,p in kids:
            p.join(5)
            if p.is_alive():p.terminate();p.join()
            ch.close()
        if obs:obs.close()
    requests.sort(key=lambda x:x['id']);check([x['id'] for x in requests]==list(range(20*seconds)),'Incomplete request archive')
    ok=[x for x in requests if not x['error']];check(ok,'No successful requests')
    done=sum(x['scheduled_ms']+x['elapsed_from_due_ms']<=seconds*1000 for x in ok)
    utc=lambda t:dt.datetime.fromtimestamp(epoch+t,dt.timezone.utc).isoformat()
    c=dict(schema_version=1,recipe_version=1,run_id=rid,recipe='load',pair_id=exp,experiment_id=exp,execution_order=pos,mode=mode,replicas=5,connections_per_replica=4,lanes_per_replica=4,offered_rps=20,service_component='Orders',client='python-oracledb '+ora.__version__,driver_pool='fixed independent persistent connections',sql=LOOKUP,warmup_seconds=4,measurement_seconds=seconds,observer_pause_seconds=.1 if measure else None,connection_class=tag if mode=='drcp' else None,pool_boundary='STATEMENT' if mode=='drcp' else None)
    r=dict(schema_version=1,run_id=rid,mode=mode,status='complete',offered=len(requests),completed=len(ok),completed_within_window=done,errors=len(requests)-len(ok),throughput_rps=done/seconds,p95_ms=round(sorted(x['elapsed_from_due_ms'] for x in ok)[math.ceil(.95*len(ok))-1],3),measurement_start_utc=utc(start),measurement_end_utc=utc(end),samples=len(samples),footprint_status='measured' if measure else 'not measured')
    if measure:
        check(samples,'Empty observer window')
        full=[(start,before['open']),*((s['t'],s['open']) for s in samples if s['t']<end),(end,after['open'])]
        r.update(open_process_min=min(s['open'] for s in samples),open_process_peak=max(s['open'] for s in samples),open_process_time_weighted_mean=round(sum((t2-t)*n for (t,n),(t2,_) in zip(full,full[1:]))/seconds,3))
        for s in samples:s['elapsed_s']=round(s.pop('t')-start,4)
    files={k:json.dumps(v,indent=2).encode() for k,v in [('config.json',c),('result.json',r),('samples.json',samples),('requests.json',requests)]}
    files['README.md']=b'Client-side experiment. Read README in the repository for measurement scope. No server CPU or memory savings inferred.\n'
    files['manifest.json']=json.dumps({k:hashlib.sha256(v).hexdigest() for k,v in files.items()}).encode()
    out=Path(cfg.get('output','Executions'))/rid;out.mkdir(parents=True,exist_ok=False)
    with zipfile.ZipFile(out/(rid+'.zip'),'x',zipfile.ZIP_DEFLATED) as z:
        for name,data in files.items():z.writestr(name,data)
    print(rid, r['completed'], 'completed;', r.get('open_process_time_weighted_mean','not measured'),'open processes;',out,flush=True)

def main():
    parser=argparse.ArgumentParser();parser.add_argument('action',choices=['check','run']);parser.add_argument('--config',default='local.json');parser.add_argument('--experiment',action='store_true');parser.add_argument('--performance-only',action='store_true');parser.add_argument('--seconds',type=int,default=120)
    a=parser.parse_args();check(5<=a.seconds<=3600,'Use 5–3600 seconds')
    cfg=json.loads(Path(a.config).read_text());check(not any('password' in k.lower() for k in cfg),'Keep passwords outside config')
    cfg['password']=os.environ.get('LAB_PASSWORD') or getpass.getpass('Workload password: ')
    cfg['observer_password']=os.environ.get('LAB_OBSERVER_PASSWORD')
    if cfg.get('observer_user') and not cfg['observer_password'] and sys.stdin.isatty() and not a.performance_only:cfg['observer_password']=getpass.getpass('Observer password (blank to skip): ')
    results,ids=preflight(cfg);print(json.dumps(results),flush=True)
    ready=len(ids)==2 and ids['drcp']==ids['dedicated'] and (a.performance_only or results['process_footprint']=='PASS')
    if not ready:return 2
    if a.action=='run':
        check(a.experiment,'Pass --experiment to start four runs')
        exp='EXP_'+uuid.uuid4().hex[:12].upper()
        for pos,mode in enumerate(MODES,1):run(cfg,mode,pos,exp,a.seconds,not a.performance_only,ids[mode])
    return 0
if __name__=='__main__':
    try:sys.exit(main())
    except Exception as e:print('Stopped:',reason(e),file=sys.stderr);sys.exit(1)
