"""Verify an experiment offline, without database access or third-party modules."""
import hashlib,json,math,sys,zipfile
from pathlib import Path

def verify(paths):
    if len(paths)!=4:raise ValueError('Pass four ZIP paths from one experiment, in run order')
    expected={'config.json','result.json','samples.json','requests.json','README.md'}
    exp=None
    for pos,(path,mode) in enumerate(zip(paths,('dedicated','drcp','drcp','dedicated')),1):
        with zipfile.ZipFile(path) as z:
            if len(z.namelist())!=6 or set(z.namelist())!=expected|{'manifest.json'} or z.testzip():raise ValueError('Invalid ZIP')
            m=json.loads(z.read('manifest.json'))
            if set(m)!=expected or any(hashlib.sha256(z.read(k)).hexdigest()!=v for k,v in m.items()):raise ValueError('Manifest mismatch')
            c,r,q,s=[json.loads(z.read(k+'.json')) for k in ('config','result','requests','samples')]
        exp=exp or c['experiment_id']
        if (c['experiment_id'],c['execution_order'],c['mode'],r['run_id'])!=(exp,pos,mode,c['run_id']):raise ValueError('Mixed runs')
        if [x['id'] for x in q]!=list(range(20*c['measurement_seconds'])) or len(q)!=r['offered']:raise ValueError('Missing requests')
        ok=[x for x in q if not x['error']]
        if len(ok)!=r['completed'] or len(q)-len(ok)!=r['errors']:raise ValueError('Incorrect totals')
        p95=round(sorted(x['elapsed_from_due_ms'] for x in ok)[math.ceil(.95*len(ok))-1],3)
        if p95!=r['p95_ms']:raise ValueError('Latency mismatch')
        if r['footprint_status']=='measured':
            if not s or any(x['clients']!=20 for x in s) or min(x['open'] for x in s)!=r['open_process_min'] or max(x['open'] for x in s)!=r['open_process_peak']:raise ValueError('Invalid footprint evidence')
        elif s or 'open_process_time_weighted_mean' in r:raise ValueError('Unavailable footprint reported as measured')
        print(f"{pos}: {mode} | {len(ok)}/{len(q)} successful | open: {r.get('open_process_time_weighted_mean','not measured')}")
    print('Verified',exp)
if __name__=='__main__':verify([Path(p) for p in sys.argv[1:]])
