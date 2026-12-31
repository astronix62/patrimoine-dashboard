const {chromium,webkit,devices}=require('playwright');
const {start,capture,sample}=require('./capital.cjs');
const {open,go}=require('./iphone-v2.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const data=sample();
const date=new Date();
data.transactions.forEach((t,i)=>{
  t.date=new Date(Date.UTC(date.getFullYear(),date.getMonth()-i%5,1)).toISOString().slice(0,10);
  t.amount=i%3===0?550:115;
});
data.net_worth_history=[16800,18100,18800,19500,18650,19050,20800,21100,21700,21250,22750,22750,24000,23400,25800,26900]
.map((total,i)=>{
  const month=new Date(Date.UTC(2025,i+(i>12?2:0),1)).toISOString().slice(0,7);
  return {revision:0,id:i+1,month_date:month+'-01',month_label:month,total,livret:7000,banque:total-12800,especes:0,
    account_values:{1:total-12800,2:7000,3:i===0?null:0,4:5800,5:0}};
});
const write=(table,method,_body,filters)=>{
  if(table==='revise_month'){
    const h=data.net_worth_history.find(x=>String(x.id)===_body.entry);
    assert.equal(h.revision,_body.expected);h.revision++;
    h.total=Number(_body.amount);
    Object.assign(h.account_values,_body.changes);
    return {data:true,status:200};
  }
  if(['accounts','net_worth_history'].includes(table)&&method==='PATCH'){
    assert(filters.has('user_id') && filters.has('id') && filters.has(table==='accounts'?'balance':'total'));
    return {data:{id:Number(filters.get('id').slice(3))},status:200};
  }
};
const engine=process.env.TEST_ENGINE==='webkit'?webkit:chromium;
(async()=>{
  const b=await engine.launch();
  try{
    const {p,context,requests,errors}=await start(b,{data,write});
    const reads=requests.filter(r=>r.method==='GET').length;
    await go(p,'analyse');
    await p.waitForSelector('#historyRows tr');
    assert.equal(await p.locator('#historyRows tr').count(),10);
    assert.deepEqual(await p.evaluate(()=>[charts.catChart.config.type,charts.distChart.data.labels.length,
      analyseStats.querySelector('strong').textContent===fmtDelta(computeIndicatorsFromHistory().variationMoyenne),
      allocationCenter.innerText.includes(fmt(32015)),!!charts.distChart.ctx]),['doughnut',15,true,true,true]);
    assert.match(await p.textContent('#allocationLegend'),/Fonds privé/);
    assert.match(await p.textContent('#allocationNote'),/220/);
    assert.match(await p.textContent('#variationNote'),/3 mois/);
    await capture(p,'07-analyse',{fullPage:true});
    const item=p.locator('#allocationLegend button').filter({hasText:'Fonds privé'});
    await item.click();
    assert.match(await p.textContent('#allocationCenter'),/Fonds privé/);
    await item.click();
    assert.match(await p.textContent('#allocationCenter'),/Total positif/);
    const fixed=await p.locator('#analyseStats .stat-card').nth(2).innerText();
    for(const [range,len] of [['1',1],['3',3],['6',4],['12',10],['all',15]]){
      await p.selectOption('#analysisRange',range);
      assert.equal(await p.evaluate(()=>charts.distChart.data.labels.length),len,range);
      assert.equal(await p.locator('#analyseStats .stat-card').nth(2).innerText(),fixed);
    }
    await p.selectOption('#analysisRange','custom');
    await p.evaluate(()=>{
      analysisFrom.value='2026-03';analysisTo.value='2026-04';analysisTo.dispatchEvent(new Event('input',{bubbles:true}));
    });
    assert.deepEqual(await p.evaluate(()=>charts.distChart.data.datasets[0].data),[-600]);
    assert.match(await p.textContent('#variationNote'),/3 mois/);
    await p.evaluate(()=>{analysisTo.value='2026-02';analysisTo.dispatchEvent(new Event('input',{bubbles:true}))});
    assert.match(await p.textContent('#historyRows'),/Vérifiez/);
    await p.selectOption('#analysisRange','all');
    assert.equal(requests.filter(r=>r.method==='GET').length,reads);
    await p.locator('.expense-tool').scrollIntoViewIfNeeded();
    await capture(p,'08-depense-avant');
    await p.fill('#expAmount','735');
    await p.fill('#expBudget','620');
    if(process.env.SHOTS && engine===chromium){
      await p.click('#expType');await p.waitForTimeout(300);
      await capture(p,'09-menu');await p.keyboard.press('Escape');
    }
    await p.focus('#expRecurrence');
    if(engine===chromium){
      await p.keyboard.press('Enter');
      await p.waitForSelector('#expRecurrence:open');
      await p.keyboard.press('ArrowDown');
      await p.keyboard.press('Enter');
      assert.equal(await p.evaluate(()=>expRecurrence.selectedIndex),1);
      assert(await p.evaluate(()=>document.activeElement===expRecurrence));
      await p.selectOption('#expRecurrence',{index:0});
      await p.click('#expRecurrence');
      await p.click('label[for=expAmount]');
      assert(!await p.evaluate(()=>expRecurrence.matches(':open')));
    }
    await p.click('.expense-tool-actions .btn-gold');
    await p.waitForSelector('.expense-verdict-badge');
    assert.match(await p.textContent('.expense-summary'),/735/);
    await p.locator('.expense-tool').scrollIntoViewIfNeeded();
    await capture(p,'10-depense-apres');
    await p.click('#expenseDetailToggle');
    await p.waitForSelector('#expenseDetailSection.expanded');
    await p.click('.expense-tool-actions .btn-ghost');
    assert(await p.isVisible('.expense-guide'));
    assert.equal(await p.inputValue('#expAmount'),'');
    await p.selectOption('#historyTrend','gap');
    assert.equal(await p.locator('#historyRows tr').count(),1);
    await p.selectOption('#historyTrend','');
    await p.click('#historyPages [data-step="1"]');
    assert.equal(await p.locator('#historyRows tr').count(),6);
    await p.selectOption('#historySort','old');
    await p.selectOption('#historyColumn','3');
    const cells=p.locator('#historyRows td:nth-child(5)');
    assert.equal(await cells.first().textContent(),'—');
    assert.match(await cells.nth(1).textContent(),/0/);
    await p.selectOption('#historyColumn','4');
    assert.match(await cells.first().textContent(),/5.800/);
    await p.fill('#historyQuery','2025-03');
    assert.equal(await p.locator('#historyRows tr').count(),1);
    await p.click('[data-edit="history"]');
    await p.waitForSelector('#modal-editHistorique.show');
    assert.equal(await p.inputValue('#editHistIdx'),'2');
    await p.fill('#editHistAccount3','5900');
    await p.fill('#editHistAccountFields [data-total]','18900');
    p.once('dialog',d=>d.accept());
    await p.click('#modal-editHistorique .btn-gold');
    await p.waitForSelector('#modal-editHistorique',{state:'hidden'});
    assert.deepEqual(await p.evaluate(()=>[D.history[2].total,D.history[2].accountValues[4]]),[18900,5900]);
    assert.equal(await p.locator('[data-edit="-history"]').count(),0);
    assert.equal(requests.filter(r=>r.method==='DELETE').length,0);
    const download=p.waitForEvent('download');
    await p.click('#historyLedger .btn-ghost');
    const csv=fs.readFileSync(await (await download).path(),'utf8');
    assert.match(csv,/HISTORIQUE.*2025-03.*18900/);
    assert.match(csv,/2026-06/);
    await p.fill('#historyQuery','');
    await p.evaluate(()=>{D.history[0].accountValues[91]=800;editHistoriqueRow(0)});
    await p.waitForSelector('#editHistAccountFields .expense-data-warning');
    await p.fill('#editHistAccountFields [data-total]','17000');
    let warned=false;
    p.once('dialog',d=>{warned=d.message().includes('17000');return d.dismiss()});
    await p.click('#modal-editHistorique .btn-gold');
    assert(warned);
    assert.equal(requests.filter(r=>r.table==='revise_month' && r.method==='POST').length,1);
    await p.keyboard.press('Escape');
    await p.waitForSelector('#modal-editHistorique',{state:'hidden'});
    await p.evaluate(()=>{D.settings.revenu=null;renderAnalyse()});
    assert.equal(await p.locator('#historyRows tr:nth-child(2) td:nth-child(4)').innerText(),'—');
    console.log('PASS périodes, intervalles, anneau, flux fixes, dépense, montant inconnu ou nul, édition et CSV');
    for(const [width,height] of [[1868,952],[1366,768],[1180,720],[965,700],[820,580],[1540,890]]){
      await p.setViewportSize({width,height});await p.waitForTimeout(140);
      const failures=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('#page-analyse :is(.panel,.expense-tool-form,.expense-guide,.stat-card,.ledger-table)')]
        .filter(el=>el.clientWidth && el.scrollWidth-el.clientWidth>2).map(el=>[el.className,el.scrollWidth-el.clientWidth]));
      assert.deepEqual(failures,[],width+' '+JSON.stringify(failures));
    }
    await go(p,'overview');
    await p.click('#scoreMini');
    await p.waitForSelector('#diagnostic .factor');
    if(process.env.SHOTS)await p.waitForFunction(()=>!document.querySelector('.toast'));
    await capture(p,'11-sante');
    await p.keyboard.press('Escape');
    await go(p,'parametres');
    if(await p.isVisible('#tab-apparence'))await p.click('#tab-apparence');
    else await p.selectOption('#settingsCategory','apparence');
    await p.check('[name=theme][value=ivory]');
    await go(p,'analyse');
    await capture(p,'12-ivoire',{fullPage:true});
    await go(p,'comptes');
    await capture(p,'13-temple-ivoire');
    await p.click('.pillar[data-account="1"]');
    await p.click('#accountDetailEdit');
    await p.fill('#editAccBalance','25000');
    await p.click('#modal-editAccount .btn-gold');
    await p.waitForSelector('#modal-editAccount',{state:'hidden'});
    assert.equal(await p.getAttribute('.pillar.gold','data-account'),'1');
    assert.equal(requests.filter(r=>r.table==='accounts' && r.method==='PATCH').length,1);
    await p.evaluate(()=>{D.accounts=[];D.history=[];D.transactions=[];showPage('analyse')});
    assert.match(await p.textContent('#historyRows'),/Aucun relevé/);
    assert.equal(await p.locator('#allocationLegend button').count(),0);
    assert(await p.evaluate(()=>!charts.catChart && !charts.distChart));
    await p.evaluate(()=>{dataLoad.state.history='error';renderAnalyse()});
    assert.match(await p.textContent('#historyRows'),/indisponibles/);
    assert.deepEqual(errors,[]);
    await context.close();
    const fallback=await start(b,{unavailable:['analysis.css','capital.css']});
    await go(fallback.p,'comptes');
    assert(await fallback.p.isVisible('#accountsList'));
    assert(!await fallback.p.isVisible('#capitalDesk'));
    await go(fallback.p,'analyse');
    assert(await fallback.p.isVisible('#analyseTable'));
    assert(!await fallback.p.isVisible('#historyLedger'));
    assert.deepEqual(fallback.errors,[]);
    await fallback.context.close();
    const mobile=await open(b,devices['iPhone 12']);
    assert(await mobile.page.locator('html.iphone-v2.is-iphone').count());
    for(const route of ['overview','comptes','analyse']){
      await go(mobile.page,route);
      assert.equal(await mobile.page.locator('#capitalDesk:visible,.analysis-desk:visible').count(),0);
      assert(await mobile.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await capture(mobile.page,'14-iphone-'+route);
    }
    assert.deepEqual(mobile.errors,[]);
    await mobile.context.close();
    console.log('PASS redimensionnement, détail santé, thème, reclassement après sauvegarde, vide, indisponible et iPhone 12');
  }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)});
