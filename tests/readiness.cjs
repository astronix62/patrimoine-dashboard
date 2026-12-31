const {chromium,webkit}=require('playwright');
const {openSession}=require('./session.cjs');
const assert=require('node:assert/strict');
(async()=>{
  const b=await (process.env.TEST_ENGINE==='webkit'?webkit:chromium).launch();
  try{
    const options={delay:{accounts:500,net_worth_history:900}};
    const {p,context,login,user,errors,requests}=await openSession(b,options,{reducedMotion:'no-preference'});
    p.setDefaultTimeout(18000);
    await p.evaluate(id=>localStorage.setItem('patrimoine_evolution_monthly_reminder_'+id,
      JSON.stringify({lastShownMonth:localTodayStr().slice(0,7)})),user.id);
    await login();
    await p.waitForFunction(()=>charts.donutChart?.width && !document.querySelector('.app').inert);
    await p.evaluate(()=>{
      showPage('analyse');
      charts.distChart.stop();
      charts.catChart.stop();
    });
    const check=()=>p.evaluate(()=>{
      const arcs=charts.catChart.getDatasetMeta(0).data;
      const bars=charts.distChart.getDatasetMeta(0).data;
      return Math.abs(arcs.reduce((s,a)=>s+a.circumference,0)-2*Math.PI)<1e-5 &&
        bars.every((bar,i)=>Number.isFinite(bar.height) && (!charts.distChart.data.datasets[0].data[i] || bar.height>0));
    });
    assert(await check(),'secteurs et barres complets dès la première image');
    await p.evaluate(()=>{
      for(let i=0;i<8;i++){showPage('overview');showPage('analyse')}
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert(await check());
    await p.setViewportSize({width:1280,height:720});
    await p.evaluate(()=>showPage('projection'));
    await p.mouse.move(400,200);
    await p.mouse.wheel(0,70);
    await p.waitForFunction(()=>!authStatusBar.offsetHeight);
    assert.equal(await p.evaluate(()=>scrollY),0);
    await p.click('.nav-tabs [data-nav=comptes]');
    await p.click('.header-logo');
    assert(await p.evaluate(()=>!authStatusBar.offsetHeight && scrollY===0 && !!charts.donutChart.width));
    await p.mouse.wheel(0,-90);
    await p.waitForFunction(()=>!!authStatusBar.offsetHeight);
    await p.focus('#sessionToggle');
    await p.keyboard.press('Enter');
    await p.waitForFunction(()=>!authStatusBar.offsetHeight);
    await p.keyboard.press('Enter');
    await p.waitForFunction(()=>!!authStatusBar.offsetHeight);
    await p.click('#scoreMini');
    await p.waitForSelector('#diagnostic .contributions');
    assert(await p.evaluate(()=>+document.querySelector('.contributions').getAttribute('aria-valuenow')===D.scoreBreakdown.score));
    await p.keyboard.press('Escape');
    await p.waitForSelector('#modal-health',{state:'hidden'});
    const reads=requests.filter(r=>r.method==='GET').length;
    await p.click('.nav-tabs [data-nav=parametres]');
    await p.click('#tab-apparence');
    await p.locator('[name=theme][value=ivory]').evaluate(el=>el.click());
    await p.waitForFunction(()=>document.querySelector('.header').getAnimations().some(a=>a.effect.getTiming().duration===2000));
    const surface=()=>p.evaluate(()=>getComputedStyle(document.querySelector('#prefs-apparence')).backgroundImage);
    const start=await surface();
    await p.waitForTimeout(330);
    assert.notEqual(await surface(),start);
    await p.focus('#themeSync');
    await p.keyboard.press('Space');
    assert(await p.isChecked('#themeSync'));
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.locator('[name=theme][value=signature]').evaluate(el=>el.click());
    assert.equal(requests.filter(r=>r.method==='GET').length,reads);
    assert.deepEqual(errors,[]);
    console.log('PASS tracés interrompus, navigation rapide, session indépendante, score, thème et clavier');
    await context.close();
  }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)});
