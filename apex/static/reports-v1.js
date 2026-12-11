/* Snapshot methodology v1. Keep these rules stable for previously saved reports. */
function renderCapacityReports() {
  const root = document.getElementById('cr-results');
  const esc = x => String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const n = x => x==null?'Unknown':x.toLocaleString('en-US',{maximumFractionDigits:2});
  const risk = (d,t,l) => d>=l?'high':d>=t?'medium':'low';
  const names={low:'Within target',medium:'In reserve',high:'No technical headroom'};
  const badge = k => '<span class="cr-tag cr-'+k+'">'+names[k]+'</span>';
  const table=(headers,rows)=>'<div class="cr-scroll"><table><thead><tr>'+headers.map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const reports=[...document.querySelectorAll('#cr-data textarea')].map(el=>{
    const a=JSON.parse(el.value), comps=a.components||[], target=Math.ceil(a.limit*a.target/100);
    const events=[...(a.events||[]),{name:'Database node failover (N−1)',type:'FAILOVER',factor:1}];
    const conditions=events.map(e=>{
      const fail=e.type==='FAILOVER',normal=fail||e.type==='NORMAL', nodes=a.nodes-(fail?1:0);
      const parts=comps.map(c=>{const pods=Math.ceil(Math.round((normal?c.normal:c.max)*e.factor*1000)/1000);
        return {...c,pods,d:pods*c.pool,b:c.busy==null?null:pods*Math.min(c.pool,c.busy)};}).sort((x,y)=>y.d-x.d||x.id-y.id);
      const sum=k=>parts.reduce((s,p)=>s+p[k],0),d=sum('d'),b=parts.some(p=>p.b==null)?null:sum('b'),pn=nodes?Math.ceil(d/nodes):null;
      const why=fail?'Normal replicas, one database node unavailable. No simultaneous HPA or recovery surge assumed.':
        (normal?'Normal':'Maximum')+' replicas per component × '+n(e.factor)+'; round up to whole pods before multiplying by pool max.';
      return {...e,nodes,parts,d,b,pn,k:nodes?risk(pn,target,a.limit):'high',why};
    });
    const worst=conditions.reduce((w,c)=>(c.pn??Infinity)>(w.pn??Infinity)?c:w);
    return {a,comps,target,conditions,worst,id:el.dataset.id,at:el.dataset.at,title:el.dataset.name,note:el.dataset.note};
  });
  if(reports[0]?.id!=='0'){root.innerHTML='<p>No architecture is configured. Configure the assessment in Home first.</p>';return;}
  let index=0,selected=reports[0].conditions.indexOf(reports[0].worst);
  const color=id=>'hsl('+((id*137)%360)+' 45% 45%)';
  function draw(){
    const r=reports[index],{a,comps,target,conditions,worst:w}=r,c=conditions[selected],scale=Math.max(a.limit,...conditions.map(x=>x.pn||0));
    const per=x=>x.pn===null?'Database unavailable':n(x.pn);
    const track=x=>x.nodes?'<div class="cr-track '+x.k+'"><b style="width:'+100*x.pn/scale+'%"></b><i style="left:'+100*target/scale+'%"></i><i style="left:calc('+100*a.limit/scale+'% - 2px)"></i></div>':'—';
    const poolBudget=target*c.nodes,left=Math.max(0,poolBudget-c.d);
    let at=0,stops=[],rows=c.parts.map(p=>{const share=poolBudget?100*p.d/poolBudget:0;
      if(share){stops.push(color(p.id)+' '+at+'% '+(at+share)+'%');at+=share;}
      return ['<i class="cr-dot" style="background:'+color(p.id)+'"></i>'+esc(p.name),n(p.pods)+' × '+n(p.pool),n(p.d),poolBudget?n(share)+'%':'—'];});
    rows.push(['Remaining planning headroom','—',n(left),poolBudget?n(100*left/poolBudget)+'%':'—']);
    if(at<100)stops.push('#d6d9db '+at+'% 100%');
    const chart=c.nodes&&c.d<=poolBudget?'<div class="cr-ring" style="background:conic-gradient('+stops.join(',')+')"><span><strong>'+n(poolBudget)+'</strong>Planning limit</span></div>':'<strong>'+(!c.nodes?'No surviving database node.':n(c.d-poolBudget)+' connections over planning limit.')+'</strong>';
    let findings=[];
    if(w.k!=='low') findings.push([badge(w.k),esc(w.name),!w.nodes?'No surviving node':per(w)+' Dedicated connections/node','Review failover capacity and deployment assumptions before scaling.']);
    for(const p of comps){
      if(p.busy!=null&&p.pool>3*p.busy)findings.push(['Review',esc(p.name),'Pool max '+n(p.pool)+' vs concurrent work '+n(p.busy)+' per pod','Measure checked-out connections at peak before changing pool limits.']);
      if(p.candidate==='N'||p.pattern==='SESSION_STATE')findings.push(['Review',esc(p.name),'DRCP candidate: '+esc(p.candidate)+' · '+esc(p.pattern),'Check transaction duration and session state before assuming reuse.']);
      if(p.criticality==='CRITICAL'&&p.grp==='STANDARD')findings.push(['Isolation',esc(p.name),'Critical component in the standard group','Review capacity isolation or an explicit limit.']);
    }
    const hist=reports.slice(1).map((s,offset)=>{const i=offset+1;return historyRow(s,i);});
    function historyRow(s,i){const prev=reports[i+1]?.conditions.find(x=>x.type===s.worst.type);
      return ['<button type="button" class="t-Button" data-report="'+i+'">'+esc(s.title)+'</button>',esc(s.at),esc(s.worst.name),badge(s.worst.k),per(s.worst),n(s.worst.b),prev?.pn!=null&&s.worst.pn!=null?n(s.worst.pn-prev.pn):'—'];}
    const preview=index===0,baseline=reports[1],same=baseline?.conditions.find(x=>x.type===w.type);
    const delta=(x,y)=>x==null||y==null?'Not comparable':(x===y?'No change':n(Math.abs(x-y))+(x>y?' more':' fewer'));
    const impact=preview?(baseline?'<h3>Impact vs '+esc(baseline.title)+' · '+esc(baseline.at)+'</h3><p>'+esc(w.name)+' · Dedicated connections/node: <b>'+delta(w.pn,same?.pn)+'</b> ('+(same?per(same):'—')+' → '+per(w)+'). Capacity risk: '+(same?badge(same.k):'—')+' → '+badge(w.k)+'. Estimated concurrent backend demand: '+(same?n(same.b):'—')+' → '+n(w.b)+'. Planning target/node: '+n(baseline.target)+' → '+n(target)+'.</p>'+(baseline.worst.type!==w.type?'<p>Worst condition changed from '+esc(baseline.worst.name)+' to '+esc(w.name)+'. Figures above compare the same condition.</p>':''):'<p>No saved full report yet to compare against.</p>'):'';
    const ranked=c.parts.map(p=>({...p,gap:p.b==null?null:p.d-p.b,origin:p.profile?.origin??(p.busy==null?'Unknown':'Undocumented')})).sort((x,y)=>(y.gap??-1)-(x.gap??-1)||x.name.localeCompare(y.name));
    const top=ranked.filter(x=>x.gap>0&&x.gap===ranked[0].gap);
    const topText=top.length?'Measure first: '+top.map(p=>esc(p.name)).join(' · '):'No positive known gap — collect missing evidence first.';
    const rank=a.method>=2?'<section id="cp-measure"><h2>What should we measure first?</h2><p>'+esc(c.name)+' · largest absolute gap among documented numeric inputs, not risk or measured savings.</p><h3>'+topText+'</h3>'+(preview?'<p>Ask AI opens a conversation about this condition. Comparative figures, technical settings and your messages go to OCI Frankfurt. Do not enter secrets. Chat does not change or save the report.</p>':'')+table(['Component','Dedicated ceiling','Modeled concurrency','Gap','Concurrency provenance','Why measure?',...(preview?['Optional review']:[])],ranked.map(p=>[esc(p.name),n(p.d),n(p.b),n(p.gap),esc(p.origin),p.gap==null?'Collect a planning value.':p.gap===0?'No gap under these assumptions.':top.some(t=>t.id===p.id)?'Largest gap. Compare actual open and borrowed connections.':'Check the modeled gap against paired observations.',...(preview?['<button type="button" class="t-Button" data-ai="'+esc(p.id)+'" aria-label="Ask AI about '+esc(p.name)+'">Ask AI</button>']:[])]))+
    '<p>Savings: not measured. Comparative cost: not evaluated. Per-PDB PRCP applicability: not verified.</p>'+
    '</section>':'';
    const heading=preview?'Current assessment preview':esc(r.title);
    root.innerHTML='<section><h1>'+heading+'</h1><p>'+esc(a.name)+' · '+(preview?'Not saved. Based on the latest saved settings in Home and Components.':'Saved '+esc(r.at))+'</p>'+(!preview&&r.note?'<p class="cr-note">'+esc(r.note)+'</p>':'')+'<nav class="cr-actions">'+(preview?'<button type="button" class="cr-primary" id="cr-save">Save as report…</button>':'<button type="button" class="cr-primary" data-report="0">Back to current preview</button>')+'<a href="f?p='+apex.env.APP_ID+':2:'+apex.env.APP_SESSION+'">Edit components</a></nav>'+impact+badge(w.k)+' <strong>Worst modeled condition: '+esc(w.name)+'</strong><p>'+(!w.nodes?'No database node remains available.':per(w)+' potential Dedicated connections per node. '+n(Math.abs(target-w.pn))+' connections/node '+(w.pn<=target?'remaining to':'above')+' the planning target.')+'</p><p>Each condition is modeled separately. Node loss assumes normal replicas, not a simultaneous deployment or demand peak. Configured limits, not measured sessions. Per-node estimates assume evenly distributed connections.</p></section>'+
    '<section><h2>Which condition determines capacity?</h2><p>Each bar shows potential Dedicated connections per surviving node. Dashed mark: planning target ('+n(target)+'). Solid mark: technical limit ('+n(a.limit)+'). At the target, demand enters the reserve; at the technical limit, no technical headroom remains.</p>'+
    table(['Condition','Available nodes','Dedicated / node','Common scale','Capacity risk'],conditions.map(x=>[esc(x.name),n(x.nodes),per(x),track(x),badge(x.k)]))+'</section>'+
    '<section><h2>Explore operating conditions</h2><fieldset><legend>Select detail · does not generate another report</legend>'+conditions.map((x,i)=>'<label><input type="radio" name="cr-condition" value="'+i+'" '+(i===selected?'checked':'')+'> '+esc(x.name)+'</label>').join('')+'</fieldset><h3>'+esc(c.name)+'</h3><p>'+esc(c.why)+'</p><p>Dedicated ceiling: <strong>'+n(c.d)+'</strong>. Estimated concurrent backend demand: <strong>'+n(c.b)+'</strong> (pods × the smaller of concurrency and pool max). Not measured savings and not used to lower the Dedicated risk.</p><div class="cr-flex">'+chart+table(['Component','Pods × pool max','Potential connections','% of planning limit'],rows)+'</div></section>'+
    rank+'<section><h2>Findings and recommendations</h2><p>Component reviews are separate from overall database capacity risk.</p>'+(findings.length?table(['Priority','Component or condition','Evidence','Recommended action'],findings):'No configured rules raised findings.')+'</section>'+
    '<section><h2>Assessment history</h2><p>Only explicitly saved reports appear here. The change compares this row’s worst condition against that same condition in the preceding full snapshot.</p>'+table(['Snapshot','Generated','Worst condition','Risk','Dedicated / node','Backend estimate · total','Change / node'],hist)+'</section>';
  }
  const dlg=document.createElement('dialog');
  dlg.id='cr-dialog';dlg.setAttribute('aria-labelledby','cr-dlg-title');
  dlg.innerHTML='<h2 id="cr-dlg-title">Save as report</h2><p>Save the current architecture and all five operating conditions. Previous reports are not changed.</p><label>Report name (required)<input maxlength="160" required></label><label>Comments (optional)<textarea maxlength="1000" placeholder="What changed, and why are you saving this report?"></textarea></label><p role="alert"></p><div class="cr-actions"><button type="button" data-cancel>Cancel</button><button type="button" class="cr-primary" data-confirm>Save report</button></div>';
  document.body.append(dlg);
  const title=dlg.querySelector('input'),note=dlg.querySelector('textarea'),confirm=dlg.querySelector('[data-confirm]'),cancel=dlg.querySelector('[data-cancel]'),msg=dlg.querySelector('[role=alert]');
  cancel.onclick=()=>dlg.close();
  dlg.addEventListener('cancel',e=>{if(confirm.disabled)e.preventDefault();});
  confirm.onclick=async()=>{
    if(confirm.disabled)return;
    const label=title.value.trim(),comment=note.value.trim();
    if(!label){msg.textContent='Enter a report name.';title.focus();return;}
    confirm.disabled=cancel.disabled=true;
    try{
      const data=await apex.server.process('SAVE_NAMED_REPORT',{x01:label,x02:comment,p_clob_01:document.querySelector('#cr-data textarea[data-id="0"]').value});
      if(!data.id)throw Error('Missing confirmation');
      reports.splice(1,0,{...reports[0],id:String(data.id),at:data.at,title:label,note:comment});
      index=1;selected=reports[1].conditions.indexOf(reports[1].worst);dlg.close();draw();root.scrollIntoView();
    }catch(err){msg.textContent='Save could not be confirmed. Reload Reports to check history and refresh the preview before retrying.';}
    finally{confirm.disabled=cancel.disabled=false;}
  };
  const chats=new Map();
  function openChat(trigger,report,c){
    const focus=c.parts.find(p=>String(p.id)===trigger.dataset.ai);
    const key=c.type+':'+focus.id, cache=chats.get(key)||{turns:[],pending:false};chats.set(key,cache);
    const ranked=c.parts.slice().sort((a,b)=>(b.b==null?-1:b.d-b.b)-(a.b==null?-1:a.d-a.b)||a.name.localeCompare(b.name));
    const alias=p=>'C'+(ranked.indexOf(p)+1);
    const mapped=ranked.slice().sort((a,b)=>b.name.length-a.name.length);
    const regex=s=>s.replace(/[.*+?^${}()|[\]\\]/g,ch=>'\\'+ch);
    const pat=new RegExp(mapped.map(p=>regex(p.name)).join('|'),'gi');
    const mask=s=>s.replace(pat,m=>alias(mapped.find(p=>p.name.toLowerCase()===m.toLowerCase())));
    const reveal=s=>s.replace(/\bC([1-9]\d*)\b/g,(m,i)=>ranked[i-1]?.name||m);
    const condition={NORMAL:'Normal',ROLLING_DEPLOYMENT:'Rolling',RECOVERY:'Recovery',HPA_PEAK:'Peak'}[c.type];
    const context={focus:alias(focus),condition:c.name,availableNodes:c.nodes,planningLimitPerNode:report.target,environment:report.a.environment,
      components:ranked.map((p,i)=>{const o=(p.observations||[]).find(x=>x.condition===condition);
        const f=p.profile||{};return {alias:alias(p),position:i+1,pods:p.pods,poolMax:p.pool,modeledCeiling:p.d,modeledConcurrency:p.b,modeledGap:p.b==null?null:p.d-p.b,
        provenance:f.origin||'Not recorded',observed:o?{scope:o.scope,stat:o.stat,open:o.opened,borrowed:o.borrowed,borrowedPct:o.opened?+(100*o.borrowed/o.opened).toFixed(1):null,synthetic:/synthetic/i.test(o.source||'')}:null,
        ...(p===focus?{profile:Object.fromEntries(['driver','library','minimum','mode','via','state','release','changeable'].map(k=>[k,f[k]??null]))}:{})};})};
    const [leader]=context.components, candidate=context.components.find(p=>p.alias===context.focus);
    if(candidate!==leader&&candidate.observed&&leader.observed&&candidate.observed.scope===leader.observed.scope&&candidate.observed.stat===leader.observed.stat){
      context.pilotComparison={rankingMetric:'absolute modeled gap',rankLeader:leader.alias,leaderGap:leader.modeledGap,candidateGap:candidate.modeledGap,
        comparisonMetric:'observed borrowed / observed open, NOT modeled concurrency / ceiling',leaderReadings:leader.observed,candidateReadings:candidate.observed,
        lowerBorrowedFraction:candidate.observed.borrowedPct<leader.observed.borrowedPct?candidate.alias:candidate.observed.borrowedPct===leader.observed.borrowedPct?'tie':leader.alias};
    }
    const d=document.createElement('dialog');d.className='cp-assistant';d.setAttribute('aria-label','Report assistant');
    if(!document.getElementById('cp-chat-css')){const st=document.createElement('style');st.id='cp-chat-css';st.textContent='.cp-assistant{position:fixed;inset:0 0 0 auto;margin:0;height:100dvh;max-height:100dvh;width:min(34rem,100vw);max-width:100vw;padding:0;border:0;border-left:3px solid #166778;box-shadow:-6px 0 32px #0002;color:var(--ut-component-text-default-color,#292725);background:var(--ut-component-background-color,#fff)}.cp-assistant[open]{display:flex;flex-direction:column}.cp-assistant::backdrop{background:#0002}.cp-assistant header,.cp-assistant footer{padding:1rem 1.2rem;border-bottom:1px solid #ddd}.cp-assistant header button{float:right}.cp-assistant h2{margin:.4rem 0}.cp-assistant main{flex:1;overflow:auto;padding:1rem}.cp-assistant article{padding:.75rem 1rem;margin-bottom:.75rem;background:#f4f4f1;border-radius:.5rem;white-space:pre-wrap}.cp-assistant article.user{background:#e8f4f6}.cp-assistant footer{border-top:1px solid #ddd}.cp-assistant textarea{width:100%;margin:.5rem 0;padding:.6rem}.cp-assistant footer button{margin:.2rem}.cp-assistant small{display:block}';document.head.append(st);}
    d.innerHTML='<header><button type="button" class="t-Button" data-close>Close</button><small>Report assistant · Current preview</small><h2>'+esc(focus.name)+' · '+esc(c.name)+'</h2></header><main aria-live="polite"></main><footer><div data-prompts></div><label>Ask a follow-up<textarea maxlength="1500" rows="2"></textarea></label><button type="button" class="t-Button t-Button--hot" data-send>Send</button><small>OCI · openai.gpt-oss-120b · This chat is not saved with the report.</small></footer>';
    document.body.append(d);const main=d.querySelector('main'),input=d.querySelector('textarea');
    function render(){main.replaceChildren();for(const t of cache.turns){const node=document.createElement('article');node.className=t.role;node.textContent=(t.role==='user'?'You':'Assistant')+'\n'+reveal(t.text);
      for(const [tag,url] of [['D19','https://docs.oracle.com/en/database/oracle/oracle-database/19/admin/managing-processes.html'],['P26','https://docs.oracle.com/en/database/oracle/oracle-database/26/netag/configuring-proxy-resident-connection-pool-oracle-connection-manager-traffic-director-mode.html']])if(t.role==='assistant'&&t.text.includes('['+tag+']')){const l=document.createElement('a');l.href=url;l.target='_blank';l.rel='noopener';l.textContent=' Oracle '+tag;node.append(l);}main.append(node);}
      if(cache.pending||cache.error){const status=document.createElement('p');status.textContent=cache.pending?'Reviewing this report…':cache.error;main.append(status);}
      for(const b of d.querySelectorAll('footer button'))b.disabled=cache.pending;main.scrollTop=main.scrollHeight;}
    cache.render=render;
    async function send(q){q=q.trim();if(!q||cache.pending)return;const question=mask(q),history=cache.turns.slice(-8);cache.turns.push({role:'user',text:question});cache.pending=true;cache.error='';input.value='';render();
      try{const x=await apex.server.process('ASSESS_POOLING',{p_clob_01:JSON.stringify({context,history,question})});if(!x.available)throw Error(x.message);cache.turns.push({role:'assistant',text:x.answer});}
      catch(e){cache.error=e.message||'AI unavailable. The report is unchanged.';}finally{cache.pending=false;cache.render?.();}}
    const peer=ranked.find(p=>p!==focus);
    for(const q of [peer?'Why test '+focus.name+' before '+peer.name+'?':'Why test this component?', 'What should I check in the client pool?', 'What would make a pilot successful?']){const b=document.createElement('button');b.type='button';b.className='t-Button';b.textContent=q;b.onclick=()=>send(q);d.querySelector('[data-prompts]').append(b);}
    d.querySelector('[data-send]').onclick=()=>send(input.value);input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send(input.value);}};
    d.querySelector('[data-close]').onclick=()=>d.close();d.onclose=()=>{if(cache.render===render)cache.render=null;d.remove();trigger.focus();};d.showModal();render();
    if(!cache.turns.length)send('Interpret the evidence for '+focus.name+' and suggest the first useful check.');
  }
  root.onchange=e=>{if(e.target.name==='cr-condition'){selected=Number(e.target.value);draw();root.querySelector('input:checked').focus();}};
  root.onclick=async e=>{if(e.target.closest('[data-ai]')){
    openChat(e.target.closest('[data-ai]'),reports[index],reports[index].conditions[selected]);return;}
    if(e.target.closest('#cr-save')){msg.textContent='';title.value=note.value='';dlg.showModal();title.focus();return;}const b=e.target.closest('[data-report]');if(b){index=Number(b.dataset.report);selected=reports[index].conditions.indexOf(reports[index].worst);draw();root.scrollIntoView();}};
  draw();
}
