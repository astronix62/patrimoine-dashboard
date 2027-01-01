const assert=require('node:assert/strict'),{chromium}=require('playwright');
const {start,capture}=require('./capital.cjs'),isolated=require('./isolated.cjs');
const paris=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit'});
const now=paris.format(new Date()),year=Number(now.slice(0,4))-1,old=(year-1)+'-07-21';
isolated(async({a,b,A,B,db,at,tables,connect})=>{
 const browser=await chromium.launch();
 try{
  await at(now+'-01T10:00Z');
  const data={};
  const dump=async()=>JSON.parse((await a.one('select portable_data() raw')).raw);
  const refresh=async()=>{
   const raw=await dump();
   for(const name of tables)data[name]=raw[name]||[];
   data.history_versions=(raw.history_versions||[]).reverse();
  };
  await refresh();
  let fail=false;
  const calls=[];
  const write=async(table,method,o)=>{
   calls.push(table);
   if(fail)return {status:403,data:{code:'42501'}};
   let result;
   if(table==='ensure_current_month')result=await a.one('select ensure_current_month() ok');
   else if(table==='revise_month')result=await a.one('select revise_month($1,$2,$3,$4,$5,$6,$7) ok',o.entry,o.expected,o.period_start,o.amount,JSON.stringify(o.changes),o.certified,o.restore);
   else throw Error(table);
   await refresh();
   return {data:result.ok,status:200};
  };
  const make=()=>start(browser,{data,write},{timezoneId:'America/Los_Angeles'});
  const {p,errors,login}=await make();
  await p.waitForFunction(()=>D.history.length===2&&!dataLoad.busy());
  assert.deepEqual(calls,['ensure_current_month']);
  const initial=await dump();
  assert.equal(initial.net_worth_history[1].month_date,now+'-01');
  assert.equal(initial.net_worth_history[1].total,110);
  assert.equal(initial.net_worth_history[1].phase,'open');
  assert.equal(await p.locator('#modal-evolutionReminder.show').count(),0);
  assert.equal(await p.evaluate(()=>D.history[0].m),'juil. '+(year-1));
  assert.deepEqual(await p.evaluate(()=>['2024-02-29T22:59Z','2024-02-29T23:00Z','2024-03-31T22:00Z','2024-10-31T23:00Z','2024-12-31T23:00Z'].map(t=>integrity.period(new Date(t)))),
   ['2024-02','2024-03','2024-04','2024-11','2025-01']);
  const anon=await connect();await anon('set role anon');
  await assert.rejects(anon('select ensure_current_month()'),{code:'42501'});
  assert.equal((await b.one('select ensure_current_month() ok')).ok,null);
  await assert.rejects(b('select ensure_current_month($1)',A));
  assert.equal((await b('select * from automation_events')).length,0);
  await a('select ensure_current_month()');await db('select coffre.daily()');
  assert.deepEqual((await dump()).net_worth_history,initial.net_worth_history);
  await p.evaluate(()=>showPage('evolution'));
  const opened=await p.evaluate(()=>{
    const t=performance.now();openModal('addHistorique');histMois.getBoundingClientRect();return Math.round(performance.now()-t);
  });
  const labels=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
  assert.equal(await p.evaluate(()=>moisLabelToDate('Jui 26')),null);
  const accept=()=>p.once('dialog',d=>d.accept());
  const save=async(m,total,values=[],complete=false)=>p.evaluate(async({m,total,values,complete})=>{
    if(m){
     openModal('addHistorique');histMois.value=m;
    }else editHistoriqueRow(D.history.findIndex(h=>h.month_date.endsWith('-06-01')));
    const box=m?histAccountFields:editHistAccountFields;
    box.querySelector('[data-total]').value=total;
    if(m&&values.length)box.querySelector('summary').click();
    values.forEach((v,i)=>document.getElementById((m?'hist':'editHist')+'Account'+i).value=v);
    box.querySelector('[data-cert]').checked=complete;
    await (m?addHistorique():saveEditHistorique());
  },{m,total,values,complete});
  for(let i=1;i<=12;i++){
   const k=year+'-'+String(i).padStart(2,'0');
   const total=i===2?0:i===4?-2:i*10;
   accept();
   await save(labels[i-1]+' '+year,String(total),i===7?[22,48]:i===8?[0]:[],i===7);
   const h=(await dump()).net_worth_history[i];
   assert.equal(h.month_date,k+'-01');assert.equal(h.total,total);
   if(i===7)assert(h.complete);
   else if(i===8)assert.deepEqual(h.account_values,{1:'0'});
   else {assert.equal(h.livret,null);assert.deepEqual(h.account_values,{});}
  }
  const download=p.waitForEvent('download');
  await p.evaluate(()=>exportCSV());
  const csv=require('node:fs').readFileSync(await (await download).path(),'utf8');
  for(let i=1;i<=12;i++){
   const k=year+'-'+String(i).padStart(2,'0'),amount=i===2?0:i===4?-2:i*10;
   assert(csv.includes('"HISTORIQUE";"'+k+'";"'+amount+'"'));
  }
  assert(!csv.includes('"SOLDE";"'+year+'-06-01"'));
  const previous=await dump(),july=previous.net_worth_history[7],date=year+'-06-01';
  assert.deepEqual(previous.accounts,initial.accounts);
  const n=calls.length;
  await save('juin '+year,'33');await p.evaluate(()=>closeModal('addHistorique'));
  await save(null,'60.00');
  p.once('dialog',d=>d.dismiss());await save(null,'61');
  assert.equal(calls.length,n);
  fail=true;accept();await save(null,'65');fail=false;
  assert.deepEqual(await dump(),previous);
  assert(await p.isVisible('#modal-editHistorique'));
  const second=await make();
  accept();await save(null,'63',['30','33'],true);
  const updated=await dump(),june=updated.net_worth_history[6];
  assert.equal(june.total,63);assert.equal(june.revision,2);assert(june.complete);
  assert.deepEqual(updated.net_worth_history[7],july);
  await second.p.evaluate(()=>dataLoad.load(['history']));
  const read=page=>page.evaluate(k=>D.history.find(h=>h.month_date===k)?.total,date);
  assert.equal(await read(second.p),63);
  await second.context.close();
  await p.reload();
  await p.waitForFunction(()=>currentUserId && !dataLoad.busy() && D.history.length===14);
  assert.equal(await read(p),63);
  await p.evaluate(()=>logoutCurrentUser());await p.waitForSelector('#authModal.show');await login();
  await p.waitForFunction(()=>currentUserId&&!dataLoad.busy()&&D.history.length===14);
  assert.equal(await read(p),63);
  await a("select revise_month($1,2,$2,null,'{}',false,1)",String(june.id),date);
  const final=await dump();
  assert.equal(final.net_worth_history[6].total,60);
  assert.equal(final.history_versions.length,2);
  assert.deepEqual(final.net_worth_history[7],july);
  assert.deepEqual(final.accounts,initial.accounts);
  // Profil sans aucune ligne. La vérification du schéma ne crée pas de compte.
  const empty={};
  const fresh=await start(browser,{data:empty,write:async(table,method,o)=>{
    assert.equal(table,'revise_month');
    const result=await b.one('select revise_month($1,$2,$3,$4,$5,$6,$7) ok',o.entry,o.expected,o.period_start,o.amount,JSON.stringify(o.changes),o.certified,o.restore);
    empty.net_worth_history=JSON.parse((await b.one('select portable_data() raw')).raw).net_worth_history;
    return {data:result.ok,status:200};
  }});
  await fresh.p.evaluate(k=>{showPage('evolution');openModal('addHistorique');histMois.value=k;histAccountFields.querySelector('[data-total]').value='12.75'},year+'-09');
  fresh.p.once('dialog',d=>d.accept());
  await fresh.p.evaluate(()=>addHistorique());
  assert.equal(empty.net_worth_history.length,1);
  assert.equal(empty.net_worth_history[0].total,12.75);
  assert.deepEqual(empty.net_worth_history[0].account_values,{});
  assert.equal((await b('select * from accounts')).length,0);
  assert.deepEqual(fresh.errors,[]);
  await fresh.context.close();

  // Serveur momentanément en échec. Pas de repli local ni de nouvelle tentative en boucle.
  data.net_worth_history=final.net_worth_history.filter(r=>!r.month_date.startsWith(now));
  fail=true;
  const count=calls.length;
  const again=await make();
  await again.p.waitForFunction(()=>document.body.textContent.includes('Ouverture du mois non confirmée'));
  assert.equal(calls.length,count+1);
  fail=false;
  await again.p.evaluate(()=>integrity.events());
  await again.p.waitForFunction(()=>D.history.length===14);
  assert.equal(calls.length,count+2);
  assert.deepEqual((await dump()).net_worth_history,final.net_worth_history);
  assert.deepEqual(again.errors,[]);
  await again.context.close();
  await p.evaluate(()=>{showPage('evolution');openModal('addHistorique')});
  assert(!await p.isVisible('#histAccount0'));
  await capture(p,'Ajout-mois');
  await p.click('#histAccountFields summary');
  assert(await p.isVisible('#histAccount0'));
  await capture(p,'Ajout-detail');
  assert.deepEqual(errors,[]);
  console.log('PASS 12 mois, Paris, ajout automatique, total seul, zéro, négatif, détails, annulation, refus, 2 sessions, actualisation, reconnexion, versions. Formulaire ms',opened);
 }finally{await browser.close()}
},false,async({db,A})=>{
 await db("insert into accounts(user_id,name,type,balance) values($1,'Courant','banque',10),($1,'Épargne','livret',100)",A);
 await db("insert into net_worth_history(user_id,month_date,month_label,total,banque) values($1,$2,'Jui 25',73,73)",A,old);
}).catch(err=>{console.error(err);process.exitCode=1});
