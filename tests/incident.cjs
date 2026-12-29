// Régressions P0 sur SDK réel, avec API simulée par session.cjs.
const {chromium,webkit}=require('playwright');
const {openSession,fixture}=require('./session.cjs');
const assert=require('node:assert/strict');

async function scenario(b,options,test){
  const app=await openSession(b,options);
  const {p,context,user,login,errors}=app;
  p.setDefaultTimeout(18000);
  try{
    await p.evaluate(id=>localStorage.setItem('patrimoine_evolution_monthly_reminder_'+id,
      JSON.stringify({lastShownMonth:localTodayStr().slice(0,7)})),user.id);
    await login();
    await p.waitForFunction(()=>!dataLoad.busy() && !document.querySelector('.app').inert &&
      !document.querySelector('#authModal.show') && !loadStatus.textContent.includes('Chargement'));
    await test(app);
    assert.deepEqual(errors,[]);
  }finally{await context.close()}
}

(async()=>{
  const b=await (process.env.TEST_ENGINE==='webkit'?webkit:chromium).launch();
  try{
    const options={fail:{settings:403,account_types:403,transaction_categories:403},delay:{}};
    await scenario(b,options,async({p,requests})=>{
      const buttons=p.locator('#loadStatus button');
      assert.equal(await buttons.count(),3);
      assert((await buttons.allTextContents()).every(t=>t.includes('HTTP 403')));
      assert.match(await p.textContent('#kpi-total'),/^13\D*400$/);
      assert.equal(await p.textContent('#insightsCountBadge'),'—');
      await p.evaluate(()=>openInsightsModal());
      await p.waitForSelector('#modal-insights.show');
      for(const id of ['insightsList','insightsModalList'])assert.match(await p.textContent('#'+id),/Analyse indisponible/);
      await p.evaluate(()=>closeModal('insights'));
      assert(!requests.some(r=>r.table==='score_history' && r.method!=='GET'));
      options.fail={};
      options.delay.settings=800;
      await p.evaluate(()=>{
        for(const button of document.querySelectorAll('#loadStatus button'))button.click();
        void dataLoad.load(['settings']);
      });
      assert.match(await p.textContent('#insightsList'),/Chargement/);
      await p.waitForSelector('#loadStatus',{state:'hidden'});
      assert.match(await p.textContent('#kpi-total'),/13\D*400\D*€/);
      assert.deepEqual(await p.evaluate(()=>[D.settings.currency,!!D.scoreBreakdown,!!charts.evoChart,
        insightsCountBadge.textContent===String(detectAnomalies().length)]),['EUR',true,true,true]);
      for(const table of ['settings','account_types','transaction_categories','accounts']){
        assert.equal(requests.filter(r=>r.table===table && r.method==='GET').length,table==='accounts'?1:2);
      }
      console.log('PASS trois refus HTTP, Insights, sauvegarde du score suspendue, reprise ciblée et simultanée');
      options.fail.accounts=403;
      await p.evaluate(()=>dataLoad.load(['accounts']));
      await p.waitForSelector('#loadStatus button');
      assert.equal(await p.textContent('#kpi-total'),'—');
      assert.match(await p.textContent('#insightsList'),/indisponible/);
      assert.equal(await p.evaluate(()=>requireLogin()),false);
      options.fail={};
      await buttons.click();
      await p.waitForSelector('#loadStatus',{state:'hidden'});
      assert.match(await p.textContent('#kpi-total'),/13\D*400/);
      console.log('PASS échec de relecture des comptes, solde masqué et écritures protégées');
    });
    await scenario(b,{data:{}},async({p})=>{
      assert.equal(await p.textContent('#kpi-total'),'0 €');
      assert.match(await p.textContent('#insightsList'),/Aucune donnée/);
      assert.equal(await p.textContent('#insightsCountBadge'),'—');
      assert.equal(await p.evaluate(()=>D.scoreBreakdown),null);
      console.log('PASS compte vide distinct d’un échec');
    });
    await scenario(b,{data:{...fixture(),transaction_categories:[null]}},async({p,data,requests})=>{
      assert.match(await p.textContent('#loadStatus'),/traitement local/);
      data.transaction_categories=[{label:'Trajet'}];
      await p.click('#loadStatus button');
      await p.waitForSelector('#loadStatus',{state:'hidden'});
      assert(await p.evaluate(()=>D.txCategories.includes('Trajet')));
      await p.evaluate(()=>{
        window.savedOverview=renderOverview;
        window.renderOverview=()=>{throw new Error('détail non public')};
        showPage('overview');
        showPage('overview');
      });
      assert.equal(await p.locator('#loadStatus button').count(),1);
      assert.doesNotMatch(await p.textContent('#loadStatus'),/détail/);
      assert.match(await p.textContent('#insightsList'),/erreur d’affichage/);
      await p.evaluate(()=>{window.renderOverview=window.savedOverview});
      const reads=requests.filter(r=>r.method==='GET').length;
      await p.click('#loadStatus button');
      await p.waitForSelector('#loadStatus',{state:'hidden'});
      assert.equal(requests.filter(r=>r.method==='GET').length,reads);
      assert.equal(await p.locator('#toastContainer .toast').count(),0);
      assert(await p.evaluate(()=>!!charts.evoChart && !!D.scoreBreakdown && insightsCountBadge.textContent!=='—'));
      console.log('PASS erreur de traitement, affichage récupérable sans nouvelle lecture ni toast répété');
    });
    for(const file of ['plots.js','workspace.js','workspace.css']){
      await scenario(b,{unavailable:[file]},async({p})=>{
        await p.emulateMedia({reducedMotion:'no-preference'});
        await p.click('.nav-tabs [data-nav=comptes]');
        await p.waitForSelector('#page-comptes.active');
        await p.click('.nav-tabs [data-nav=overview]');
        await p.waitForSelector('#page-overview.active');
        assert(await p.evaluate(()=>getTotal()===13400 && !!D.scoreBreakdown && !!headerDate.textContent && !!quoteText.textContent));
        assert.equal(await p.evaluate(()=>!!charts.evoChart),file!=='plots.js');
        await p.evaluate(()=>logoutCurrentUser());
        await p.waitForSelector('#authModal.show');
      });
      console.log('PASS navigation et déconnexion sans',file);
    }
  }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)});
