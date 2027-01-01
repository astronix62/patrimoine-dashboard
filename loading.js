// Une seule lecture en vol par table et par session. Les écritures ne passent jamais ici.
const dataLoad = (() => {
  const sources = {
    accounts: ['accounts','Comptes','id'],
    history: ['net_worth_history','Historique','month_date'],
    settings: ['settings','Finances'],
    objectives: ['objectives','Objectifs','id'],
    profile: ['profiles','Profil'],
    transactions: ['transactions','Transactions','date'],
    accountTypes: ['account_types','Types de comptes','value'],
    txCategories: ['transaction_categories','Catégories','label'],
    scores: ['score_history','Historique du score','month'],
    notifications: ['notification_prefs','Notifications']
  };
  const essentials = ['accounts','history','objectives','settings','profile'];
  const names = Object.keys(sources);
  const state = {};
  const failures = {};
  let displayError = false;
  const pending = new Map();
  let frame, notificationPrefs;
  const ready = (...keys) => keys.every(k=>['ready','empty'].includes(state[k]));
  const busy = () => pending.size > 0;
  const status = document.getElementById('loadStatus');
  function reset(){
    for(const job of pending.values()) job.controller.abort();
    pending.clear();
    cancelAnimationFrame(frame);
    frame = null;
    notificationPrefs = null;
    displayError=false;
    for(const k of names){
      state[k]='idle';
      delete failures[k];
    }
    status.hidden=true;
    status.replaceChildren();
  }
  reset();

  function amount(raw) {
    if(typeof raw==='string' && !/^[+-]?\d+(\.\d+)?$/.test(raw.trim())) return null;
    if(!['number','string'].includes(typeof raw)) return null;
    const value=Number(raw);
    return Number.isFinite(value) && Math.abs(value)<=Number.MAX_SAFE_INTEGER ? value : null;
  }

  function publish(key,rows) {
    const row=rows[0];
    const valid = (raw,keys) => keys.every(k=>amount(raw[k])!==null);
    const unique = new Set();
    function list(check,convert){
      D[key]=rows.filter(r=>{
        if(r.id==null || !/^[\w.-]+$/.test(String(r.id)) || unique.has(String(r.id)) || !check(r)) return false;
        unique.add(String(r.id));
        return true;
      }).map(convert);
      if(rows.length!==D[key].length) state[key]='partial';
    }
    state[key]=row?'ready':'empty';
    switch(key){
      case 'accounts':
        list(a=>valid(a,['balance']) && typeof a.name==='string' && a.type,
          a=>({id:a.id,name:a.name,balance:amount(a.balance),type:a.type,bank:a.bank,icon:a.icon,archived_at:a.archived_at}));
        D.archivedAccounts=D.accounts.filter(a=>a.archived_at);
        D.accounts=D.accounts.filter(a=>!a.archived_at);
        integrity.detect(row);
        break;
      case 'transactions':
        list(t=>valid(t,['amount']) && amount(t.amount)>0 && typeof t.date==='string' && validImportDate(t.date) && ['income','expense'].includes(t.type),
          t=>({id:t.id,date:t.date,account:t.account_name,desc:t.description,cat:t.category,amount:amount(t.amount),type:t.type,account_id:t.account_id}));
        break;
      case 'history': {
        const saved=readHistoryAccountValues(), months=new Set();

        list(r=>{
          const month=String(r.month_date).slice(0,7);
          if(!valid(r,['total']) || ['livret','banque','especes'].some(k=>r[k]!=null && amount(r[k])===null) || !/^\d{4}-(0[1-9]|1[012])$/.test(month) || months.has(month))return false;
          months.add(month);
          return true;
        },h=>({id:h.id,month_date:h.month_date,m:integrity.monthText(h.month_date),total:amount(h.total),
          livret:h.snapshot?.legacyGroups?null:amount(h.livret),banque:h.snapshot?.legacyGroups?null:amount(h.banque),
          esp:h.snapshot?.legacyGroups?null:amount(h.especes),
          ...integrity.decode(h,saved[String(h.month_date)])}));
        integrity.detect(row);
        break;
      }
      case 'objectives': {
        const links=readObjectiveAccountLinks();
        objectiveAccountIdColumn=!!row && Object.hasOwn(row,'account_id');
        list(o=>valid(o,['target','current']) && amount(o.target)>0 && typeof o.name==='string',
          o=>({id:o.id,name:o.name,target:amount(o.target),current:amount(o.current),date:o.target_date,
            color:o.color,isMain:o.is_main===true,localLink:o.account_id==null && links[String(o.id)]!=null,accountId:o.account_id??links[String(o.id)]??null}));
        applySavedObjectiveOrder(D.objectives,rows);
        if(D.objectives.filter(o=>o.isMain).length>1)state[key]='partial';
        break;
      }
      case 'profile':
        D.profile={prenom:row?.prenom||'',situation:row?.situation||'salarie',age:row?.age??null,
          charges:amount(row?.charges),horizon:row?.horizon||'moyen'};
        if(row?.charges!=null && (D.profile.charges===null || D.profile.charges<0))state[key]='partial';
        break;
      case 'settings':
        D.defaultSettings=!row;
        D.defaultGoal=!(amount(row?.goal)>0);
        D.settings={revenu:amount(row?.revenu),budget:amount(row?.budget),goal:D.defaultGoal?null:amount(row.goal),
          currency:row?.currency,dateFormat:row?.date_format};
        if(row && (['revenu','budget','goal'].some(k=>row[k]!=null && (D.settings[k]===null || D.settings[k]<0))
          || (row.currency && !Object.hasOwn(CURRENCY_MAP,row.currency)))) state[key]='partial';
        break;
      case 'scores':
        integrity.detect(row);
        D.scoreHistory=mergeScoreHistory(rows.map(r=>({...r,score:amount(r.score)})).filter(r=>r.score!==null && r.score>=0 && r.score<=100),readScoreHistoryLocal());
        break;
      case 'accountTypes': D.accountTypes=[...DEFAULT_ACCOUNT_TYPES,...rows]; break;
      case 'txCategories': D.txCategories=[...DEFAULT_TX_CATEGORIES,...rows.map(r=>r.label)]; break;
      case 'notifications':
        syncNotifPrefs(row||{});
        notificationPrefs=row?.push_enabled ? row : null;
        break;
    }
    if(['accounts','transactions','objectives'].includes(key) && ready('accounts')){
      const byId=new Map(D.accounts.map(a=>[String(a.id),a]));
      if(key!=='objectives'){
        const archived=new Map((D.archivedAccounts||[]).map(a=>[String(a.id),a]));
        for(const t of D.transactions){
          const id=String(t.account_id);
          t.archived=archived.has(id);
          t.account=byId.get(id)?.name??t.account??archived.get(id)?.name;
        }
      }
      // Dériver les montants liés en mémoire. Aucun rattrapage distant à la connexion.
      if(key!=='transactions')for(const o of D.objectives){
        const value=o.accountId===TOTAL_ACCOUNT_ID?getTotal():byId.get(String(o.accountId))?.balance;
        if(Number.isFinite(value))o.current=value;
      }
    }
  }

  async function read(key,job,signal) {
    const [table,,order]=sources[key], rows=[];
    const pageSize=500;
    let count;
    do{
      const paged=order!==undefined;
      const selection=key==='accountTypes'?'value,label':key==='txCategories'?'label':'*';
      let q=supabaseClient.from(table).select(selection,paged&&!rows.length?{count:'exact'}:{})
        .eq(key==='profile'?'id':'user_id',job.user);
      if(paged){
        q=q.order(order,{ascending:key!=='transactions'});
        if(key==='transactions'||key==='history') q=q.order('id',{ascending:true});
        q=q.range(rows.length,rows.length+pageSize-1);
      }
      q=q.abortSignal(signal);
      const result=await (paged?q:q.maybeSingle());
      if(result.error)throw Object.assign(new Error('Lecture impossible'),{status:result.status,code:result.error.code});
      if(!paged)return result.data?[result.data]:[];
      if(!Array.isArray(result.data)) throw new Error('Résultat incomplet');
      if(!rows.length)count=result.count;
      if(!result.data.length && rows.length<count)throw new Error('Page manquante');
      rows.push(...result.data);
      if(count!=null ? rows.length>=count : result.data.length<pageSize)break;
    }while(!signal.aborted);
    if(count!=null && rows.length!==count)throw new Error('Données modifiées pendant la lecture');
    return rows;
  }

  async function attempt(key,job){
    for(let n=0;n<2;n++){
      const abort=new AbortController();
      const cancel=()=>abort.abort();
      job.controller.signal.addEventListener('abort',cancel,{once:true});
      let timer;
      try{
        const limit=new Promise((_,reject)=>{
          timer=setTimeout(()=>{reject(new Error('Délai dépassé'));cancel()},key==='transactions'?15000:6500);
          abort.signal.addEventListener('abort',()=>reject(new Error('Interrompu')),{once:true});
        });
        return await Promise.race([read(key,job,abort.signal),limit]);
      }catch(error){
        if(job.controller.signal.aborted || n || (error.status && error.status<500 && ![408,429].includes(error.status)))throw error;
        await new Promise(resolve=>setTimeout(resolve,300));
        if(job.controller.signal.aborted)throw error;
      }finally{
        clearTimeout(timer);
        job.controller.signal.removeEventListener('abort',cancel);
      }
    }
  }
  function render(draw){
    displayError=false;
    try{
      draw();
    }catch{
      displayError=true;
    }
  }
  function refresh(){
    frame=null;
    render(()=>{
      renderAll();
      if(document.querySelector('#modal-health.show')) renderHealthDashboard();
    });
    paint();
    if(integrity.enabled())void integrity.ensureMonth();
    if(notificationPrefs && ready(...essentials,'transactions')){
      const prefs=notificationPrefs;
      notificationPrefs=null;
      evaluateNotifications(prefs).catch(()=>{});
    }
  }
  function load(keys=names){
    if(!currentUserId)return Promise.resolve();
    const tasks=keys.map(key=>{
      if(pending.has(key))return pending.get(key).promise;
      const job={controller:new AbortController(),user:currentUserId,generation:sessionGeneration};
      const current=()=>pending.get(key)===job && job.generation===sessionGeneration;
      state[key]='loading';
      delete failures[key];
      pending.set(key,job);
      job.promise=attempt(key,job).then(rows=>{
        if(!current())return;
        // Ne pas confondre une réponse reçue mais inexploitable avec un refus du serveur.
        try{publish(key,rows)}catch{
          state[key]='error';
          failures[key]='traitement local';
        }
      }).catch(error=>{
        if(!current())return;
        state[key]='error';
        failures[key]=Number.isInteger(error.status) && error.status>=400 && error.status<=599
          ? 'HTTP '+error.status : error.message==='Délai dépassé'?'délai dépassé':'lecture impossible';
        if(key==='scores'){
          D.scoreHistory=readScoreHistoryLocal();
        }
      }).finally(()=>{
        if(!current())return;
        pending.delete(key);
        if(frame===null)frame=requestAnimationFrame(refresh);
      });
      return job.promise;
    });
    paint();
    return Promise.all(tasks);
  }
  function insightsUnavailable(){
    const required=[...essentials,'transactions'];
    let message;
    if(!currentUserId) message='En attente de données';
    else if(required.some(k=>['error','partial'].includes(state[k]))) message='Analyse indisponible · données incomplètes';
    else if(!ready(...required)) message='Chargement des données…';
    else if(displayError) message='Analyse indisponible · erreur d’affichage';
    else if(!D.accounts.length && !D.history.length && !D.transactions.length) message='Aucune donnée financière à analyser';
    else return false;
    document.getElementById('insightsCountBadge').textContent='—';
    for(const id of ['insightsList','insightsModalList'])document.getElementById(id).textContent=message;
    return true;
  }
  function paint(){
    insightsUnavailable();
    const problems=names.filter(k=>['error','partial'].includes(state[k]));
    status.replaceChildren();
    status.hidden=!currentUserId||(!busy()&&!problems.length&&!displayError);
    if(!status.hidden) {
      if(busy()) status.append('Chargement en cours… ');
      function retry(label,action){
        const button=document.createElement('button');
        button.type='button';
        button.className='btn btn-ghost btn-sm';
        button.textContent=label+' · Réessayer';
        button.onclick=action;
        status.append(button);
      }
      if(displayError)retry('Affichage incomplet',refresh);
      for(const key of problems){
        const reason=state[key]==='partial'?'données partielles':'indisponible ('+failures[key]+')';
        retry(sources[key][1]+' · '+reason,()=>load([key]));
      }
    }
    for(const [id,key] of [['profil','profile'],['finances','settings'],['notifications','notifications']]){
      document.querySelector('#prefs-'+id+' .settings-fields').inert=!ready(key);
    }
    document.getElementById('settingCurrency').disabled=!ready('settings');
    const pendingAccounts=!ready('accounts');
    document.querySelectorAll('.kpi-value').forEach(el=>{
      if(pendingAccounts) el.textContent='—';
    });
    if(!ready('objectives')) document.getElementById('ringTitle').textContent='Objectif · —';
    if(!ready('history')){
      for(const id of ['ind-best','ind-worst','ind-best-date','ind-worst-date','ind-avg','ind-rate'])document.getElementById(id).textContent='—';
    }
    if(!ready(...essentials)){
      D.scoreBreakdown=null;
      document.getElementById('scoreNum').textContent='—';
      document.getElementById('scoreLabel').textContent=essentials.some(k=>['error','partial'].includes(state[k]))
        ?'Données indisponibles':busy()?'Chargement…':'Données insuffisantes';
      document.getElementById('scoreFill').style.width='0';
    }
    for(const [sel,key,...extra] of [
      ['#barChart,#donut-legend,#page-projection #projPatrimoinePanel','accounts'],
      ['#accountsList','accounts'],['#ipAccList','accounts'],['#ipTxList','transactions'],['#ipMonthsList','history'],['#objectifsList','objectives'],['.ring-wrap,#projObjectifsPanel','objectives','accounts'],['#txList,#txTable','transactions'],
      ['#apercuList,#evoStats','history','accounts'],['#page-analyse:not(.analysis-ready) #analyseStats','history'],['#healthWidget','settings']
    ])document.querySelectorAll(sel).forEach(el=>{
      if(!currentUserId || ready(key,...extra) || (state[key]==='partial' && ['#accountsList','#ipAccList','#ipTxList','#ipMonthsList','#txList,#txTable','#objectifsList'].includes(sel)))el.removeAttribute('data-unavailable');
      else el.dataset.unavailable=state[key]==='loading'?'Chargement…':'Données indisponibles';
    });
  }
  function allow(...keys){
    if(ready(...keys))return true;
    showToast('Données incomplètes. Terminez le chargement avant d’enregistrer.','error');
    return false;
  }
  return {state,load,reset,ready,busy,allow,paint,amount,essentials,render,insightsUnavailable};
})();
function loadAllData(){return dataLoad.load()}
