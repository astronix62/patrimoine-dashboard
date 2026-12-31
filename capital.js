// Composants communs des listes de consultation. Les actions retrouvent toujours
// l'index source avant d'appeler les formulaires et confirmations existants.
window.ledgerView = (() => {
  const find=id=>document.getElementById(id);
  const search=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const number=(n,d=1)=>n.toLocaleString('fr-FR',{maximumFractionDigits:d});
  function options(select,items,label){
    const signature=JSON.stringify(items);
    if(select.dataset.items===signature)return;
    const value=select.value;
    select.replaceChildren(new Option(label,''),...items.map(([id,text])=>new Option(text,id)));
    if(items.some(([k])=>String(k)===value))select.value=value;
    select.dataset.items=signature;
  }
  function page(rows,state,host,size=10){
    const count=Math.max(1,Math.ceil(rows.length/size));
    state.page=Math.max(0,Math.min(state.page,count-1));
    const offset=state.page*size;
    host.innerHTML=`<span>${rows.length?offset+1:0}–${Math.min(rows.length,offset+size)} sur ${rows.length}</span>`+
      (count>1?`<button class="btn btn-ghost btn-sm" data-step="-1" ${!state.page?'disabled':''}>Précédent</button>
       <span>${state.page+1} / ${count}</span><button class="btn btn-ghost btn-sm" data-step="1" ${state.page===count-1?'disabled':''}>Suivant</button>`:'');
    return rows.slice(offset,offset+size);
  }
  function connect(host,state,render){
    host.addEventListener('input',e=>{
      if(!e.target.matches('input,select'))return;
      state.page=0;
      render();
    });
    host.addEventListener('click',e=>{
      const btn=e.target.closest('[data-step]');
      if(!btn)return;
      state.page+=Number(btn.dataset.step);
      render();
      const next=host.querySelector('[data-step="'+btn.dataset.step+'"]:not([disabled])') || host.querySelector('[data-step]:not([disabled])');
      next?.focus({preventScroll:true});
    });
  }
  function controls(kind,id,label){
    const btn=(action,icon,text)=>`<button type="button" class="action-btn ${icon==='trash-2'?'del':''}" data-edit="${action}" data-id="${escHtml(id)}" aria-label="${text} · ${escHtml(label)}" title="${text}">${uiIcon(icon)}</button>`;
    return `<div class="action-btns">${btn(kind,'pencil','Modifier')}${kind==='history'?'':kind==='account'?btn('-account','package','Archiver'):btn('-'+kind,'trash-2','Supprimer')}</div>`;
  }
  function dispatch(btn){
    const action=btn.dataset.edit;
    const [rows,edit,remove]={
      account:[D.accounts,editAccount,deleteAccount],
      transaction:[D.transactions,editTransaction,deleteTx],
      history:[D.history,editHistoriqueRow]
    }[action.replace('-','')];
    const index=rows.findIndex(a=>String(a.id)===btn.dataset.id);
    if(index>=0)(action.startsWith('-')?remove:edit)(index);
  }
  function missing(keys){
    if(keys.some(k=>['error','partial'].includes(dataLoad.state[k])))return 'Données indisponibles ou incomplètes · Réessayez en haut de page.';
    return dataLoad.ready(...keys)?'':'Chargement…';
  }
  const empty=(cols,message)=>`<tr><td class="ledger-empty" colspan="${cols}">${escHtml(message)}</td></tr>`;
  return {find,search,number,options,page,connect,controls,dispatch,missing,empty};
})();

window.capitalView=(()=>{
  const {find,search,number,options,page,connect,controls,dispatch,missing,empty}=ledgerView;
  const host=find('capitalDesk');
  const accounts={page:0},tx={page:0};
  let recent=true,detailId=null;
  const value=id=>find(id).value;
  const kind=a=>`<span class="ledger-kind" style="--kind:${typeColor(a.type)}">${accountIcon(a)}${escHtml(accTypeLabel(a.type))}</span>`;
  const amount=t=>`<strong class="${t.type==='income'?'gain':'loss'}">${fmtDelta(t.amount*(t.type==='income'?1:-1))}</strong>`;
  const date=d=>d?d.slice(0,10).split('-').reverse().join('/'):'—';
  const pct=n=>n==null?'—':(n<.0005 && n>0?'< 0,1':n<1 && n>.9995?'> 99,9':number(n*100))+' %';
  function draw(){
    const scene=find('templeScene');
    const error=missing(['accounts']);
    find('capitalNet').textContent=error?'—':fmt(getTotal());
    try{
      if(error)throw new Error();
      const {columns,positive,share}=temple.render(scene,D.accounts,value('templeOrder'));
      find('capitalCount').textContent=columns.length+' sur '+D.accounts.length;
      find('capitalShare').textContent=positive?pct(share):'Non applicable';
    }catch{
      delete scene.dataset.scene;
      scene.replaceChildren();
      const note=document.createElement('p');
      note.className='ledger-empty';
      note.textContent=error||'Visualisation indisponible. Tous les comptes restent accessibles ci-dessous.';
      scene.append(note);
      find('capitalCount').textContent=find('capitalShare').textContent='—';
    }
  }
  function renderAccounts(){
    const msg=missing(['accounts']);
    const searchTerm=search(value('accountQuery')),filter=value('accountType');
    const rows=msg?[]:D.accounts.filter(a=>(!filter||a.type===filter) &&
      search([a.name,a.bank,accTypeLabel(a.type)].join(' ')).includes(searchTerm));
    rows.sort(({name:n,balance:b},{name:m,balance:c})=>value('accountSort')==='name'?n.localeCompare(m,'fr'):
      value('accountSort')==='asc'?b-c:c-b);
    const entries=page(rows,accounts,find('accountPages'),12);
    find('accountTotal').textContent=msg?'—':fmt(rows.reduce((s,a)=>s+a.balance,0));
    find('accountRows').innerHTML=entries.map(a=>`<tr data-row="${escHtml(a.id)}">
      <td><button class="ledger-open" data-account="${escHtml(a.id)}">${escHtml(a.name)}</button><small>${escHtml(a.bank||'')}</small></td>
      <td>${kind(a)}</td><td class="ledger-number ${a.balance<0?'loss':''}">${fmt(a.balance)}</td>
      <td>${controls('account',a.id,a.name)}</td></tr>`).join('')||empty(4,msg||(D.accounts.length?'Aucun résultat':'Aucun compte enregistré'));
  }
  function renderTx(){
    const msg=missing(['transactions']);
    const term=search(value('txQuery'));
    const matches=msg?[]:D.transactions.filter(t=>recent ||
      ((!value('txByAccount')||String(t.account_id??transactionAccount(t)?.id)===value('txByAccount')) &&
      (!value('txByCategory')||t.cat===value('txByCategory')) &&
      (!value('txByType')||t.type===value('txByType')) &&
      (!value('txFrom')||t.date>=value('txFrom'))&&(!value('txTo')||t.date<=value('txTo'))&&
      search([t.account,t.desc,t.cat].join(' ')).includes(term)));
    const invalid=!recent && value('txFrom') && value('txTo') && value('txFrom')>value('txTo');
    const entries=recent?matches.slice(0,6):page(matches,tx,find('txPages'),12);
    find('txPages').hidden=recent;
    find('txFilters').hidden=recent;
    for(const b of host.querySelectorAll('[data-tx-tab]'))b.setAttribute('aria-pressed',String((b.dataset.txTab==='recent')===recent));
    find('ledgerTxRows').innerHTML=entries.map(t=>`<tr>
      <td>${date(t.date)}</td><td>${escHtml(t.desc||'—')}<small>${escHtml(t.account||'Compte non associé')}</small></td>
      <td>${escHtml(t.cat||'—')}</td><td class="ledger-number">${amount(t)}</td><td>${t.archived?'Compte archivé':controls('transaction',t.id,t.desc)}</td></tr>`).join('')||
      empty(5,msg||(invalid?'Vérifiez les dates de la période.':D.transactions.length?'Aucun résultat':'Aucune transaction enregistrée'));
  }
  function detail(id){
    const a=accountById(id);
    if(!a||!dataLoad.ready('accounts'))return;
    detailId=id;
    const positive=D.accounts.reduce((s,x)=>s+Math.max(0,x.balance),0);
    const history=dataLoad.ready('history')?D.history.slice(-2):[];
    const balances=history.map(h=>h.accountValues?.[a.id]);
    const variation=balances.length===2 && balances.every(Number.isFinite)?
      fmtDelta(balances[1]-balances[0])+' · '+history.map(h=>escHtml(h.m)).join(' → '):'Indisponible';
    const list=D.transactions.filter(t=>transactionAccount(t)===a).slice(0,4);
    find('accountDetailTitle').textContent=a.name;
    find('accountDetailBody').innerHTML=`${kind(a)}<div class="capital-amount">${fmt(a.balance)}</div>
      <dl><dt>Part des soldes positifs</dt><dd>${a.balance>0?pct(a.balance/positive):'Non applicable'}</dd>
      <dt>Variation entre les deux derniers relevés</dt><dd>${variation}</dd></dl>
      <h3>Dernières transactions</h3>${missing(['transactions'])||list.map(t=>`<div class="ledger-detail-tx"><span>${escHtml(t.desc)}<small>${date(t.date)}</small></span>${amount(t)}</div>`).join('')||'Aucune transaction associée'}`;
    if(!find('modal-accountDetail').classList.contains('show'))openModal('accountDetail');
  }
  function jump(id){
    const el=find(id);
    el.focus({preventScroll:true});
    el.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  function render(){
    const types=[...new Set(D.accounts.map(a=>a.type))];
    options(find('accountType'),types.map(t=>[t,accTypeLabel(t)]),'Tous les types');
    options(find('txByAccount'),[...D.accounts,...D.archivedAccounts||[]].map(a=>[a.id,accountLabel(a)+(a.archived_at?' · archivé':'')]),'Tous les comptes');
    const cats=[...new Set(D.transactions.map(t=>t.cat).filter(Boolean))].sort();
    options(find('txByCategory'),cats.map(c=>[c,c]),'Toutes les catégories');
    renderAccounts();
    renderTx();
    host.parentElement.classList.add('capital-ready');
    draw();
    if(detailId && find('modal-accountDetail').classList.contains('show'))detail(detailId);
  }
  function clear(){
    recent=true;
    detailId=null;
    tx.page=accounts.page=0;
    host.parentElement.classList.remove('capital-ready');
    for(const el of host.querySelectorAll('input,select')){
      if(el.tagName==='INPUT')el.value='';else el.selectedIndex=0;
      if(el.dataset.items){el.replaceChildren();delete el.dataset.items}
    }
    for(const id of ['accountRows','accountPages','ledgerTxRows','txPages','templeScene','accountDetailTitle','accountDetailBody',
      'capitalNet','capitalCount','capitalShare','accountTotal'])find(id).replaceChildren();
    delete find('templeScene').dataset.scene;
  }
  connect(find('ledgerAccounts'),accounts,renderAccounts);
  connect(find('ledgerTx'),tx,renderTx);
  find('templeOrder').onchange=draw;
  host.onclick=e=>{
    const action=e.target.closest('button');
    if(action?.dataset.edit)return dispatch(action);
    if(action?.dataset.txTab){
      recent=action.dataset.txTab==='recent';tx.page=0;
      return renderTx();
    }
    if(action?.dataset.jump)return jump('ledgerAccounts');
    const id=action?.dataset.account??e.target.closest('[data-row]')?.dataset.row;
    if(id)detail(id);
  };
  find('accountDetailEdit').onclick=()=>{
    const index=D.accounts.indexOf(accountById(detailId));
    closeModal('accountDetail');
    if(index>=0)editAccount(index);
  };
  find('accountDetailTx').onclick=()=>{
    closeModal('accountDetail');
    for(const el of find('txFilters').querySelectorAll('input,select'))el.value='';
    find('txByAccount').value=detailId;
    recent=false;tx.page=0;renderTx();jump('ledgerTx');
  };
  return {render,clear};
})();
