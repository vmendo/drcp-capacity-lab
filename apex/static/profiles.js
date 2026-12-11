function cpEnvironment(){
  const item=k=>document.getElementById('P4_'+k+'_CONTAINER');
  const box=document.createElement('details');box.className='cp-env';
  box.innerHTML='<summary>Database environment <small>Optional</small></summary><p>Describe the customer database. Trial permission is the database team’s approval to test DRCP; it does not mean pooling is enabled or supported.</p><div class="cp-env-grid"></div>';
  item('DB_DEPLOYMENT').before(box);
  for(const k of ['DB_DEPLOYMENT','DB_RELEASE','DRCP_POLICY','CMAN_PRESENT','CMAN_RELEASE'])box.lastElementChild.append(item(k));
  const style=document.createElement('style');style.textContent='.cp-env{border:1px solid var(--ut-component-border-color,#d5d0ca);border-radius:.5rem;margin:.75rem 0;padding:1rem}.cp-env summary{cursor:pointer;display:list-item;font-size:1.05rem;font-weight:600}.cp-env small{font-weight:400;color:#575450;margin-left:.5rem}.cp-env-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,23rem),1fr));gap:.5rem 1rem}.cp-env-grid .t-Form-fieldContainer{margin:0}.cp-env-grid [hidden]{display:none!important}';document.head.append(style);
  const cman=document.getElementById('P4_CMAN_PRESENT'),sync=()=>{item('CMAN_RELEASE').hidden=cman.value!=='Yes';};cman.addEventListener('change',sync);sync();
}
function cpComponentProfiles(grid){
  const root=grid.widget()[0];let origins={},stamp=0;
  const css=document.createElement('style');css.textContent='.cp-detail{position:fixed;inset:0 0 0 auto;margin:0;height:100dvh;max-height:100dvh;width:min(36rem,96vw);border:0;border-left:3px solid #256a77;padding:1.5rem;overflow:auto}.cp-detail::backdrop{background:#0005}.cp-detail label{display:block;font-weight:600;margin:.55rem 0}.cp-detail :is(input,select,textarea){display:block;width:100%;padding:.4rem;border:1px solid #aaa;border-radius:4px}.cp-detail fieldset{margin:.75rem 0;padding:.75rem;border:1px solid #ccc}.cp-detail summary{cursor:pointer;font-weight:650}.cp-origin{display:block;font-size:.7rem;color:#425763}.cp-open{color:#215965;text-decoration:underline;background:none;border:0;padding:0;cursor:pointer}';css.textContent+='.cp-detail{padding:0;background:var(--ut-component-background-color,#fff);color:var(--ut-component-text-default-color,#292725);border:0;box-shadow:-6px 0 24px #0002}.cp-detail header,.cp-detail footer{background:var(--ut-component-background-color,#fff);padding:1rem 1.4rem;border-bottom:1px solid #d5d0ca}.cp-detail header small{color:#246878;font-weight:600}.cp-detail h2{margin:.25rem 0}.cp-detail main{padding:.35rem 1.4rem 1rem}.cp-detail fieldset,.cp-detail details{margin:.85rem 0;border:1px solid #d8d4cf;border-radius:.5rem;padding:.7rem 1rem}.cp-detail summary{display:flex;align-items:center;gap:.55rem;padding:.35rem 0}.cp-detail summary::before{content:"▸";color:#166779}.cp-detail details[open]>summary::before{content:"▾"}.cp-detail footer{position:sticky;bottom:0;display:flex;justify-content:flex-end;gap:.6rem;border:0;border-top:1px solid #d5d0ca}.cp-detail :is(input,select){min-height:2.5rem;margin-top:.3rem;font:inherit}.cp-detail label{margin:.8rem 0}.cp-detail legend{font-weight:600}';document.head.append(css);
  const toolbar=document.createElement('button');toolbar.type='button';toolbar.className='a-Button';toolbar.textContent='Component details';root.querySelector('[data-action="save"]').after(toolbar);
  function decorate(){
    const model=grid.call('getViews','grid').model;
    for(const row of root.querySelectorAll('tr[data-id]')){
      const rec=model.getRecord(row.dataset.id);if(!rec)continue;
      const cell=name=>{const title=({COMPONENT_NAME:'Component',CONCURRENT_DB_PER_POD:'Concurrent DB connections per pod'}[name]);
        const head=[...row.closest('table').querySelectorAll('tr:not([data-id])')].find(r=>[...r.cells].some(h=>h.textContent.trim()===title))||[...root.querySelectorAll('tr:not([data-id])')].find(r=>[...r.cells].some(h=>h.textContent.trim()===title));
        return head?row.cells[[...head.cells].findIndex(h=>h.textContent.trim()===title)]:null;};
      const label=cell('COMPONENT_NAME'),busy=cell('CONCURRENT_DB_PER_POD');
      if(label&&!label.querySelector('input,button')&&label.textContent.trim()===model.getValue(rec,'COMPONENT_NAME')){
        const b=document.createElement('button');b.type='button';b.className='cp-open';b.textContent=label.textContent;b.title='Open component details';b.onclick=e=>{e.stopPropagation();open(row.dataset.id);};label.replaceChildren(b);
      }
      if(busy&&!busy.querySelector('input,.cp-origin')&&origins[row.dataset.id]){
        const t=document.createElement('small');t.className='cp-origin';t.textContent=origins[row.dataset.id]==='Undocumented'?'Source not recorded':origins[row.dataset.id];busy.append(t);
      }
    }
  }
  const later=()=>{clearTimeout(stamp);stamp=setTimeout(decorate,50);};
  new MutationObserver(later).observe(root,{childList:true,subtree:true});
  apex.server.process('PROFILE_ORIGINS',{}).then(d=>{origins=d;later();});
  toolbar.onclick=()=>{const rec=grid.call('getSelectedRecords')[0];if(rec)open(grid.call('getViews','grid').model.getRecordId(rec));else apex.message.alert('Select a component first.');};
  async function open(id){
    if(grid.call('getViews','grid').model.isChanged()){apex.message.alert('Save or revert the grid changes before opening details.');return;}
    let data;
    const rpc=(action,input)=>apex.server.process('COMPONENT_PROFILE',{x01:String(id),x02:action,p_clob_01:input?JSON.stringify(input):undefined});
    try{data=await rpc('read');}catch{apex.message.alert('Component details could not be loaded.');return;}
    const dlg=document.createElement('dialog');dlg.className='cp-detail';dlg.setAttribute('aria-label','Component details');document.body.append(dlg);dlg.onclose=()=>dlg.remove();
    const esc=x=>apex.util.escapeHTML(String(x??''));const input=(k,title,val='',type='text')=>'<label>'+title+'<input data-k="'+k+'" type="'+type+'" '+(type==='number'?'min="0" step="any"':'maxlength="200"')+' value="'+esc(val)+'"></label>';
    const pick=(k,title,vals,v)=>'<label>'+title+'<select data-k="'+k+'">'+vals.map(x=>'<option value="'+esc(x)+'" '+(x===v?'selected':'')+'>'+esc(x==='Undocumented'?'Source not recorded':x)+'</option>').join('')+'</select></label>';
    const get=k=>dlg.querySelector('[data-k="'+k+'"]').value.trim();
    function meta(prefix,obj={}){
      return input(prefix+'source','Evidence source',obj.source)+input(prefix+'window','Time window (include date and zone)',obj.window)+
      pick(prefix+'condition','Load condition',['Normal','Peak','Rolling','Recovery','Other'],obj.condition)+pick(prefix+'scope','Scope',['One pod','All replicas'],obj.scope)+pick(prefix+'stat','Statistic',['p95','Peak','Mean','Point sample'],obj.stat);
    }
    const readMeta=p=>Object.fromEntries(['source','window','condition','scope','stat'].map(k=>[k,get(p+k)]));
    function draw(){
      const f=data.profile||{},obs=data.observations||[],origin=f.origin||(data.busy==null?'Unknown':'Undocumented');
      dlg.innerHTML='<header><small>Component details</small><h2>'+esc(data.name)+'</h2></header><main><p>Record the basis for this component’s planning values. Leave unknown profile fields blank.</p>'+
      '<fieldset><legend>Planning concurrency</legend>'+pick('origin','Evidence type',['Undocumented','Unknown','Estimated','Measured'],origin)+input('busy','Connections borrowed simultaneously per pod',data.busy,'number')+
      '<div data-reason>'+input('reason','Basis of estimate',f.reason)+'</div><div data-proof>'+meta('m',f.measured)+'</div></fieldset>'+
      '<details><summary>Replica evidence</summary>'+pick('replicaOrigin','Normal replica count provenance',['Undocumented','Configured','Estimated','Measured'],f.replicaOrigin)+input('replicaSource','Source or rationale for normal replicas',f.replicaSource)+input('replicaWindow','Observation window if measured',f.replicaWindow)+'</details>'+
      '<details><summary>Connection profile</summary>'+input('driver','Driver and version',f.driver)+input('library','Client pool and version',f.library)+input('minimum','Effective minimum pool size (optional)',f.minimum,'number')+
      input('service','Oracle service (not sent to AI)',f.service)+pick('mode','Current mode',['Unknown','Dedicated','DRCP','PRCP'],f.mode)+pick('via','Traffic goes through CMAN-TDM?',['Unknown','Yes','No'],f.via)+
      pick('release','Connection returned to pool',['Unknown','After each request','After each transaction','Held for long periods'],f.release)+pick('state','Session state dependency',['Unknown','None identified','State must be preserved'],f.state)+pick('changeable','Client configuration changes allowed?',['Unknown','Yes','No'],f.changeable)+'</details>'+
      '<details><summary>Observed usage ('+obs.length+')</summary><p>Paired readings for the same scope, load and time. Adding an observation never replaces the planning value.</p>'+
      obs.map((o,i)=>'<p>'+esc(o.window)+' · '+esc(o.scope)+' · '+esc(o.stat)+' · '+esc(o.source)+' · open '+esc(o.opened)+' / borrowed '+esc(o.borrowed)+(o.scope==='One pod'&&o.condition==='Normal'&&o.borrowed>0?' <button type="button" class="t-Button" data-use="'+i+'">Use for planning</button>':'')+'</p>').join('')+
      '<details><summary>Add observation</summary>'+meta('o')+[['opened','Open connections'],['borrowed','Borrowed connections'],['sessions','Database sessions (optional)'],['processes','Database server processes (optional)'],['p95','End-to-end p95, ms (optional)'],['throughput','Completed operations/s (optional)']].map(([k,l])=>input(k,l,'','number')).join('')+
      '<button type="button" class="t-Button" data-add>Add observation</button></details></details><p role="status"></p></main><footer><button class="t-Button" type="button" data-close>Cancel</button><button class="t-Button t-Button--hot" type="button" data-save>Save changes</button></footer>';
      const change=()=>{const v=get('origin');dlg.querySelector('[data-k=busy]').disabled=v==='Unknown';dlg.querySelector('[data-proof]').hidden=v!=='Measured';dlg.querySelector('[data-reason]').hidden=v!=='Estimated';};
      dlg.querySelector('[data-k=origin]').onchange=change;change();
      const status=t=>dlg.querySelector('[role=status]').textContent=t;
      dlg.querySelector('[data-close]').onclick=()=>dlg.close();
      dlg.querySelectorAll('[data-use]').forEach(b=>b.onclick=()=>{const o=obs[+b.dataset.use];dlg.querySelector('[data-k=origin]').value='Measured';dlg.querySelector('[data-k=busy]').value=o.borrowed;Object.entries(o).forEach(([k,v])=>{const el=dlg.querySelector('[data-k="m'+k+'"]');if(el)el.value=v;});change();status('Observation selected. Save profile to apply.');});
      dlg.querySelector('[data-add]').onclick=async e=>{const b=e.target,o=readMeta('o');if(!o.source||!o.window||!get('opened')||!get('borrowed'))return status('Enter source, window and both connection counts.');
        for(const k of ['opened','borrowed','sessions','processes','p95','throughput'])if(get(k)!=='')o[k]=Number(get(k));
        if(o.borrowed>o.opened)return status('Borrowed cannot exceed open for this paired observation.');
        b.disabled=true;try{const current=[...dlg.querySelectorAll('[data-k]')].filter(el=>!el.closest('[data-add]')).map(el=>[el.dataset.k,el.value]);
        const updated=await rpc('observe',o);data.observations=updated.observations;draw();
        for(const [k,v] of current){const el=dlg.querySelector('[data-k="'+k+'"]');if(el&&!k.startsWith('o')&&!['borrowed','sessions','processes','p95','throughput'].includes(k))el.value=v;}
        dlg.querySelector('[data-k=origin]').value=current.find(x=>x[0]==='origin')[1];dlg.querySelector('[data-k=origin]').dispatchEvent(new Event('change'));
        [...dlg.querySelectorAll('details')].find(d=>d.querySelector('summary').textContent.startsWith('Observed usage')).open=true;status('Observation added. Planning value unchanged.');}catch{status('Observation not saved. Check the values.');b.disabled=false;}};
      dlg.querySelector('[data-save]').onclick=async e=>{const b=e.target,v=get('origin'),o={origin:v,revision:f.revision||0,originalBusy:data.busy,busy:v==='Unknown'?null:Number(get('busy'))};
        for(const k of ['driver','library','minimum','service','mode','via','release','state','changeable','replicaOrigin','replicaSource','replicaWindow'])o[k]=get(k);
        if(o.replicaOrigin==='Measured'&&(!o.replicaSource||!o.replicaWindow))return status('Measured replica counts need a source and observation window.');
        if(v==='Estimated'){o.reason=get('reason');if(!o.reason)return status('Describe the estimate.');}
        if(v==='Measured'){o.measured=readMeta('m');if(!o.measured.source||!o.measured.window||o.measured.scope!=='One pod'||o.measured.condition!=='Normal')return status('Use a sourced, dated one-pod observation at normal load.');}
        b.disabled=true;try{await rpc('save',o);dlg.close();location.reload();}catch{status('Profile not saved. Check the value and provenance, or reopen if the grid changed.');b.disabled=false;}};
    }
    draw();dlg.showModal();
  }
}
