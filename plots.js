// Les graphiques sont une couche facultative, sans accès aux écritures.
let chartRequest;
function retrieveChartLibrary(){
  if(window.Chart)return Promise.resolve();
  if(chartRequest)return chartRequest;
  chartRequest=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src=document.getElementById('chartLibrary').src;
    script.onload=()=>{if(!window.Chart)return reject(); configurePlotMotion(); resolve()};
    script.onerror=reject;
    document.head.append(script);
  }).finally(()=>{chartRequest=null});
  return chartRequest;
}

// Une seule observation par conteneur temporairement sans dimensions.
// La navigation refait le rendu de la page à partir des données courantes.
const waitingPlots = new Map();
function mountWaiting(parent,job){
  if(waitingPlots.get(parent)!==job)return;
  if(job.session!==sessionGeneration || !job.node.isConnected)return forgetPlot(parent);
  if(!parent.clientWidth||!parent.clientHeight)return;
  forgetPlot(parent);
  plot(job.node,job.config);
}
const plotSizes = new ResizeObserver(entries=>{
  for(const {target,contentRect} of entries){
    const job=waitingPlots.get(target);
    if(!job || job.frame || !contentRect.width || !contentRect.height) continue;
    // Monter en dehors de la notification pour éviter une boucle sous WebKit.
    job.frame=requestAnimationFrame(()=>{job.frame=0;mountWaiting(target,job)});
  }
});
function waitForSize(parent,node,config){
  const job={node,config,session:sessionGeneration};
  waitingPlots.set(parent,job);
  plotSizes.observe(parent);
  // Rattraper une notification manquée au premier affichage sans boucle permanente.
  const delays=[90,220,440,800,1500];
  const check=()=>{
    mountWaiting(parent,job);
    if(waitingPlots.get(parent)===job&&delays.length)job.timer=setTimeout(check,delays.shift());
  };
  job.timer=setTimeout(check,delays.shift());
}
function forgetPlot(parent){
  const job=waitingPlots.get(parent);
  if(!job)return;
  cancelAnimationFrame(job.frame);
  clearTimeout(job.timer);
  waitingPlots.delete(parent);
  plotSizes.unobserve(parent);
}
const drawing = new WeakMap();
let resizeFrame;
// Le rendu des graphiques ne dépend pas de l'initialisation des animations de page.
const plotMotion = matchMedia('(prefers-reduced-motion: reduce)');
plotMotion.addEventListener('change',configurePlotMotion);
document.addEventListener('DOMContentLoaded',configurePlotMotion,{once:true});
function configurePlotMotion(){
  if(!window.Chart?.defaults)return;
  const quiet=plotMotion.matches || document.documentElement.classList.contains('iphone-v2');
  try{Chart.defaults.animation=quiet ? false : {duration:280,easing:'easeOutCubic'}}catch{return}
  if(quiet)for(const [id,chart] of Object.entries(charts)){
    try{
      chart.stop();
      chart.options.animation=false;
      chart.update('none');
    }catch{plotMessage(document.getElementById(id),'Graphique indisponible · Réessayer',true)}
  }
}
function resetPlots(){
  cancelAnimationFrame(resizeFrame);
  for(const parent of waitingPlots.keys())forgetPlot(parent);
  plotSizes.disconnect();
  Object.keys(charts).forEach(dc);
  document.querySelectorAll('.plot-state').forEach(el=>el.remove());
}
function suspendHiddenPlots(){
  for(const parent of waitingPlots.keys()) if(!parent.offsetWidth)forgetPlot(parent);
  for(const [id,chart] of Object.entries(charts)){
    if(chart.canvas?.offsetWidth)continue;
    drawing.delete(chart);
    try{chart.stop()}catch{dc(id)}
  }
}
function dc(id){
  const node=document.getElementById(id);
  forgetPlot(node?.parentNode);
  try{ (charts[id] || window.Chart?.getChart?.(node))?.destroy(); }catch{}
  delete charts[id];
  node?.parentNode.querySelector('.plot-state')?.remove();
  if(node)node.style.visibility='';
}

function plotMessage(node,message,retry=false){
  if(!node)return;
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

// Couche de dessin seule. Les points Chart.js, les aires et les infobulles
// restent strictement limités aux mesures, y compris au cours d’une animation.
const historyBridges={
  id:'historyBridges',
  beforeDatasetsDraw(chart){
    const ctx=chart.ctx;
    chart.data.datasets.forEach((set,i)=>{
      if(!set.bridges?.length || !chart.isDatasetVisible(i))return;
      const points=chart.getDatasetMeta(i).data;
      ctx.save();
      ctx.strokeStyle=set.borderColor;
      ctx.globalAlpha*=.78;
      ctx.lineWidth=Math.min(1.8,set.borderWidth);
      ctx.setLineDash([4,4]);
      ctx.beginPath();
      for(const [a,b] of set.bridges){
        const left=points[a],right=points[b];
        if(!left||!right||left.skip||right.skip)continue;
        ctx.moveTo(left.x,left.y);
        ctx.lineTo(right.x,right.y);
      }
      ctx.stroke();
      ctx.restore();
    });
  }
};
function plot(node,config) {
  if(!node || !currentUserId || document.documentElement.classList.contains('desktop-auth-transition'))return;
  const id=node.id;
  const spark=id.startsWith('spark-');
  const parent=node.parentElement;
  forgetPlot(parent);
  try{
    parent.querySelector('.plot-state')?.remove();
    node.style.visibility='';
    const dependency={
      evoChart:'history',evoDetailChart:'history',growthChart:'history',stackChart:'history',distChart:'history',
      donutChart:'accounts',top3Chart:'accounts',catChart:'accounts',projChart:'accounts',goalSimChart:'objectives'
    }[id] || (spark?'history':null);
    if(dependency && (!dataLoad.ready(dependency) || (id==='goalSimChart'&&!dataLoad.ready('accounts')))){
      const message={loading:'Chargement…',error:'Données indisponibles',partial:'Série incomplète'};
      plotMessage(node,spark?'—':message[dataLoad.state[dependency]]||'En attente');
      return;
    }
    const sets=config.data.datasets;
    if(!sets.some(set=>set.data.some(Number.isFinite))){
      plotMessage(node,spark?'—':'Aucune série disponible');
      return;
    }
    const chart=charts[id];
    const panel=node.closest('#projPatrimoinePanel,#projObjectifsPanel');
    const inactive=node.closest('.page:not(.active)') || panel?.style.display==='none';
    if(inactive && !chart)return;
    if(!inactive && (!parent.clientWidth || !parent.clientHeight)){
      waitForSize(parent,node,config);
      return;
    }
    if(!window.Chart)throw new Error('Chart.js');
    // Les arcs et les barres doivent être complets dès le premier dessin.
    // Une interruption de Chart.stop() garde sinon la géométrie intermédiaire.
    if(config.type!=='line'||plotMotion.matches||document.documentElement.classList.contains('iphone-v2'))config.options.animation=false;
    if(config.type==='line' && config.data.labels.length===1)for(const set of sets)set.pointRadius=3;
    if(id==='evoDetailChart' && document.documentElement.classList.contains('iphone-v2'))config.options.plugins.legend.display=false;
    if(id==='evoChart'||id==='evoDetailChart'||id==='spark-total'){
      config.plugins=[historyBridges];
      for(const set of sets){
        set.bridges??=integrity.bridges(set.data);
        if(!spark)set.pointHitRadius=6;
      }
      if(!spark)config.options.interaction.intersect=true;
    }
    if(window.appearance)appearance.stylePlot(config,id);
    if(inactive){
      // Conserver le modèle à jour (thème, devise) sans dessiner hors écran.
      chart.data=config.data;
      return;
    }
    const animate=config.options.animation!==false && !isMobileView();
    if(chart && chart.canvas===node && chart.config.type===config.type){
      // Les lectures secondaires ne doivent pas interrompre le tracé initial.
      if(drawing.has(chart) && drawing.get(chart)===JSON.stringify(config.data))return;
      drawing.delete(chart);
      chart.stop();
      chart.data=config.data;
      chart.options=config.options;
      chart.resize();
      chart.update('none');
    }else{
      dc(id);
      const signature=animate && JSON.stringify(config.data);
      if(animate)config.options.animation={
        duration:parseFloat(themeStyle.getPropertyValue('--chart-entry')) || 0,easing:'easeOutQuart',
        onComplete:({chart,currentStep,numSteps})=>{
          if (!drawing.delete(chart) || currentStep>=numSteps) return;
          // Une interruption ne doit jamais laisser une courbe à mi-chemin.
          requestAnimationFrame(()=>{if(charts[id]===chart && !drawing.has(chart)) finishPlot(id,chart)});
        }
      };
      charts[id]=new Chart(node,config);
      if(!charts[id].ctx)throw new Error('Canvas indisponible');
      if(animate){
        const initial=charts[id];
        drawing.set(initial,signature);
        // Une animation suspendue sans onComplete ne doit pas laisser un canevas vide.
        setTimeout(()=>{
          if(charts[id]===initial&&drawing.has(initial)&&!document.hidden)finishPlot(id,initial);
        },Math.max(1200,config.options.animation.duration+350));
      }
    }
  }catch{
    plotMessage(node,spark?'Réessayer':'Graphique indisponible · Réessayer',true);
  }
}
function resizePlots(){
  cancelAnimationFrame(resizeFrame);
  resizeFrame=requestAnimationFrame(()=>{
    for(const [parent,job] of [...waitingPlots])mountWaiting(parent,job);
    for(const [id,chart] of Object.entries(charts)){
      if(!chart.canvas?.parentElement?.clientWidth || !chart.canvas.parentElement.clientHeight)continue;
      try{chart.resize()}catch{plotMessage(document.getElementById(id),'Graphique indisponible · Réessayer',true)}
    }
  });
}

function finishPlot(id,chart){
  if(!chart.canvas?.parentElement?.clientWidth || !chart.canvas.parentElement.clientHeight)return;
  try{
    drawing.delete(chart);
    chart.stop();
    chart.resize();
    chart.update('none');
  }catch{plotMessage(document.getElementById(id),'Graphique indisponible · Réessayer',true)}
}
function resumePlots(){
  if(document.hidden)return;
  for(const [parent,job] of [...waitingPlots])mountWaiting(parent,job);
  for(const [id,chart] of Object.entries(charts))finishPlot(id,chart);
}
document.addEventListener('visibilitychange',resumePlots);
window.addEventListener('pageshow',event=>{if(event.persisted)resumePlots()});
