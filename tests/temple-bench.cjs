// Exécuter seul. Le débit requestAnimationFrame est une estimation, pas une mesure de l’écran physique.
const {chromium,webkit}=require('playwright');
const {start}=require('./capital.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {gzipSync}=require('node:zlib');
const engine=process.env.TEST_ENGINE==='webkit'?webkit:chromium;
(async()=>{
  const browser=await engine.launch();
  try{
    const files=['temple.js','capital.js','capital.css'];
    const gzip=files.map(name=>gzipSync(fs.readFileSync(name)).length);
    const results=[];
    for(let i=0;i<5;i++){
      const {p,context,errors,requests}=await start(browser,{}, {reducedMotion:'no-preference'});
      await p.waitForFunction(()=>!workspaceAnimations.size && !drawing.has(charts.evoChart));
      const reads=requests.filter(r=>r.method==='GET').length;
      const stats=await p.evaluate(async()=>{
        const frame=()=>new Promise(requestAnimationFrame);
        let svgMs,buildMs;
        const original=temple.render;
        temple.render=(...args)=>{
          const start=performance.now();
          const rendered=original(...args);
          buildMs=rendered.buildMs;
          templeScene.getBoundingClientRect();
          svgMs=performance.now()-start;
          return rendered;
        };
        await frame();
        const t=performance.now();
        showPage('comptes');
        const col=document.querySelector('.pillar.gold .shaft');
        const animation=col.getAnimations()[0];
        const pageMs=performance.now()-t;
        if(!animation){
          if(!(buildMs>100) || !col.clientHeight || !document.querySelector('.pillar.gold .pillar-amount').innerText)
            throw Error('Aucun rendu complet');
          return {svgMs:Math.round(svgMs),pageMs:Math.round(pageMs),direct:true,fps:null};
        }
        const times=[];
        while(animation && animation.playState!=='finished' && times.length<150)times.push(await frame());
        const duration=times.at(-1)-times[0];
        return {svgMs:Math.round(svgMs),pageMs:Math.round(pageMs),frames:times.length,
          windowMs:Math.round(duration),fps:Math.round(1000*(times.length-1)/duration)};
      });
      assert(stats.direct || (stats.frames>2 && stats.windowMs>0));
      assert.deepEqual(errors,[]);
      assert.equal(requests.filter(r=>r.method==='GET').length,reads);
      results.push(stats);
      await context.close();
    }
    const median=k=>{
      const values=results.map(r=>r[k]).filter(Number.isFinite).sort((a,b)=>a-b);
      return values.length ? (values[Math.floor((values.length-1)/2)]+values[Math.floor(values.length/2)])/2 : null;
    };
    console.log(JSON.stringify({version:browser.version(),viewport:'1540 × 890',gzip,results,
      medians:{svgMs:median('svgMs'),pageMs:median('pageMs'),fps:median('fps')},reads:0},null,2));
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
