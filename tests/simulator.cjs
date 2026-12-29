const {chromium,webkit}=require('playwright');
const {openSession}=require('./session.cjs');
const assert=require('node:assert/strict');
const shots=process.env.SHOTS;
const sizes=[[1366,768],[1024,600],[1280,650],[1440,760],[1440,900],[1536,864],
  [1700,850],[1920,1080],[2560,1440],[1174,703],[1055,746]];
(async()=>{
  const b=await (process.env.TEST_ENGINE==='webkit'?webkit:chromium).launch();
  try{
    for(const zoom of [1,.8,1.25]){
      const {p,context,login,errors,user}=await openSession(b,{}, {deviceScaleFactor:zoom});
      await p.evaluate(id=>localStorage.setItem('patrimoine_evolution_monthly_reminder_'+id,
        JSON.stringify({lastShownMonth:localTodayStr().slice(0,7)})),user.id);
      await login();
      await p.waitForFunction(()=>!dataLoad.busy() && !document.querySelector('.app').inert);
      await p.evaluate(()=>{showPage('projection');switchProjType('objectifs')});
      await p.selectOption('#goalSimSelect','11');
      await p.fill('#goalSimEpargneInput','131');
      await p.press('#goalSimEpargneInput','Tab');
      await p.evaluate(()=>renderAll());
      const ref=await p.evaluate(()=>[goalSimEpargneRange.value,goalSimEpargneInput.value,charts.goalSimChart.data.datasets[0].data.at(-1)]);
      const rate=.03/12,factor=(1+rate)**60;
      assert.deepEqual(ref,['131','131',Math.round(12000*factor+131*(factor-1)/rate)]);
      const issues=[];
      for(const [w,h] of sizes){
        const width=Math.round(w/zoom),height=Math.round(h/zoom);
        await p.setViewportSize({width,height});
        for(const bar of [true,false]){
          await p.evaluate(visible=>{
            document.getElementById('authStatusBar').style.display=visible?'flex':'none';
          },bar);
          await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
          await p.waitForFunction(()=>Math.abs(goalSimChart.parentNode.clientWidth-charts.goalSimChart.width)<2 &&
            Math.abs(goalSimChart.parentNode.clientHeight-charts.goalSimChart.height)<2);
          // WebKit peut recentrer le curseur actif après le redimensionnement.
          // Revenir en haut une fois le nouveau cadre calculé, avant de mesurer l'en-tête.
          await p.evaluate(()=>{
            window.scrollTo({top:0,behavior:'instant'});
            return new Promise(resolve=>requestAnimationFrame(resolve));
          });
          const m=await p.evaluate(()=>{
            const rect=sel=>document.querySelector(sel).getBoundingClientRect();
            const r=rect('#goalSimChart'),host=rect('.goal-outcome .chart-wrap'),form=rect('.goal-form'),result=rect('#goalSimResult');
            const bad=[...document.querySelectorAll('#projObjectifsPanel :is(.panel,.goal-form,.goal-sim-grid>div,.slider-group,.goal-outcome,.goal-sim-result,input),.page-header,.header')].filter(el=>el.clientWidth && el.scrollWidth>el.clientWidth+2).map(el=>el.className||el.id);
            return {chart:[r.width,r.height,r.bottom].map(Math.round),end:Math.round(result.bottom),
              scroll:document.documentElement.scrollHeight-innerHeight,bar:rect('#authStatusBar').height,
              issues:bad,fit:scrollY===0 && document.documentElement.scrollWidth<=innerWidth+1 && r.height>=225 &&
                r.bottom<=host.bottom+1 && r.right<=host.right+1 && result.top>=r.bottom-1 &&
                (r.top>=form.bottom-1 || r.left>=form.right-1) && rect('.page.active .page-header').top>=rect('.header').bottom-1};
          });
          if(!m.fit || m.issues.length || (width>=1200&&height>=650&&m.chart[2]>height+1) || bar!==!!m.bar) issues.push({width,height,bar,...m});
          console.log(width,height,zoom,bar,...m.chart,m.end,m.scroll);
          if(shots && zoom===1 && bar && [1024,1280,1366,1440,1536,1700,1920,2560].includes(width))
            await p.screenshot({path:shots+'/simulateur-'+width+'x'+height+'.png',scale:'css'});
        }
      }
      console.log('issues',JSON.stringify(issues));
      assert.deepEqual(issues,[]);
      await p.evaluate(()=>{
        D.objectives[0].date='2036-10-01';
        D.objectives[0].name='Objectif très long '+('x'.repeat(90));
        renderGoalSimulator();
      });
      assert(await p.evaluate(()=>goalDuration.hidden && goalSimSelect.value==='11' &&
        document.documentElement.scrollWidth<=innerWidth+1 && goalSimInfo.textContent.includes('2036')));
      await p.evaluate(()=>{
        D.objectives=[];
        D.settings.goal=null;
        renderGoalSimulator();
      });
      assert(await p.evaluate(()=>!charts.goalSimChart && !goalSimChart.offsetWidth &&
        goalSimInfo.textContent.includes('Ajoutez un objectif') && !goalSimResult.textContent));
      assert.deepEqual(errors,[]);
      await context.close();
    }
    console.log('PASS simulateur, montants, défilement, barre, trois échelles et redimensionnements');
  }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)});
