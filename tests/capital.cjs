const {chromium,webkit}=require('playwright');
const {openSession,fixture}=require('./session.cjs');
const assert=require('node:assert/strict');
const shots=process.env.SHOTS;
const sample=()=>{
  const data=fixture();
  data.accounts.push({id:4,name:'Titres',balance:17280,type:'invest'},{id:5,name:'Espèces',balance:265,type:'especes'},
    {id:6,name:'Voyage',balance:1070,type:'livret'},{id:7,name:'Découvert',balance:-220,type:'banque'},{id:8,name:'Projet',balance:0,type:'fonds'});
  data.net_worth_history.forEach((h,i)=>h.account_values={1:4000+i*100});
  data.transactions=Array.from({length:27},(_,i)=>({...data.transactions[0],id:100+i,description:i%2?'Courses':'Transport',category:i%2?'Achats':'Trajet',type:i%3===0?'income':'expense',account_id:i%4?1:4}));
  return data;
};
async function capture(p,name,opts={}){
  if(shots)await p.screenshot({path:shots+'/'+name+'.png',scale:'css',...opts});
}
async function start(b,options={},device={}){
  const app=await openSession(b,{data:sample(),...options},{viewport:{width:1540,height:890},...device});
  const {p,login,user}=app;
  p.setDefaultTimeout(18000);
  await p.evaluate(id=>localStorage.setItem('patrimoine_evolution_monthly_reminder_'+id,JSON.stringify({lastShownMonth:localTodayStr().slice(0,7)})),user.id);
  await login();
  await p.waitForFunction(()=>currentUserId && !dataLoad.busy() && !document.querySelector('.app').inert && !document.querySelector('#authModal.show'));
  return app;
}
module.exports={start,capture,sample};
if(require.main===module)(async()=>{
  const b=await (process.env.TEST_ENGINE==='webkit'?webkit:chromium).launch();
  try{
    const {p,errors,requests,context}=await start(b);
    const reads=requests.filter(r=>r.method==='GET').length;
    const time=await p.evaluate(()=>{
      const begin=performance.now();
      showPage('comptes');
      return {elapsed:performance.now()-begin,height:document.querySelector('#templeScene').getBoundingClientRect().height};
    });
    console.log('Initialisation',time,'erreurs',errors.map(e=>e.split(' ')[0]));
    await p.waitForSelector('.pillar');
    assert.equal(await p.locator('.pillar').count(),5);
    assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('.pillar')].map(b=>+b.dataset.account)),[5,3,1,2,4]);
    await capture(p,'01-temple');
    for(const order of ['desc','center','asc']){
      await p.selectOption('#templeOrder',order);
      if(order!=='asc')await capture(p,'02-'+order);
      assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('.pillar')].map(b=>+b.dataset.account)),
        order==='desc'?[4,2,1,3,5]:order==='center'?[3,2,4,1,5]:[5,3,1,2,4]);
    }
    await p.focus('.pillar[data-account="1"]');
    await p.keyboard.press('Enter');
    await p.waitForSelector('#modal-accountDetail.show');
    assert.match(await p.textContent('#accountDetailBody'),/\+100/);
    await capture(p,'03-detail');
    await p.click('#accountDetailTx');
    await p.waitForSelector('#modal-accountDetail',{state:'hidden'});
    assert.equal(await p.inputValue('#txByAccount'),'1');
    assert.equal(await p.locator('#ledgerTxRows tr').count(),12);
    await p.locator('#ledgerTx').scrollIntoViewIfNeeded();
    await capture(p,'04-transactions');
    await p.click('#txPages [data-step="1"]');
    await p.click('#ledgerTxRows button[data-edit=transaction] >> nth=0');
    await p.waitForSelector('#modal-editTx.show');
    assert.equal(await p.evaluate(()=>D.transactions[+editTxIdx.value].account_id),1);
    await p.keyboard.press('Escape');
    await p.waitForSelector('#modal-editTx',{state:'hidden'});
    await p.fill('#txQuery','Courses');
    assert(!/Transport/.test(await p.textContent('#ledgerTxRows')));
    await p.selectOption('#txByCategory','Trajet');
    assert.match(await p.textContent('#ledgerTxRows'),/Aucun résultat/);
    await p.click('[data-tx-tab=recent]');
    assert.equal(await p.locator('#ledgerTxRows tr').count(),6);
    await p.locator('#ledgerAccounts').scrollIntoViewIfNeeded();
    await capture(p,'05-comptes');
    await p.click('#accountRows tr[data-row="3"] td:nth-child(2)');
    assert.match(await p.textContent('#accountDetailBody'),/Indisponible/);
    await p.click('#accountDetailEdit');
    assert.equal(await p.inputValue('#editAccName'),'Fonds');
    await p.keyboard.press('Escape');
    await p.waitForSelector('#modal-editAccount',{state:'hidden'});
    await p.fill('#accountQuery','decouvert');
    assert.equal(await p.locator('#accountRows tr').count(),1);
    await p.fill('#accountQuery','');
    await p.selectOption('#accountType','fonds');
    assert.equal(await p.locator('#accountRows tr').count(),2);
    await p.selectOption('#accountType','');
    await p.evaluate(()=>window.scrollTo(0,0));
    const cases=await p.evaluate(()=>{
      const saved=D.accounts;
      const cases=[];
      for(let n=0;n<=6;n++){
        D.accounts=saved.slice(0,n).map((a,i)=>({...a,balance:i===0?1000000:1}));
        renderComptes();
        const nodes=[...document.querySelectorAll('.pillar')];
        cases.push(nodes.map(node=>node.className.split(' ')[1]));
      }
      D.accounts=saved.slice(0,2);renderComptes();window.originalAccounts=saved;
      return cases;
    });
    assert.deepEqual(cases,[[],['gold'],['silver','gold'],['bronze','silver','gold'],['bronze','stone','silver','gold'],...Array(2).fill(['bronze','stone','stone','silver','gold'])]);
    await capture(p,'06-deux-piliers');
    await p.evaluate(()=>{
      D.accounts=Array.from({length:48},(_,i)=>({...originalAccounts[0],id:100+i,balance:i===47?1234567890.12:i-15,name:'Compte sans espaces '+'x'.repeat(90)}));
      renderComptes();
    });
    assert.equal(await p.locator('#accountRows tr').count(),12);
    await p.click('#accountPages [data-step="1"]');
    assert.equal(await p.locator('#accountRows tr').first().getAttribute('data-row'),'135');
    for(const [width,height] of [[1868,952],[1366,768],[1024,600],[820,550]]){
      await p.setViewportSize({width,height});
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 && [...document.querySelectorAll('#capitalDesk .panel')].every(e=>e.scrollWidth<=e.clientWidth+1)),width+' déborde');
    }
    await p.evaluate(()=>{D.accounts[19].balance=9999999999;renderComptes()});
    assert.equal(await p.getAttribute('.pillar.gold','data-account'),'119');
    assert.equal(requests.filter(r=>r.method==='GET').length,reads);
    assert.deepEqual(errors,[]);
    await p.evaluate(()=>logoutCurrentUser());
    assert.equal(await p.locator('.pillar').count(),0);
    await context.close();
    const no=await start(b,{noCharts:true},{reducedMotion:'no-preference'});
    const performance=await no.p.evaluate(async()=>{
      const render=temple.render;
      let budget;
      temple.render=(...args)=>{
        const result=render(...args);
        budget=result.buildMs;
        return result;
      };
      showPage('comptes');
      if(!document.querySelector('.shaft').getAnimations().length){
        if(!(budget>100) || !document.querySelector('.shaft').clientHeight || !document.querySelector('.pillar-amount').innerText)
          throw Error('Piliers absents ou sans mouvement malgré un rendu rapide');
        return {direct:true,budget};
      }
      const times=[];
      while(document.querySelector('.shaft').getAnimations().length && times.length<140){
        times.push(await new Promise(requestAnimationFrame));
      }
      return [times.length,Math.round(times.at(-1)-times[0])];
    });
    if(performance.direct)console.log('Affichage direct sans Chart.js (ms)',Math.round(performance.budget));
    else{
      assert(performance[0]>2 && performance[1]>0);
      console.log('Animation sans Chart.js (images, ms, fps)',...performance,Math.round((performance[0]-1)*1000/performance[1]));
    }
    assert.equal(await no.p.locator('.pillar').count(),5);
    await no.p.evaluate(()=>{window.temple.render=()=>{throw Error()};renderComptes()});
    assert.equal(await no.p.locator('#accountRows tr').count(),8);
    assert.deepEqual(no.errors,[]);
    await no.context.close();
    console.log('PASS classement, détails, filtrage, pagination, erreurs et indépendance');
  }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)});
