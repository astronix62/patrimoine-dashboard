// Connexions successives dans le même document. SDK réel, HTTP entièrement intercepté.
const {chromium,webkit}=require('playwright');
const {openSession}=require('./session.cjs');
const assert=require('node:assert/strict');

(async()=>{
  const b=await (process.env.TEST_ENGINE==='webkit'?webkit:chromium).launch();
  try{
    const options={delay:{notification_prefs:550}};
    const {p,login,user,data,requests,errors}=await openSession(b,options,{reducedMotion:'no-preference'});
    p.setDefaultTimeout(18000);
    const ready=()=>p.waitForFunction(()=>currentUserId && !dataLoad.busy() &&
      !document.querySelector('.app').inert && !document.querySelector('#authModal.show'));
    const exit=async()=>{
      await p.evaluate(()=>logoutCurrentUser());
      await p.waitForSelector('#authModal.show');
      assert.deepEqual(await p.evaluate(()=>[currentUserId,D.accounts.length,D.objectives.length,
        Object.keys(Chart.instances).length,waitingPlots.size,workspaceAnimations.size,projType]),[null,0,0,0,0,0,'patrimoine']);
    };
    await p.evaluate(()=>{
      window.runs=0;
      window.invalid=[];
      const original=window.onUserLoggedIn;
      window.onUserLoggedIn=u=>{runs++;return original(u)};
      Chart.register({id:'dimensions',beforeInit:c=>{
        if(!c.canvas.parentNode.clientWidth || !c.canvas.parentNode.clientHeight ||
          c.canvas.closest('.page:not(.active)')) invalid.push(c.canvas.id);
      }});
    });
    // Chromium exposes the same listener lists as the DevTools inspector.
    const cdp=process.env.TEST_ENGINE==='webkit'?null:await p.context().newCDPSession(p);
    async function listeners(){
      const counts=[];
      for(const expression of ['window','document','document.querySelector(".app")','document.getElementById("loginBox")','document.getElementById("logoutBtn")']){
        const {result}=await cdp.send('Runtime.evaluate',{expression});
        const list=await cdp.send('DOMDebugger.getEventListeners',{objectId:result.objectId,depth:0});
        counts.push(list.listeners.map(e=>e.type).sort());
        await cdp.send('Runtime.releaseObject',{objectId:result.objectId});
      }
      return counts;
    }
    let instances,listenerCounts;
    for(let n=1;n<=5;n++){
      user.id=user.id.slice(0,-1)+n;
      data.accounts[0].balance=4500+n;
      data.objectives[0].name='Projet '+n;
      await p.evaluate(id=>localStorage.setItem('patrimoine_evolution_monthly_reminder_'+id,
        JSON.stringify({lastShownMonth:localTodayStr().slice(0,7)})),user.id);
      await login();
      await ready();
      const entry=await p.evaluate(()=>[runs,getTotal(),currentUserId,D.objectives[0].name,
        document.querySelector('.page.active').getAnimations().some(a=>a.id==='dashboard'),
        charts.evoChart?.options.animation.duration]);
      assert.deepEqual(entry,[n,13400+n,user.id,'Projet '+n,true,940]);
      const metrics=await p.evaluate(()=>{
        const times=[], issues=[];
        for(const name of ['evolution','analyse','comptes','parametres','objectifs','projection','overview']){
          const start=performance.now();
          showPage(name);
          const page=document.querySelector('.page.active');
          if(page.id!=='page-'+name || !page.getAnimations().some(a=>a.id==='page'))issues.push(name);
          function check(){
            for(const canvas of page.querySelectorAll('canvas')){
              if(!canvas.parentNode.clientWidth || !canvas.parentNode.clientHeight)continue;
              const chart=Chart.getChart(canvas);
              if(!chart?.width || !chart.height || charts[canvas.id]!==chart)issues.push(canvas.id);
            }
          }
          check();
          times.push(Math.round(performance.now()-start));
          if(name==='projection'){switchProjType('objectifs');check()}
        }
        return {issues:[...issues,...invalid],times,count:Object.keys(Chart.instances).length,managed:Object.keys(charts).length};
      });
      console.log('cycle',n,metrics);
      assert.deepEqual(metrics.issues,[]);
      instances??=metrics.count;
      assert.equal(metrics.managed,instances);
      assert.equal(metrics.count,instances);
      await p.waitForFunction(()=>!workspaceAnimations.size);
      assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('.page.active')).opacity),'1');
      assert.equal(requests.filter(r=>r.table==='accounts' && r.method==='GET').length,n);
      assert.deepEqual(errors,[]);
      await p.evaluate(()=>{
        openModal('addHistorique');
        document.getElementById('importPreviewBody').textContent='APERÇU CONFIDENTIEL';
      });
      await exit();
      assert(await p.evaluate(()=>!histAccountFields.childElementCount && !importPreviewBody.textContent &&
        expPayment.options.length===1 && expPayment.value==='__total__' && !historyRows.childElementCount && !accountRows.childElementCount &&
        !ledgerTxRows.childElementCount && !accountDetailBody.textContent && !templeScene.dataset.scene));
      if(cdp){
        const current=await listeners();
        listenerCounts??=current;
        assert.deepEqual(current,listenerCounts);
        console.log('listeners',current.map(a=>a.length));
      }
    }
    await p.emulateMedia({reducedMotion:'reduce'});
    options.delay.accounts=2200;
    await login();
    await p.waitForFunction(()=>dataLoad.state.accounts==='loading'&&dataLoad.ready('history'));
    await exit();
    user.id=user.id.slice(0,-1)+'6';
    data.accounts=[{id:98,name:'Nouveau compte',type:'livret',balance:950}];
    options.delay.accounts=0;
    await login();
    await ready();
    await p.waitForTimeout(2250);
    assert.deepEqual(await p.evaluate(()=>[getTotal(),currentUserId,D.accounts[0].id]),[950,user.id,98]);
    await p.reload();
    await ready();
    await p.waitForFunction(()=>getTotal()===950 && !!charts.evoChart?.width);
    await p.evaluate(()=>{
      deferEvolutionMonthlyReminder();
      const host=document.getElementById('evoDetailChart').parentNode;
      host.style.display='none';
      showPage('evolution');
    });
    assert(await p.evaluate(()=>!charts.evoDetailChart && waitingPlots.size>0));
    await p.evaluate(()=>document.getElementById('evoDetailChart').parentNode.style.removeProperty('display'));
    await p.waitForFunction(()=>charts.evoDetailChart?.width && !waitingPlots.size);
    await exit();
    assert.deepEqual(errors,[]);
    user.is_anonymous=true;
    user.email='';
    await p.click('#demoAccess');
    await ready();
    await p.waitForSelector('#modal-demoNotice.show');
    assert.equal(await p.textContent('#userEmailLabel'),'Visiteur (démo)');
    assert(await p.locator('.desktop-welcome').isHidden());
    await p.click('#demoNoticeOk');
    await p.waitForSelector('#modal-demoNotice',{state:'hidden'});
    await p.evaluate(()=>deferEvolutionMonthlyReminder());
    await exit();
    assert.deepEqual(errors,[]);
    console.log('PASS démo et avertissement');
    console.log('PASS cinq cycles, navigation immédiate, isolation, chargement interrompu, restauration, conteneur masqué');
  }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)});
