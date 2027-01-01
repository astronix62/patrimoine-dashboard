// Première connexion avec le SDK et les fichiers réels, transport Supabase intercepté.
const {chromium,webkit}=require('playwright');
const {openSession}=require('./session.cjs');
const assert=require('node:assert/strict');
(async()=>{
 const b=await (process.env.TEST_ENGINE==='webkit'?webkit:chromium).launch();
 try{
  for(const scenario of ['normal','secondaire','taille','animation']){
    const {p,errors,login,user,requests,context}=await openSession(b,{delay:{transactions:scenario==='secondaire'?20000:80,accounts:50,net_worth_history:95}},
      {reducedMotion:scenario==='animation'?'no-preference':'reduce'});
    await p.evaluate(({id,scenario})=>{
      localStorage.setItem('patrimoine_evolution_monthly_reminder_'+id,JSON.stringify({lastShownMonth:localTodayStr().slice(0,7)}));
      const target=document.getElementById('evoChart').parentElement;
      const enter=window.onUserLoggedIn;
      window.perfs={};
      window.onUserLoggedIn=u=>{
        const start=performance.now(),ms=()=>Math.round(performance.now()-start);
        if(scenario==='taille'){
          const ro=plotSizes.observe.bind(plotSizes);
          plotSizes.observe=node=>{if(node!==target)ro(node)};
          target.style.display='none';
          setTimeout(()=>target.style.display='',950);
        }
        function check(){
          if(!document.querySelector('.app').inert)perfs.open??=ms();
          for(const [k,id] of [['line','evoChart'],['donut','donutChart']]){
            const c=charts[id];
            if(perfs[k]===undefined&&c?.width&&c.canvas.offsetHeight&&c.canvas.style.visibility!=='hidden'){
              const pixels=c.ctx.getImageData(0,0,c.canvas.width,c.canvas.height).data;
              if(pixels.some((v,i)=>i%4===3&&v>50))perfs[k]=ms();
            }
          }
          if(perfs.line&&perfs.donut&&perfs.open!==undefined){perfs.ready=ms();return}
          if(ms()<6200)requestAnimationFrame(check);
        }
        requestAnimationFrame(check);
        return enter(u);
      };
    },{id:user.id,scenario});
    await login();
    await p.waitForFunction(()=>perfs.ready>0,null,{timeout:6500}).catch(()=>{});
    const info=await p.evaluate(()=>({...perfs,waiting:waitingPlots.size}));
    const reads=requests.filter(r=>r.method==='GET').length;
    console.log(scenario,JSON.stringify({...info,reads}));
    if(!process.env.BASELINE){
      assert(info.ready>0,scenario);
      assert(info.ready<Math.max(950,info.open)+1800,scenario);
      assert.equal(reads,10);
      assert.deepEqual(errors,[]);
    }
    await context.close();
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
