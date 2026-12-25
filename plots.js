// Les graphiques sont une couche facultative, sans accès aux écritures.
let chartRequest;
function retrieveChartLibrary(){
  if(window.Chart)return Promise.resolve();
  if(chartRequest)return chartRequest;
  chartRequest=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=document.getElementById('chartLibrary').src;
    script.onload=()=>window.Chart ? resolve() : reject();
    script.onerror=reject;
    document.head.append(script);
  }).finally(()=>{chartRequest=null});
  return chartRequest;
}

function dc(id){
  const node=document.getElementById(id);
  try{ (charts[id] || window.Chart?.getChart?.(node))?.destroy(); }catch{}
  delete charts[id];
  node?.parentNode.querySelector('.plot-state')?.remove();
  if(node)node.style.visibility='';
}

function plotMessage(node,message,retry=false){
  dc(node.id);
  const el=document.createElement(retry?'button':'span');
  el.className='plot-state';
  el.textContent=message;
  if(retry){
    el.type='button';
    el.onclick=async()=>{
      el.disabled=true;
      const session=sessionGeneration;
      try{
        await retrieveChartLibrary();
        if(session===sessionGeneration)renderAll();
      }catch{el.disabled=false}
    };
  }
  node.style.visibility='hidden';
  node.after(el);
}

function plot(node,config) {
  if(!node)return;
  const id=node.id;
  const spark=id.startsWith('spark-');
  try{
    node.parentNode.querySelector('.plot-state')?.remove();
    node.style.visibility='';
    const dependency={
      evoChart:'history',evoDetailChart:'history',growthChart:'history',stackChart:'history',distChart:'history',
      donutChart:'accounts',top3Chart:'accounts',catChart:'accounts',projChart:'accounts',goalSimChart:'objectives'
    }[id] || (spark?'history':null);
    if(currentUserId && dependency && !dataLoad.ready(dependency)){
      const message={loading:'Chargement…',error:'Données indisponibles',partial:'Série incomplète'};
      plotMessage(node,spark?'—':message[dataLoad.state[dependency]]||'En attente');
      return;
    }
    const sets=config.data.datasets;
    if(!sets.some(set=>set.data.some(Number.isFinite))){
      plotMessage(node,spark?'—':'Aucune série disponible');
      return;
    }
    if(!window.Chart)throw new Error('Chart.js');
    if(matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.classList.contains('iphone-v2'))config.options.animation=false;
    if(config.type==='line' && config.data.labels.length===1)for(const set of sets)set.pointRadius=3;
    if(id==='evoDetailChart' && document.documentElement.classList.contains('iphone-v2'))config.options.plugins.legend.display=false;
    if(window.appearance)appearance.stylePlot(config,id);
    const chart=charts[id];
    if(chart && chart.canvas===node && chart.config.type===config.type){
      chart.stop();
      chart.data=config.data;
      chart.options=config.options;
      chart.update('none');
      if(!chart.width && node.offsetWidth)chart.resize();
    }else{
      dc(id);
      charts[id]=new Chart(node,config);
    }
  }catch{
    plotMessage(node,spark?'Réessayer':'Graphique indisponible · Réessayer',true);
  }
}
function resizePlots(){
  requestAnimationFrame(()=>{
    for(const [id,chart] of Object.entries(charts)){
      if(!chart.canvas?.getClientRects().length)continue;
      try{chart.resize()}catch{plotMessage(document.getElementById(id),'Graphique indisponible · Réessayer',true)}
    }
  });
}
