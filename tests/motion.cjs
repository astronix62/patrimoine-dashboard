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
    await p.evaluate(()=>{
      window.lineFrames=[];
      Chart.register({id:'timeline',afterDraw(chart){
        if(chart.canvas.id==='evoChart'){
          const y=chart.getDatasetMeta(0).data.at(-1)?.y;
          if(Number.isFinite(y))lineFrames.push({y,at:performance.now()});
        }
      }});
    });
    await login();
    await p.waitForFunction(()=>!document.querySelector('.app').inert && !document.querySelector('#authModal.show'));
    const times=await p.evaluate(async()=>{
      async function sample(target){
        const a=target.getAnimations()[0];
        const from=getComputedStyle(target).opacity;
        const {duration}=a.effect.getTiming();
        const easing=a.animationName ? getComputedStyle(target).animationTimingFunction : a.effect.getTiming().easing;
        // Le premier échantillon Playwright peut arriver après le début du
        // mouvement. Utiliser l'origine temporelle du navigateur dans ce cas.
        const observed=performance.now();
        await a.finished;
        const started=a.startTime ?? observed;
        return {id:a.id||a.animationName,duration,easing,elapsed:Math.round(performance.now()-started),
          visible:+getComputedStyle(target).opacity,from:+from};
      }
      const page=()=>document.querySelector('.page.active');
      const widgets=page().querySelectorAll('.kpi-card');
      const delays=Array.from(widgets,n=>n.getAnimations()[0].effect.getTiming().delay);
      const dashboard=await sample(page());
      // La page (820 ms) finit avant le tracé (940 ms). Ne pas interrompre
      // le tracé par le changement de page au moment où on le mesure.
      const start=performance.now();
      while(drawing.has(charts.evoChart) && performance.now()-start<5000)await new Promise(requestAnimationFrame);
      const trace=lineFrames.slice();
      const line={positions:new Set(trace.map(f=>f.y)).size,
        elapsed:Math.round(trace.at(-1).at-trace[0].at)};
      showPage('projection');
      const nav=await sample(page());
      switchProjType('objectifs');
      const tab=await sample(document.querySelector('#projObjectifsPanel'));
      openHealthDashboard();
      const box=document.querySelector('#modal-health .modal');
      const enter=await sample(box);
      closeModal('health');
      const exit=await sample(box);
      openHealthDashboard();
      closeModal('health');
      openHealthDashboard();
      await Promise.allSettled(box.getAnimations().map(a=>a.finished));
      const reopened=box.offsetWidth>0;
      closeModal('health');
      showPage('overview');showPage('comptes');showPage('overview');
      const final=await sample(page());
      return {delays,dashboard,line,nav,tab,enter,exit,reopened,final};
    });
    console.log(times);
    assert.deepEqual(times.delays,[110,155,200,245]);
    assert(times.reopened);
    assert(times.line.positions>1 && times.line.elapsed>0);
    for(const [key,duration] of Object.entries({dashboard:820,nav:540,tab:420,enter:420,exit:350,final:540})){
      const sample=times[key];
      assert.equal(sample.duration,duration);
      assert.match(sample.easing,/cubic-bezier/);
      assert(sample.elapsed>duration*.55 && sample.elapsed<duration+1500);
      if(key!=='exit')assert.equal(sample.visible,1);
    }
    assert(times.dashboard.from<1);
    const controls=await p.evaluate(async()=>{
      const bar=document.querySelector('#sidebar');
      const toggle=document.querySelector('#sidebarToggleBtn');
      const before=bar.offsetWidth;
      toggle.click();
      const names=bar.getAnimations().map(a=>a.transitionProperty);
      await Promise.allSettled(bar.getAnimations().map(a=>a.finished));
      const closed=bar.inert && !+getComputedStyle(bar).opacity;
      toggle.click();
      await Promise.allSettled(bar.getAnimations().map(a=>a.finished));
      const events=[];
      window.toastEvents=events;
      showToast('Test de notification');
      const toast=document.querySelector('.toast');
      // Lire les promesses dès l'application des styles. L'événement
      // animationstart peut être livré après le retrait de l'effet sur WebKit.
      const observe=()=>{
        for(const a of toast.getAnimations()){
          const name=a.animationName;
          if(!name)continue;
          events.push(['start',name]);
          a.finished.then(()=>events.push(['finish',name]),()=>events.push(['cancel',name]));
        }
      };
      observe();
      new MutationObserver(observe).observe(toast,{attributes:true,attributeFilter:['style']});
      return {names,closed,opened:!bar.inert && bar.offsetWidth===before};
    });
    assert(controls.names.includes('opacity') && controls.closed && controls.opened);
    await p.waitForFunction(()=>!document.querySelector('.toast'));
    const events=await p.evaluate(()=>toastEvents);
    console.log(controls,events);
    for(const effect of ['fade-in','slideOut'])assert(events.some(([type,name])=>type==='finish'&&name===effect));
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
