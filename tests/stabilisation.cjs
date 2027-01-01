const {chromium,webkit}=require('playwright');
const {openSession,fixture}=require('./session.cjs');
const assert=require('node:assert/strict');

async function scenario(browser,caption,options,test){
  const app=await openSession(browser,options);
  const {p,context,login,errors}=app;
  p.setDefaultTimeout(20000);
  try{
    await login();
    const ready=async()=>{
      await p.waitForFunction(()=>currentUserId && !dataLoad.busy() && !document.querySelector('#authModal.show') && !document.querySelector('.app').inert);
      assert.equal(await p.locator('#modal-evolutionReminder.show').count(),0);
      await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    };
    await test({...app,ready});
    assert.deepEqual(errors,[]);
    console.log('PASS',caption);
  }finally{await context.close()}
}

(async()=>{
  const b=await (process.env.TEST_ENGINE==='webkit'?webkit:chromium).launch();
  try{
    const options={limit:2,fail:{notification_prefs:403}};
    await scenario(b,'pagination, category, failing secondary request, retry, indicators, charts',options,async({p,requests,ready})=>{
      await ready();
      assert.equal(requests.filter(r=>r.table==='accounts').length,2);
      assert.equal(requests.filter(r=>r.table==='net_worth_history').length,3);
      assert.deepEqual(await p.evaluate(()=>[getTotal(),D.history.length,computeIndicatorsFromHistory().avgEpargne,computeIndicatorsFromHistory().variationMoyenne]),[13400,5,1250,500]);
      assert.match(await p.textContent('#donut-legend'),/Fonds privé/);
      assert.match(await p.textContent('#loadStatus'),/Notifications/);
      delete options.fail.notification_prefs;
      await p.click('#loadStatus button');
      await p.waitForSelector('#loadStatus',{state:'hidden'});
      assert.equal(requests.filter(r=>r.table==='accounts').length,2);
      assert.equal(requests.filter(r=>r.table==='notification_prefs').length,2);
      await p.evaluate(()=>{
        charts.evoChart.update=()=>{throw Error('tracé isolé')};
        renderOverview();
      });
      assert(await p.evaluate(()=>!charts.evoChart&&!!charts.donutChart&&!!D.scoreBreakdown));
      await p.click('#evoChart + button.plot-state');
      await p.waitForFunction(()=>!!charts.evoChart);
      await p.evaluate(()=>{showPage('projection');switchProjType('objectifs')});
      await p.waitForSelector('#durationMonths');
      await p.fill('#durationMonths','35');
      await p.press('#durationMonths','Tab');
      await p.waitForFunction(()=>charts.goalSimChart.data.labels.at(-1)==='M35');
      assert(!/NaN|Infinity/.test(await p.textContent('#goalSimResult')));
    });
    const slow={delay:{accounts:2200}};
    await scenario(b,'slow accounts, guarded write, deduplication, logout, late response',slow,async({p,requests,user,data,ready})=>{
      await p.waitForFunction(()=>dataLoad.ready('history'));
      assert.equal(await p.textContent('#kpi-total'),'—');
      assert.equal(await p.evaluate(()=>{
        dataLoad.load(['accounts']);
        openModal('addAccount');
        return !document.querySelector('#modal-addAccount.show') && !requireLogin();
      }),true);
      assert.equal(requests.filter(r=>r.table==='accounts').length,1);
      await p.evaluate(()=>window.logoutCurrentUser());
      await p.waitForFunction(()=>currentUserId===null);
      assert.equal(await p.evaluate(()=>D.history.length),0);
      slow.delay.accounts=0;
      data.accounts=[{id:29,name:'Autre',balance:42,type:'banque'}];
      user.id='22222222-2222-4222-8222-222222222222';
      await p.fill('#loginEmail','other@example.test');
      await p.fill('#loginPassword','fixture-local-123');
      await p.click('#loginBtn');
      await p.waitForFunction(()=>currentUserId?.startsWith('2222'));
      await ready();
      await p.waitForTimeout(2250);
      assert.deepEqual(await p.evaluate(()=>[getTotal(),D.accounts.length]),[42,1]);
      assert(!requests.some(r=>r.table==='accounts'&&r.method!=='GET'));
    });
    await scenario(b,'empty user and unavailable library',{data:{},noCharts:true},async({p,ready})=>{
      await ready();
      assert.deepEqual(await p.evaluate(()=>[D.settings.revenu,D.settings.goal,D.settings.budget,D.scoreBreakdown,dataLoad.state.accounts]),[null,null,null,null,'empty']);
      assert.equal(await p.textContent('#ringGoal'),'—');
      assert.equal(await p.textContent('#kpi-total'),'0 €');
    });
    const charts={noCharts:true};
    await scenario(b,'missing library, reload without financial reads',charts,async({p,ready,requests})=>{
      await ready();
      assert.equal(await p.evaluate(()=>!!D.scoreBreakdown&&!Object.keys(window.Chart||{}).length),true);
      charts.noCharts=false;
      await p.click('#evoChart + button.plot-state');
      await p.waitForFunction(()=>!!window.Chart&&!!window.Chart.getChart('evoChart'));
      assert.equal(requests.filter(r=>r.table==='accounts').length,1);
    });
    const partial=fixture();
    partial.accounts.push({id:9,name:'Indisponible',balance:'invalid',type:'livret'});
    partial.net_worth_history.push({...partial.net_worth_history.at(-1),id:33});
    partial.settings[0].revenu='invalide';
    await scenario(b,'invalid amounts, partial records and duplicate dates',{data:partial},async({p,ready})=>{
      await ready();
      assert.deepEqual(await p.evaluate(()=>[D.accounts.length,D.history.length,D.settings.revenu,D.scoreBreakdown,requireLogin()]),[3,5,null,null,false]);
      assert.equal(await p.textContent('#kpi-total'),'—');
      assert.equal(await p.locator('#loadStatus button').count(),3);
    });
    const one=fixture();
    one.net_worth_history=one.net_worth_history.slice(0,1);
    one.accounts[0].balance=-100;
    one.accounts[1].balance=12000000;
    await scenario(b,'single reading, large and negative balances',{data:one},async({p,ready})=>{
      await ready();
      assert.equal(await p.evaluate(()=>getTotal()),12001300);
      assert.equal(await p.textContent('#ind-rate'),'—');
      assert.equal(await p.evaluate(()=>charts.evoChart.data.datasets[0].pointRadius),3);
      assert.equal(await p.evaluate(()=>charts.donutChart.data.datasets[0].data.reduce((s,n)=>s+n,0)),12001400);
    });
    let precondition;
    const write=(table,method,data,params)=>{
      if(table==='transactions'&&method==='POST')return {data:{...data,id:98}};
      if(table==='accounts'&&method==='PATCH'){
        precondition=params.get('balance');
        return {status:406,data:{message:'Conflit simulé',code:'PGRST116'}};
      }
    };
    await scenario(b,'double click, conflicting balance, partial operation and persistent warning',{write},async({p,requests,ready})=>{
      await ready();
      await p.evaluate(()=>openModal('addTx'));
      await p.selectOption('#txAccount','1');
      await p.fill('#txDesc','Train');
      await p.fill('#txAmount','10');
      assert.equal(await p.inputValue('#txDesc'),'Train');
      assert.equal(await p.inputValue('#txAmount'),'10');
      await p.evaluate(()=>Promise.all([addTransaction(),addTransaction()]));
      assert.equal(precondition,'eq.4500');
      assert.equal(requests.filter(r=>r.table==='transactions'&&r.method==='POST').length,1);
      assert.equal(await p.evaluate(()=>D.accounts[0].balance),4500);
      assert.match(await p.textContent('#movementStatus'),/Solde à vérifier/);
      await p.reload();
      await ready();
      assert(await p.isVisible('#movementStatus'));
      await p.evaluate(()=>addTransaction());
      assert.equal(requests.filter(r=>r.table==='transactions'&&r.method==='POST').length,1);
    });
  }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)})
