// Mesures prises dans le navigateur, avec un serveur Supabase simulé.
const {chromium,webkit}=require('playwright');
const {openSession}=require('./session.cjs');
const assert=require('node:assert/strict');

(async()=>{
  const b=await (process.env.TEST_ENGINE==='webkit'?webkit:chromium).launch();
  try{
    const {p,login,user,errors}=await openSession(b,{}, {reducedMotion:'no-preference'});
    await p.evaluate(id=>localStorage.setItem('patrimoine_evolution_monthly_reminder_'+id,
      JSON.stringify({lastShownMonth:localTodayStr().slice(0,7)})),user.id);
    await login();
    await p.waitForFunction(()=>!document.querySelector('.app').inert && !document.querySelector('#authModal.show'));
    const times=await p.evaluate(async()=>{
      async function sample(target){
        const a=target.getAnimations()[0];
        const from=getComputedStyle(target).opacity;
        const {duration}=a.effect.getTiming();
        const easing=a.animationName ? getComputedStyle(target).animationTimingFunction : a.effect.getTiming().easing;
        const started=performance.now();
        await a.finished;
        return {id:a.id||a.animationName,duration,easing,elapsed:Math.round(performance.now()-started),
          visible:+getComputedStyle(target).opacity,from:+from};
      }
      const page=()=>document.querySelector('.page.active');
      const widgets=page().querySelectorAll('.kpi-card');
      const delays=Array.from(widgets,n=>n.getAnimations()[0].effect.getTiming().delay);
      const dashboard=await sample(page());
      showPage('projection');
      const nav=await sample(page());
      switchProjType('objectifs');
      const tab=await sample(document.querySelector('#projObjectifsPanel'));
      openModal('health');
      const box=document.querySelector('#modal-health .modal');
      const enter=await sample(box);
      closeModal('health');
      const exit=await sample(box);
      openModal('health');
      closeModal('health');
      openModal('health');
      await Promise.allSettled(box.getAnimations().map(a=>a.finished));
      const reopened=box.offsetWidth>0;
      closeModal('health');
      showPage('overview');showPage('comptes');showPage('overview');
      const final=await sample(page());
      return {delays,dashboard,nav,tab,enter,exit,reopened,final};
    });
    console.log(times);
    assert.deepEqual(times.delays,[110,155,200,245]);
    assert(times.reopened);
    for(const [key,duration] of Object.entries({dashboard:820,nav:540,tab:420,enter:420,exit:350,final:540})){
      const sample=times[key];
      assert.equal(sample.duration,duration);
      assert.match(sample.easing,/cubic-bezier/);
      assert(sample.elapsed>duration*.55 && sample.elapsed<duration+1500);
      if(key!=='exit')assert.equal(sample.visible,1);
    }
    assert(times.dashboard.from<1);
    await p.evaluate(()=>showPage('analyse'));
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.waitForFunction(()=>!workspaceAnimations.size);
    assert(await p.evaluate(()=>{
      showPage('overview');
      const page=document.querySelector('.page.active');
      return getComputedStyle(page).opacity==='1'&&!workspaceAnimations.size;
    }));
    assert.deepEqual(errors,[]);
    console.log('PASS accueil, cascade, pages, onglet, fenêtre, interruption et réduction en direct');
  }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)});
