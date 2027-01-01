// Le SDK utilise son routage habituel, les écritures RPC sont exécutées sur PostgreSQL jetable.
const {chromium,webkit,devices}=require('playwright');
const {start,capture}=require('./capital.cjs');
const {go}=require('./iphone-v2.cjs');
const isolated=require('./isolated.cjs');
const fs=require('node:fs'),assert=require('node:assert/strict');
isolated(async({a,db,at,tables,A})=>{
 const month=i=>new Date(Date.UTC(new Date().getFullYear(),new Date().getMonth()+i,1)).toISOString().slice(0,10);
 await at(month(-10)+'T12:00Z');
 await a(`insert into accounts(id,user_id,name,balance,type) overriding system value values (1,auth.uid(),'Courant',850,'banque'),
 (2,auth.uid(),'Réserve',2500,'livret'),(3,auth.uid(),'Voyage',520,'livret'),(4,auth.uid(),'Espèces',92,'especes');
 insert into settings(user_id,goal,budget,revenu,currency) values(auth.uid(),12000,1150,2100,'EUR');
 insert into profiles(id,charges,situation,horizon) values(auth.uid(),490,'salarie','moyen')`);
 await db("insert into transactions(user_id,account_id,account_name,date,description,amount,type) values($1,3,'Voyage','2024-01-03','Voyage',10,'income')",A);
 for(let i=-9;i<=0;i++){
   if(i===-5)continue;
   await at(month(i)+'T12:00Z');
   await a("update accounts set balance=$1 where id=1",1300+60*i+(i%3)*130);
   if(i===-4){
     await a("update accounts set balance=0 where id=3");
     await a("select archive_account('3',true)");
   }
   await db('select coffre.daily()');
 }
 const data={};
 async function refresh(){
   const raw=JSON.parse((await a.one('select portable_data() raw')).raw);
   for(const t of tables)data[t]=raw[t]||[];
   data.automation_events=await a("select task,attempted,succeeded,outcome,to_char(period,'YYYY-MM-DD') period from automation_events order by attempted desc");
   data.history_versions=(raw.history_versions||[]).reverse();
 }
 await refresh();
 const write=async(table,method,o)=>{
   if(table==='portable_data')return {data:(await a.one('select portable_data() raw')).raw,status:200};
   if(table==='revise_month'){
     assert.equal(o.entry,'1');
     await a('select revise_month($1,$2,$3,$4,$5,$6,$7)',o.entry,o.expected,o.period_start,o.amount,JSON.stringify(o.changes),o.certified,o.restore);
   }else if(table==='archive_account')await a('select archive_account($1,$2)',o.entry,o.archive);
   else throw Error('Unexpected request');
   await refresh();
   return {data:true,status:200};
 };
 for(const mobile of (process.env.MOBILE?[true]:[false,true])){
   const b=await (mobile?webkit:chromium).launch();
   try{
    const {p,errors,requests}=await start(b,{data,write,iphone:mobile},mobile?devices['iPhone 12']:{viewport:{width:1868,height:952}});
    const screen=async name=>{
     await p.waitForTimeout(170);
     const bad=await p.evaluate(()=>[...document.querySelectorAll('html,.modal-overlay.show .modal,.page.active .panel,.settings-section:not([hidden]),.diagnostic-history')]
       .filter(x=>x.offsetWidth&&x.scrollWidth>x.clientWidth+2).map(x=>x.id||x.className));
     assert.deepEqual(bad,[],name);
     await capture(p,(mobile?'iPhone-':'')+name);
    };
    if(mobile)assert(await p.locator('html.iphone-v2.is-iphone').count());
    const before=requests.length;
    await go(p,'evolution');
    await p.waitForFunction(()=>charts.evoDetailChart?.width);
    assert.deepEqual(await p.evaluate(()=>[D.accounts.length,D.archivedAccounts.length,D.history[1].accountValues,
      charts.evoDetailChart.data.datasets.some(d=>d.label.includes('archivé')),charts.evoDetailChart.data.datasets.some(d=>d.label.includes('91')),
      charts.evoDetailChart.data.datasets.every(d=>!d.spanGaps),historyAccountValuesForRow({banque:100,livret:99})]),[3,1,null,true,true,true,null]);
    await screen('01-Evolution');
    await p.evaluate(()=>openHealthDashboard());
    await p.waitForSelector('.history-point');
    assert.equal(await p.locator('.history-point').count(),9);
    assert.equal(await p.locator('.history-plot polyline').count(),2);
    assert.equal(await p.locator('.history-gap').count(),1);
    if(mobile)await p.locator('.history-plot').scrollIntoViewIfNeeded();
    const height=await p.locator('.diagnostic-history').evaluate(n=>n.offsetHeight);
    if(!mobile)assert.equal(height,214);
    await screen('02-Sante');
    await p.evaluate(()=>{window.keep=D.scoreHistory;D.scoreHistory=D.scoreHistory.slice(-1);renderHealthDashboard()});
    assert.equal(await p.locator('.history-point').count(),1);
    assert.equal(await p.locator('.history-plot polyline').count(),0);
    await p.evaluate(()=>{
      D.scoreHistory=window.keep;closeModal('health');
      localStorage.setItem(historyAccountValuesStorageKey(),JSON.stringify({[D.history[1].month_date]:{1:120,2:0,3:50,97:51}}));
      return dataLoad.load(['history']);
    });
    await p.evaluate(()=>editHistoriqueRow(1));
    await p.click('[data-clues] summary');
    await p.fill('#editHistAccountFields [data-total]','221');
    await p.click('[data-preview]');
    assert.deepEqual(await p.evaluate(()=>[D.history[1].accountValues,editHistAccount0.value,editHistAccount1.value,
      document.querySelector('#editHistAccountFields [data-cert]').checked]),[null,'120','0',false]);
    await p.fill('#editHistAccount0','101.50');
    await p.click('[data-preview]');
    assert.equal(await p.inputValue('#editHistAccount0'),'101.50');
    assert((await p.textContent('[data-clues]')).includes('97'));
    if(mobile)await p.locator('[data-preview]').evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));
    await screen('07-Copie-locale');
    await p.evaluate(()=>{closeModal('editHistorique');editHistoriqueRow(0)});
    await screen('03-Correction');
    await p.click('#modal-editHistorique .btn-gold');
    assert.equal(requests.filter(r=>r.table==='revise_month').length,0);
    if(!mobile){
      await p.fill('#editHistAccount0','13.08');
      const confirm=()=>p.once('dialog',d=>d.accept());
      confirm();await p.click('#modal-editHistorique .btn-gold');
      await p.waitForFunction(()=>D.history[0].accountValues[1]===13.08&&!dataLoad.busy());
      assert.equal(await p.evaluate(()=>D.history[0].total),220);
      await p.evaluate(()=>editHistoriqueRow(0));
      await p.click('[data-versions] summary');
      confirm();await p.click('[data-versions] button');
      await p.waitForFunction(()=>D.history[0].accountValues[1]===null&&!dataLoad.busy());
      assert.deepEqual(data.net_worth_history[0].account_values,{1:null,91:"1.20"});
      await go(p,'comptes');
      await p.waitForSelector('.toast',{state:'hidden'});
      await p.locator('#archivedAccounts button').evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));
      if(mobile){
        await p.waitForTimeout(330);
        const metrics=await p.evaluate(()=>{
          const r=document.querySelector('#archivedAccounts button').getBoundingClientRect();
          return [r.bottom,document.getElementById('ipTabbar').getBoundingClientRect().top,window.scrollY,document.body.scrollHeight];
        });
        assert(metrics[0]<=metrics[1],JSON.stringify(metrics));
      }
      await screen('04-Archives');
      confirm();await p.click('#archivedAccounts button');
      await p.waitForFunction(()=>D.accounts.length===4&&!dataLoad.busy());
      confirm();await p.evaluate(()=>deleteAccount(D.accounts.findIndex(a=>a.id===3)));
      await p.waitForFunction(()=>D.accounts.length===3&&!dataLoad.busy());
    }else{
      await p.evaluate(()=>closeModal('editHistorique'));
      await go(p,'comptes');
      await p.waitForSelector('.toast',{state:'hidden'});
      await p.locator('#archivedAccounts button').evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));
      if(mobile){
        await p.waitForTimeout(330);
        const metrics=await p.evaluate(()=>{
          const r=document.querySelector('#archivedAccounts button').getBoundingClientRect();
          return [r.bottom,document.getElementById('ipTabbar').getBoundingClientRect().top,window.scrollY,document.body.scrollHeight];
        });
        assert(metrics[0]<=metrics[1],JSON.stringify(metrics));
      }
      await screen('04-Archives');
    }
    await go(p,'parametres');
    const tab=async id=>await p.isVisible('#tab-'+id)?p.click('#tab-'+id):p.selectOption('#settingsCategory',id);
    await tab('automation');
    await p.waitForSelector('#automationLog article');
    await screen('05-Automatismes');
    await tab('donnees');
    if(!mobile){
      const download=p.waitForEvent('download',{timeout:6000});
      await p.click('#portableExport');
      const path=await (await download).path();
      const text=fs.readFileSync(path,'utf8');
      assert(!text.includes('access_token'));
      await p.setInputFiles('#portableImport',path);
      await p.waitForFunction(()=>document.querySelector('#portableStatus').textContent.includes('0 conflits'));
      await screen('06-Export');
    }
    assert.equal(requests.slice(before).filter(r=>r.table==='score_history').length,0);
    await p.evaluate(()=>logoutCurrentUser());
    await p.waitForFunction(()=>!currentUserId);
    assert.deepEqual(await p.evaluate(()=>[D.archivedAccounts.length,automationLog.textContent,portableStatus.textContent,integrity.enabled()]),[0,'','',false]);
    assert.deepEqual(errors,[]);
    console.log('PASS',mobile?'iPhone WebKit':'desktop Chromium','diagnostic height',height,'initial',before,'calls',requests.length);
   }finally{await b.close()}
 }
}).catch(e=>{console.error(e);process.exitCode=1});
