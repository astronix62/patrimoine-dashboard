// Les requêtes d’identité et de données sont toutes interceptées par openSession.
const {chromium,webkit,devices}=require('playwright');
const {start}=require('./capital.cjs');
const {fixture}=require('./session.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 for(const mobile of [false,true]){
  const b=await (mobile?webkit:chromium).launch();
  try{
   const data=fixture(),writes=[];
   for(const h of data.net_worth_history)delete h.account_values;
   data.net_worth_history[0].month_date='2026-01-21';
   delete data.objectives[0].account_id;
   const write=(table,method,row)=>{
     writes.push({table,method});
     if(table==='net_worth_history'&&method==='POST'){
       const result={id:99,...row};
       data.net_worth_history.push(result);
       return {data:result,status:201};
     }
     return {data:{code:'PGRST205'},status:404};
   };
   const {p,errors,requests}=await start(b,{data,write,iphone:mobile},mobile?devices['iPhone 12']:{});
   await p.evaluate(async()=>{
    localStorage.setItem(historyAccountValuesStorageKey(),JSON.stringify({'2026-01-21':{1:3000,2:7000}}));
    localStorage.setItem('patrimoine_history_account_values_other',JSON.stringify({'2026-06-02':{9:123}}));
    localStorage.setItem(scoreHistoryStorageKey(),JSON.stringify([{month:'2026-01-15',score:40}]));
    await dataLoad.load(['history','scores']);
    showPage('evolution');
    editHistoriqueRow(0);
   });
   assert(await p.isDisabled('#modal-editHistorique .btn-gold'));
   assert.equal(await p.locator('[data-clues]').count(),1);
   await p.evaluate(()=>{closeModal('editHistorique');openModal('addHistorique')});
   const add=label=>p.evaluate(async m=>{
     histMois.value=m;
     for(const [i,n] of ['100.50','50','0'].entries())document.getElementById('histAccount'+i).value=n;
     histAccountFields.querySelector('[data-total]').value='150.50';
     histAccountFields.querySelector('[data-cert]').checked=true;
     await addHistorique();
   },label);
   await add('Jan 26');
   assert.equal(writes.length,0);
   p.once('dialog',d=>d.dismiss());
   await add('Juin 26');
   assert.equal(writes.length,0);
   p.once('dialog',d=>d.accept());
   await add('Juin 26');
   assert.deepEqual(writes,[{table:'net_worth_history',method:'POST'}]);
   assert.equal(data.net_worth_history.at(-1).banque,'100.5');
   assert.equal(data.net_worth_history.at(-1).livret,'50');
   assert.deepEqual(await p.evaluate(()=>readHistoryAccountValues()['2026-01-21']),{1:3000,2:7000});
   await p.evaluate(async()=>{showPage('parametres');await integrity.events()});
   assert.match(await p.textContent('#automationLog'),/non configuré/);
   assert.equal(await p.locator('#automationLog article').count(),3);
   if(!mobile&&process.env.SHOTS){
     await p.click('#tab-automation');
     await p.waitForSelector('#automationLog article');
     await p.waitForSelector('#toastContainer .toast',{state:'detached'});
     await p.screenshot({path:process.env.SHOTS+'/Automatismes-sans-migration.png'});
   }
   const get=p.waitForEvent('download');
   await p.evaluate(()=>portableExport.click());
   const file=JSON.parse(fs.readFileSync(await (await get).path(),'utf8'));
   const v=JSON.parse(file.payload);
   assert.equal(v.format,'patrimoine-local/1');
   assert.equal(v.history['2026-06-01'][1],100.5);
   assert(!v.history['2026-06-02']);
   assert.equal(v.scores[0].score,40);
   assert.equal(file.sha256,require('node:crypto').createHash('sha256').update(file.payload).digest('hex'));
   assert(!requests.some(r=>['revise_month','archive_account','portable_data','automation_events'].includes(r.table)));
   assert.deepEqual(errors,[]);
   console.log('PASS',mobile?'WebKit iPhone':'Chromium','schéma initial, refus du remplacement, ajout confirmé, copie locale isolée, aucun RPC absent');
  }finally{await b.close()}
 }
})().catch(err=>{console.error(err);process.exitCode=1});
