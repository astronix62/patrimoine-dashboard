// Vue ordinateur. Seules les séries historiques suivent la période sélectionnée.
window.analysisView=(()=>{
  if(!window.ledgerView)return;
  const {find,search,number,options,page,connect,controls,dispatch,missing,empty}=ledgerView;
  const host=find('page-analyse'), state={page:0};
  const value=id=>find(id).value;
  const months=new Intl.DateTimeFormat('fr-FR',{month:'short',year:'2-digit'});
  const label=m=>months.format(new Date(m+'-01T12:00:00'));
  const key=h=>h.month_date.slice(0,7);
  const index=m=>Number(m.slice(0,4))*12+Number(m.slice(5))-1;
  const tone=n=>n>0?'gain':n<0?'loss':'';
  const css=name=>themeStyle.getPropertyValue('--'+name).trim();
  const period=find('analysisRange');
  let chosen=null;

  // Chaque intervalle appartient au mois de fin. Ne jamais fabriquer de relevé à la borne basse.
  function selection(){
    const error=missing(['history']);
    const h=error?[]:D.history;
    const custom=period.value==='custom';
    find('customRange').hidden=!custom;
    let start=-Infinity,end=Infinity;
    if(custom){
      const a=value('analysisFrom'),b=value('analysisTo');
      if(![a,b].every(v=>/^\d{4}-(0[1-9]|1[012])$/.test(v))||a>b)
        return {message:'Vérifiez les deux mois de la période.',rows:[],intervals:[]};
      start=index(a); end=index(b);
    }else if(h.length && period.value!=='all')start=index(key(h.at(-1)))-Number(period.value)+1;
    const rows=[];
    h.forEach((row,i)=>{
      const m=key(row),n=index(m);
      if(n<start||n>end)return;
      const prev=h[i-1],gap=prev?n-index(key(prev)):0;
      rows.push({row,prev,m,delta:prev?row.total-prev.total:null,gap,caption:label(m)});
    });
    const intervals=rows.filter(r=>r.prev);
    const message=error || (!h.length?'Aucun relevé enregistré':!rows.length?'Aucun relevé sur cette période':'');
    return {rows,intervals,message};
  }
  const span=r=>label(key(r.prev))+' → '+r.caption;
  function summary({intervals,message}){
    const last=intervals.at(-1);
    const group=intervals.slice(-12);
    const data=last?computeIndicatorsFromHistory([group[0].prev,...group.map(r=>r.row)]):{};
    const warning=message||'Deux relevés sont nécessaires';
    const flowError=missing(['transactions']), flows=flowError?{}:computeRealFlows();
    const card=(title,n,note,icon)=>`<div class="stat-card"><div>${uiIcon(icon)}${title}</div>
      <strong class="${tone(n)}">${fmtDelta(n)}</strong><small>${escHtml(note)}</small></div>`;
    const count=group.filter(r=>r.delta>0).length;
    const stats=find('analyseStats');
    stats.removeAttribute('data-unavailable');
    stats.innerHTML=card('Variation moyenne',data.variationMoyenne,last?'Sur '+group.length+' intervalle'+(group.length>1?'s':''):warning,'chart-column')+
      card('Dernier intervalle',last?.delta,last?span(last)+(last.gap>1?' · '+last.gap+' mois':''):warning,'calendar-days')+
      card('Solde moyen des flux saisis',flows.hasData?flows.margin:null,flowError||((flows.hasData?flows.months+' mois renseignés':'Flux insuffisants')+' · 6 derniers mois, hors filtre'),'arrow-left-right')+
      card('Hausse moyenne',last?data.avgEpargne:null,last?count?count+' hausse'+(count>1?'s seules':' seule'):'Aucune hausse':warning,'trending-up');
    find('flowNote').textContent='Les moyennes patrimoniales portent sur les 12 derniers intervalles au maximum, selon leur mois de fin. Les variations incluent la valorisation et ne mesurent pas l’épargne. Les flux mensuels excluent la catégorie Virement. Les saisies peuvent être incomplètes.';
  }

  function variation({intervals,message}){
    const labels=intervals.map(r=>r.caption+(r.gap>1?' *':''));
    find('variationRange').textContent=intervals.length?label(key(intervals[0].prev))+' → '+intervals.at(-1).caption:'';
    const gaps=intervals.filter(r=>r.gap>1);
    find('variationNote').textContent=message||(!intervals.length?'Il manque un relevé antérieur pour calculer la variation.':
      gaps.length?'* Plusieurs mois entre les relevés. '+gaps.slice(0,2).map(r=>span(r)+' ('+r.gap+' mois)').join(' · ')+(gaps.length>2?'…':''):
      'Écart entre deux relevés consécutifs · '+getCurrency().code);
    const colors={gain:css('gain'),loss:css('loss'),'':css('ink-secondary')};
    plot(find('distChart'),{type:'bar',data:{labels,datasets:[{
      data:intervals.map(r=>r.delta),backgroundColor:intervals.map(r=>colors[tone(r.delta)]),
      borderRadius:5,maxBarThickness:52
    }]},options:{
      responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:false},tooltip:{callbacks:{
        title:items=>span(intervals[items[0].dataIndex]),
        label:c=>fmtDelta(c.raw)+' sur '+intervals[c.dataIndex].gap+' mois'
      }}},
      scales:{x:{ticks:{maxRotation:35,maxTicksLimit:9,color:colors['']},grid:{display:false}},
        y:{ticks:{callback:n=>fmt(n,true),color:colors['']},grid:{color:css('line')}}}
    }});
  }

  function allocation(){
    const groups=new Map(), error=missing(['accounts']);
    let total=0,negative=0;
    for(const a of error?[]:D.accounts){
      if(a.balance<=0){negative+=a.balance;continue}
      total+=a.balance;
      groups.set(a.type,(groups.get(a.type)||0)+a.balance);
    }
    const parts=[...groups].sort((a,b)=>b[1]-a[1]).map(([type,n])=>({
      type,n,name:accTypeLabel(type),color:typeColor(type),share:n/total<.0005?'< 0,1 %':n<total && n/total>.9995?'> 99,9 %':number(n/total*100)+' %'
    }));
    if(!groups.has(chosen))chosen=null;
    const legend=find('allocationLegend');
    legend.innerHTML=parts.map(p=>`<button type="button" aria-pressed="false">
      <i style="background:${p.color}"></i><span>${escHtml(p.name)}</span><strong>${fmt(p.n)}</strong><span>${escHtml(p.share)}</span></button>`).join('');
    find('allocationNote').textContent=error||[!total?'Aucun actif positif.':'',negative<0?'Soldes négatifs hors anneau · '+fmt(negative)+'.':'',
      total?'Sélectionnez un type pour le mettre en évidence.':''].filter(Boolean).join(' ');
    const center=find('allocationCenter');
    function update(){
      const part=parts.find(p=>p.type===chosen);
      center.replaceChildren();
      if(total){
        const amount=fmt(part?part.n:total);
        center.innerHTML=`<small>${part?escHtml(part.name):'Total positif'}</small><strong class="${amount.length>10?'wide':''}">${amount}</strong>${part?'<small>'+escHtml(part.share)+'</small>':''}`;
      }
      [...legend.children].forEach((btn,i)=>btn.setAttribute('aria-pressed',String(parts[i].type===chosen)));
    }
    const colors=()=>parts.map(p=>chosen===null||p.type===chosen?p.color:css('line'));
    function select(i){
      chosen=parts[i].type===chosen?null:parts[i].type;
      update();
      const chart=charts.catChart;
      if(chart?.ctx){
        chart.data.datasets[0].backgroundColor=colors();
        try{chart.update('none')}catch{plotMessage(chart.canvas,'Graphique indisponible · Réessayer',true);update()}
      }
    }
    [...legend.children].forEach((btn,i)=>btn.onclick=()=>select(i));
    plot(find('catChart'),{type:'doughnut',data:{labels:parts.map(p=>p.name),datasets:[{
      data:parts.map(p=>p.n),backgroundColor:colors(),borderColor:css('panel-base'),borderWidth:2,hoverOffset:4
    }]},options:{
      responsive:true,maintainAspectRatio:false,cutout:'74%',layout:{padding:4},
      onClick:(_,arcs)=>{if(arcs.length)select(arcs[0].index)},
      plugins:{legend:{display:false},tooltip:{enabled:false}}
    }});
    update();
  }

  function historyRows({rows,message}){
    // Les agrégats historiques et les montants explicites par identifiant restent distincts.
    const names=new Map(integrity.series().map(a=>[String(a.id),a.name]));
    for(const {row} of rows){
      for(const id of Object.keys(row.accountValues||{}))if(!names.has(id))names.set(id,'Compte non identifié · '+id);
    }
    options(find('historyColumn'),[...names],'Répartition par relevé');
    const column=value('historyColumn');
    find('historyColumnName').textContent=names.get(column)||'Répartition';
    function breakdown(row){
      if(column)return fmt(row.accountValues?.[column]);
      const list=[['Livret A',row.livret],['Banque',row.banque],['Espèces',row.esp]];
      const items=entries=>entries.map(([name,v])=>`<div>${escHtml(name)} <b>${fmt(v)}</b></div>`).join('');
      return `<details><summary>Détail · ${integrity.label(row)}</summary><small>Par type</small>${items(list)}
       <small>Par compte</small>${items(Object.entries(row.accountValues||{}).map(([id,v])=>[integrity.name(row,id),v]))||'—'}</details>`;
    }
    const term=search(value('historyQuery')),trend=value('historyTrend'),sort=value('historySort');
    const results=rows.filter(({row,m,caption,delta,gap})=>{
      if(trend && !({up:delta>0,down:delta<0,flat:delta===0,gap:gap>1})[trend])return false;
      return !term||search([m,row.m,caption,row.total,fmt(row.total)].join(' ')).includes(term);
    });
    if(sort==='new')results.reverse();
    if(sort==='low'||sort==='high')results.sort((a,b)=>(a.row.total-b.row.total)*(sort==='low'?1:-1));
    find('historyRows').innerHTML=page(results,state,find('historyPages')).map(({row,caption,delta,gap,prev})=>{
      const ratio=prev && dataLoad.ready('settings') && D.settings.revenu>0?Math.round(delta/D.settings.revenu*100)+' %':'—';
      return `<tr><td>${escHtml(row.m)}${row.m!==caption?'<small>'+caption+'</small>':''}</td>
        <td class="ledger-number">${fmt(row.total)}</td><td class="${tone(delta)}">${fmtDelta(delta)}${gap>1?'<small>* '+gap+' mois</small>':''}</td>
        <td>${ratio}</td><td>${breakdown(row)}</td><td>${controls('history',row.id,row.m)}</td></tr>`;
    }).join('') || empty(6,message||'Aucun résultat');
  }
  function refreshPeriod(){
    const snapshot=selection();
    summary(snapshot);
    historyRows(snapshot);
    variation(snapshot);
  }
  function render(){
    host.classList.add('analysis-ready');
    refreshExpensePaymentSelect();
    refreshPeriod();
    allocation();
  }
  function clear(){
    chosen=null;
    state.page=0;
    host.classList.remove('analysis-ready');
    period.value='all';
    find('customRange').hidden=true;
    for(const id of ['analysisFrom','analysisTo','historyQuery','historyTrend'])find(id).value='';
    find('historySort').selectedIndex=0;
    delete find('historyColumn').dataset.items;
    for(const id of ['historyColumn','historyColumnName','historyRows','historyPages','allocationLegend',
      'allocationCenter','allocationNote','variationRange','variationNote'])find(id).replaceChildren();
  }
  find('rangeTools').addEventListener('input',e=>{
    state.page=0;
    if(e.target===period && period.value==='custom' && D.history.length){
      find('analysisFrom').value||=key(D.history[0]);
      find('analysisTo').value||=key(D.history.at(-1));
    }
    refreshPeriod();
  });
  const ledger=find('historyLedger');
  connect(ledger,state,()=>historyRows(selection()));
  ledger.addEventListener('click',e=>{
    const button=e.target.closest('[data-edit]');
    if(button)dispatch(button);
  });
  return {render,clear};
})();
