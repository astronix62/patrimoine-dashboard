// Run against a local server on port 8000. Supabase is mocked; no real account/data writes.
// PLAYWRIGHT_BROWSERS_PATH=/tmp/pw-browsers node tests/iphone-v2.cjs
const { chromium, webkit, devices } = require('playwright');
const assert = require('node:assert/strict');
const origin = process.env.TEST_ORIGIN || 'http://127.0.0.1:8000';
const mock = `
  const testUser = { id: 'test-user', email: 'alice@example.com', user_metadata: {} };
  let testSession = { user: testUser };
  function query(single = false) {
    return new Proxy(function(){}, {
      get: (_, key) => key === 'then' ? resolve => Promise.resolve({data:single ? null : [],error:null}).then(resolve)
        : () => query(key === 'single' || key === 'maybeSingle'),
      apply: () => query(single)
    });
  }
  window.supabase = { createClient: () => ({ from: () => query(), rpc: async()=>({data:[],error:null}), auth: {
    getSession: async()=>({data:{session:testSession}}), onAuthStateChange: ()=>{},
    signOut: async()=>{testSession=null;return {}}, updateUser: async()=>({data:{user:testUser}})
  }}) };
`;
const seed = () => {
  evolutionMonthlyReminderPending = false;
  D.accounts = [
    {id:1,name:'Compte courant',type:'banque',balance:4000,icon:'🏦',bank:'Banque'},
    {id:2,name:'Épargne',type:'livret',balance:8000,icon:'💰',bank:'Banque'}
  ];
  D.history = [
    {id:11,m:'Jan 26',month_date:'2026-01-01',total:10000,livret:6000,banque:4000,esp:0},
    {id:12,m:'Fév 26',month_date:'2026-02-01',total:11000,livret:7000,banque:4000,esp:0},
    {id:13,m:'Mar 26',month_date:'2026-03-01',total:10500,livret:6500,banque:4000,esp:0},
    {id:14,m:'Avr 26',month_date:'2026-04-01',total:12000,livret:8000,banque:4000,esp:0}
  ];
  D.history[3].accountValues={1:4000,2:8000};
  D.objectives = [
    {id:101,name:'Voyage',target:3000,current:1500,date:'2027-01-01',color:'#C8A84B',isMain:false},
    {id:202,name:'Sécurité',target:10000,current:8000,date:'2027-12-01',color:'#4CAF50',isMain:true},
    {id:303,name:'Maison',target:80000,current:12000,date:'2030-01-01',color:'#2196F3',isMain:false}
  ];
  D.settings={revenu:2200,goal:20000,budget:1800,currency:'EUR'};
  dataLoad.state.settings=dataLoad.state.profile='ready';
  D.defaultGoal=false;
  D.profile.prenom = 'Alice';
  renderAll();
  document.querySelectorAll('.modal-overlay.show').forEach(el=>el.classList.remove('show'));
  document.getElementById('authModal').classList.remove('show');
  document.body.style.overflow = '';
};
async function open(browser, options = {}, uiMode = 'v2') {
  const context = await browser.newContext({ ...devices['iPhone 13'], ignoreHTTPSErrors:true, reducedMotion:'reduce', ...options });
  const errors = [];
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await context.addInitScript(mode => localStorage.setItem('patrimoine_iphone_ui', mode),uiMode);
  await page.route(url=>url.pathname.includes('/vendor/supabase-js-'),route=>route.fulfill({contentType:'application/javascript',body:mock}));
  await page.route('**/*.supabase.co/**', route=>route.abort());
  await page.goto(origin, {waitUntil:'networkidle'});
  await page.waitForFunction(()=>typeof window.refreshAuthUI==='function');
  await page.evaluate(()=>window.refreshAuthUI());
  await page.evaluate(seed);
  return { page, context, errors };
}
async function go(page, id) {
  await page.evaluate(id=>{showPage(id);window.scrollTo(0,0)},id);
  await page.waitForTimeout(120); // existing showPage defers chart rendering by 40 ms
}
async function css(page, selector, property) {
  return page.locator(selector).first().evaluate((el,property)=>getComputedStyle(el)[property],property);
}
async function checkIphone(browser, engine) {
  const {page,context,errors} = await open(browser);
  assert(await page.locator('html').evaluate(el=>el.classList.contains('iphone-v2') && el.classList.contains('is-iphone')));
  await go(page,'evolution');
  assert.equal(await page.locator('.ip-evo-chips button').count(),4);
  assert(await page.locator('#evoDetailPeriod').isHidden());
  for (const value of ['3m','6m','1y','all']) {
    await page.locator('[data-period="'+value+'"]').click();
    assert.equal(await page.locator('#evoDetailPeriod').inputValue(),value);
    assert.equal(await page.evaluate(()=>charts.evoDetailChart.options.plugins.legend.display),false);
    assert.equal(await page.evaluate(()=>charts.evoDetailChart.data.labels.length),value==='3m'?3:4);
  }
  await page.locator('.evo-toggle').filter({has:page.locator('[data-evo-series="total"]')}).click();
  assert.equal(await page.evaluate(()=>charts.evoDetailChart.options.plugins.legend.display),false);
  await page.locator('#ipFab').click();
  await page.locator('#ipActList button').filter({hasText:'Ajouter un mois'}).click();
  await page.locator('#modal-addHistorique').waitFor({state:'visible'});
  await page.evaluate(()=>closeModal('addHistorique'));
  await page.locator('#ipFab').click();
  await page.locator('#ipActList button').filter({hasText:'Modifier un mois'}).click();
  await page.locator('#modal-selectMonth').waitFor({state:'visible'});
  await page.evaluate(()=>closeModal('selectMonth'));

  await go(page,'analyse');
  assert(await page.locator('#analyseTable').isHidden());
  assert.equal(await page.locator('#ipMonthsList .ip-row').count(),4);
  assert.deepEqual(await page.locator('#ipMonthsList .ip-row').evaluateAll(rows=>rows.map(r=>r.dataset.i)),['3','2','1','0']);
  assert.equal(await page.locator('#ipMonthsList .ip-delta.down').count(),1);
  assert.equal(await page.locator('#ipMonthsList .ip-ico.neutral').count(),1);
  await page.locator('#ipMonthsList .ip-row').first().click();
  await page.locator('#ipActList button').filter({hasText:'Modifier'}).click();
  await page.locator('#modal-editHistorique').waitFor({state:'visible'});
  assert.equal(await page.locator('#editHistIdx').inputValue(),'3');
  await page.evaluate(()=>closeModal('editHistorique'));
  // An action sheet remains correct if the data is reordered before its callback.
  await page.locator('#ipMonthsList .ip-row').first().click();
  await page.evaluate(()=>D.history.unshift({id:10,m:'Déc 25',month_date:'2025-12-01',total:9000,livret:5000,banque:4000,esp:0}));
  await page.locator('#ipActList button').filter({hasText:'Modifier'}).click();
  await page.locator('#modal-editHistorique').waitFor({state:'visible'});
  assert.equal(await page.locator('#editHistIdx').inputValue(),'4');
  await page.evaluate(()=>{closeModal('editHistorique');D.history.shift();renderAnalyse()});
  await page.locator('#ipMonthsList .ip-row').first().click();
  assert.equal(await page.locator('#ipActList button').filter({hasText:'Supprimer'}).count(),0);
  assert.equal(await page.evaluate(()=>D.history.length),4);
  // Même contrôle des variations après une série plus courte, sans effacement serveur.
  await page.evaluate(()=>{ipCloseActions();D.history=D.history.slice(0,3);renderAll()});
  assert.equal(await page.locator('#ipMonthsList .ip-row').count(),3);
  assert.equal(await page.evaluate(()=>latestDelta()),-500);
  assert.match(await page.locator('#kpi-delta').textContent(),/4,55/);
  await page.locator('#ipFab').click();
  const download = page.waitForEvent('download');
  await page.locator('#ipActList button').filter({hasText:'Exporter CSV'}).click();
  assert((await download).suggestedFilename().endsWith('.csv'));

  // Wizard: validation, retained values, current payment accounts, analysis and reset.
  const form = page.locator('.expense-tool-form');
  assert.equal(await form.getAttribute('data-step'),'1');
  assert(await page.locator('#expRecurrence').isHidden());
  assert(await page.locator('#ipHeader #ipFab').isVisible());
  assert((await page.locator('#ipFab').boundingBox()).height >= 44);
  await page.locator('.ip-wiz-next').click();
  assert.equal(await form.getAttribute('data-step'),'1');
  await page.locator('#expAmount').fill('-1');
  await page.locator('.ip-wiz-next').click();
  assert.equal(await form.getAttribute('data-step'),'1');
  await page.locator('#expAmount').fill('100');
  await page.locator('#expBudget').fill('150');
  await page.locator('#expType').selectOption('loisirs');
  assert(await page.locator('.ip-step[data-s="1"] .expense-tool-hint').isVisible());
  await page.locator('.ip-wiz-next').click();
  assert.equal(await form.getAttribute('data-step'),'2');
  assert.equal(await page.locator('#expPayment option').count(),3);
  await page.locator('#expRecurrence').selectOption('mensuel');
  await page.locator('#expPayment').selectOption({index:1});
  await page.locator('.ip-wiz-back').click();
  assert.equal(await page.locator('#expAmount').inputValue(),'100');
  assert.equal(await page.locator('#expBudget').inputValue(),'150');
  await page.locator('.ip-wiz-next').click();
  assert.equal(await page.locator('#expRecurrence').inputValue(),'mensuel');
  await page.locator('.ip-wiz-next').click();
  assert.equal(await form.getAttribute('data-step'),'3');
  assert(await page.locator('.ip-wiz-next').isHidden());
  await page.locator('.expense-tool-actions button').filter({hasText:'Analyser'}).click();
  assert(!(await page.locator('#expenseResult').getAttribute('class')).includes('empty'));
  assert.equal(await page.evaluate(()=>document.activeElement.id),'expenseResult');
  await page.locator('.expense-tool-actions button').filter({hasText:'Réinitialiser'}).click();
  assert.equal(await form.getAttribute('data-step'),'1');
  assert.equal(await page.locator('#expAmount').inputValue(),'');
  assert((await page.locator('#expenseResult').getAttribute('class')).includes('empty'));

  await go(page,'objectifs');
  assert(await page.locator('.obj-card .action-btns').first().isHidden());
  await page.locator('[data-obj-id="101"]').click();
  assert.equal(await page.locator('#ipActTitle').textContent(),'Voyage');
  // Reordering after opening must not retarget an edit to a different goal.
  await page.evaluate(()=>D.objectives.reverse());
  await page.locator('#ipActList button').filter({hasText:'Modifier'}).click();
  await page.locator('#modal-editObjectif').waitFor({state:'visible'});
  assert.equal(await page.locator('#editObjName').inputValue(),'Voyage');
  await page.evaluate(()=>closeModal('editObjectif'));
  await page.locator('[data-obj-id="101"]').click();
  await page.locator('#ipActList button').filter({hasText:'Définir comme principal'}).click();
  await page.waitForFunction(()=>D.objectives.find(o=>o.id===101).isMain);
  assert.equal(await page.evaluate(()=>D.objectives.filter(o=>o.isMain).length),1);
  await page.evaluate(()=>{objDndSuppressClickUntil=Date.now()+1000;document.querySelector('[data-obj-id="101"]').click()});
  assert.equal(await page.locator('#ipActSheet').getAttribute('aria-hidden'),'true');
  await page.evaluate(()=>objDndSuppressClickUntil=0);
  await page.locator('[data-obj-id="101"]').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#ipActTitle').textContent(),'Voyage');
  await page.evaluate(()=>ipCloseActions());

  // Exercise the existing touch long-press handler, including the synthetic click on release.
  const dragBefore = await page.evaluate(()=>D.objectives.map(o=>String(o.id)));
  const firstGoal=page.locator('.obj-card').first();
  await firstGoal.scrollIntoViewIfNeeded();
  const start=await firstGoal.boundingBox();
  const end=await page.locator('.obj-card').last().boundingBox();
  await firstGoal.dispatchEvent('pointerdown',{pointerId:71,pointerType:'touch',button:0,clientX:start.x+30,clientY:start.y+30,bubbles:true});
  await page.waitForTimeout(450);
  assert(await firstGoal.evaluate(el=>el.classList.contains('dragging')));
  await page.evaluate(({x,y})=>{
    document.dispatchEvent(new PointerEvent('pointermove',{pointerId:71,pointerType:'touch',clientX:x,clientY:y,bubbles:true,cancelable:true}));
    document.dispatchEvent(new PointerEvent('pointerup',{pointerId:71,pointerType:'touch',clientX:x,clientY:y,bubbles:true}));
  },{x:start.x+30,y:end.y+end.height-5});
  assert.notDeepEqual(await page.evaluate(()=>D.objectives.map(o=>String(o.id))),dragBefore);
  await page.locator('.obj-card').first().evaluate(el=>el.click());
  assert.equal(await page.locator('#ipActSheet').getAttribute('aria-hidden'),'true');
  await page.waitForTimeout(450);
  await page.locator('.obj-card').first().click();
  assert.equal(await page.locator('#ipActTitle').textContent(),await page.evaluate(()=>D.objectives[0].name));
  await page.evaluate(()=>ipCloseActions());

  await go(page,'projection');
  assert.equal(await css(page,'#projSummary','order'),'2');
  assert.equal(await css(page,'#projPatrimoinePanel > .proj-controls','order'),'3');
  assert.equal(await css(page,'#projSummary .panel','gridColumnStart'),'auto');
  const summaryTops = await page.locator('#projSummary .panel').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().top));
  assert(summaryTops.every(top=>top===summaryTops[0]),'Three summary cards must share one row');
  const positions = await page.evaluate(()=>['#projPatrimoinePanel > .panel','#projSummary','#projPatrimoinePanel > .proj-controls'].map(s=>document.querySelector(s).getBoundingClientRect().top));
  assert(positions[0]<positions[1] && positions[1]<positions[2]);
  await page.locator('#projEpargneInput').fill('250');
  assert.equal(await page.locator('#projEpargneRange').inputValue(),'250');
  await page.locator('#projRendInput').fill('0');
  assert(!/NaN|Infinity/.test(await page.locator('#projSummary').textContent()));
  await page.locator('[data-type="objectifs"]').click();
  assert(await page.locator('#projPatrimoinePanel').isHidden());
  assert(await page.locator('#projObjectifsPanel').isVisible());
  await page.locator('[data-type="patrimoine"]').click();
  assert(await page.locator('#projPatrimoinePanel').isVisible());
  assert(await page.locator('#projObjectifsPanel').isHidden());

  await go(page,'comptes');
  await page.locator('#ipAccList .ip-row').first().click();
  await page.evaluate(()=>D.accounts.reverse());
  await page.locator('#ipActList button').filter({hasText:'Modifier le compte'}).click();
  await page.locator('#modal-editAccount').waitFor({state:'visible'});
  assert.equal(await page.locator('#editAccName').inputValue(),'Compte courant');
  assert.equal(await page.locator('#editAccType').inputValue(),'banque');
  await page.keyboard.press('Escape');
  await page.locator('#modal-editAccount').waitFor({state:'hidden'});
  await page.evaluate(()=>D.accounts.reverse());
  await go(page,'parametres');
  await page.selectOption('#settingsCategory','notifications');
  assert.equal(await css(page,'#notifPermRow','flexDirection').catch(()=>''),'row');
  assert.equal(await css(page,'#togglePushEnabled','width'),'50px');
  assert.equal(await css(page,'#togglePushEnabled','height'),'28px');
  await page.evaluate(()=>D.profile.prenom='Élodie');
  await page.locator('#ipAvatar').click();
  assert.equal(await page.locator('#ipAccName').textContent(),'Élodie');
  assert.equal(await page.locator('#ipAvatar').textContent(),'É');
  await page.evaluate(()=>{ipCloseMenu();D.profile.prenom='';ipOpenMenu()});
  assert.equal(await page.locator('#ipAccName').textContent(),'alice@example.com');
  assert.equal(await page.locator('#ipAvatar').textContent(),'A');
  await page.evaluate(()=>ipCloseMenu());

  // Small, large and landscape iPhones: no horizontal overflow in touched pages.
  for (const width of [320,375,390,430,844]) {
    await page.setViewportSize({width,height:width===844?390:844});
    for (const id of ['overview','comptes','evolution','analyse','objectifs','projection','parametres']) {
      await go(page,id);
      const dims=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
      const overflowing = await page.locator('#page-'+id+' .panel, #page-'+id+' .expense-tool, #page-'+id+' .settings-section').evaluateAll(els=>els.filter(el=>el.getClientRects().length && el.getBoundingClientRect().right>innerWidth+1).map(el=>el.id || el.className));
      assert.deepEqual(overflowing,[],engine+' '+id+' '+width+': clipped panels');
      assert(dims.scroll<=dims.width+1,engine+' '+id+' '+width+': horizontal overflow '+JSON.stringify(dims));
    }
  }
  await page.setViewportSize({width:390,height:844});
  await go(page,'analyse');
  await page.locator('.expense-tool-form').scrollIntoViewIfNeeded();
  await page.screenshot({scale:'css',path:'/tmp/iphone-v2-'+engine+'-analyse.png'});
  await go(page,'projection');
  await page.screenshot({scale:'css',path:'/tmp/iphone-v2-'+engine+'-projection.png'});
  await go(page,'parametres');
  await page.screenshot({scale:'css',path:'/tmp/iphone-v2-'+engine+'-settings.png'});
  await page.evaluate(()=>{D.history=[];renderAnalyse();D.objectives=[];renderObjectifs()});
  await go(page,'analyse');
  assert(await page.locator('#ipMonthsList [data-add-month]').isVisible());
  await page.locator('#ipMonthsList [data-add-month]').click();
  await page.locator('#modal-addHistorique').waitFor({state:'visible'});
  await page.evaluate(()=>window.refreshAuthUI(null));
  await page.keyboard.press('Escape');
  assert(await page.locator('#authModal').isVisible());
  assert.deepEqual(errors,[]);
  await context.close();
  console.log('PASS '+engine+': iPhone v2 interactions, input validation, action identity, projection tabs, current profile, empty states and five screen sizes.');
}
async function checkDashboard(page) {
  await go(page,'overview');
  assert.equal(await page.locator('#ringPct').textContent(),'80%');
  await page.locator('#ringEdit').click();
  assert.equal(await page.locator('#editObjName').inputValue(),'Sécurité');
  await page.keyboard.press('Escape');
  await page.locator('#modal-editObjectif').waitFor({state:'hidden'});
  const values = await page.evaluate(() => {
    const balances = ['banque','livret','especes'].map(id => document.getElementById('kpi-'+id).textContent);
    const previous = latestDelta();
    D.history.pop();
    renderOverview();
    const after = latestDelta();
    D.history = D.history.slice(0,2);
    const worst = computeIndicatorsFromHistory().worstVal;
    D.history = [];
    D.accounts = [];
    renderOverview();
    renderEvolution();
    renderProjection();
    const projection = charts.projChart.data;
    const valid = projection.datasets.every(d=>d.data.length===projection.labels.length);
    return {balances:balances.map(b=>b.replace(/\s/g,'')), previous, after, worst,
      empty:document.getElementById('kpi-delta').textContent, valid,
      stats:document.getElementById('evoStats').textContent};
  });
  assert.deepEqual(values.balances,['4000€','8000€','0€']);
  assert.deepEqual([values.previous,values.after,values.worst,values.empty,values.valid],[1500,-500,1000,'—',true]);
  assert(!/NaN|Infinity/.test(values.stats));
  await page.evaluate(seed);
  await page.evaluate(()=>{ D.settings.currency='USD'; renderAll(); });
  await go(page,'projection');
  assert(await page.evaluate(()=>compactMoney(-1850).includes('$') &&
    document.getElementById('projSummary').textContent.includes('$') &&
    [...document.querySelectorAll('.currency-unit')].every(el=>el.textContent==='$')));
  await go(page,'comptes');
  await page.goBack();
  await page.waitForSelector('#page-projection.active');
  assert.equal(await page.locator('[data-nav="projection"][aria-current="page"]').count(),2);
  await page.goForward();
  await page.waitForSelector('#page-comptes.active');
  const results = await page.evaluate(async () => {
    const get = id=>document.getElementById(id);
    const balances = ()=>D.accounts.map(a=>a.balance);
    D.accounts[1].name = D.accounts[0].name;
    D.transactions=[{id:98,account_id:2,account:'Ancien nom',cat:'Catégorie historique',
      type:'expense',date:'2026-03-10',amount:60,desc:'Assurance maison'}];
    renderComptes();
    editTransaction(0);
    const selected=[get('editTxAccount').value,get('editTxCat').value];
    get('editTxAmount').value='-5';
    await saveEditTransaction();
    const invalid=balances();
    get('editTxAmount').value='100';
    await saveEditTransaction();
    const same=balances();
    editTransaction(0);
    get('editTxAccount').value='1';
    await saveEditTransaction();
    const moved=balances();
    const csv=parseCsvFile('Date;Description;Montant;Compte\n12/03/2026;Salaire;-15,50;Compte courant\n13/03/2026;Carte;+60;Compte courant');
    get('expAmount').value='90';
    get('expPayment').value='2';
    evaluateExpense();
    addExpenseAsTransaction();
    const payment=get('txAccount').value;
    closeModal('addTx');
    return {selected,invalid,same,moved,payment,id:D.transactions[0].account_id,
      csv:csv.rows.map(r=>[r.type,r.amount,r.account,r.valid])};
  });
  assert.deepEqual(results.selected,['2','Catégorie historique']);
  assert.deepEqual(results.invalid,[4000,8000]);
  assert.deepEqual(results.same,[4000,7960]);
  assert.deepEqual(results.moved,[3900,8060]);
  assert.equal(results.id,1);
  assert.equal(results.payment,'2');
  assert.deepEqual(results.csv,[['expense',15.5,null,false],['income',60,null,false]]);
  await page.evaluate(seed);
  const checks=await page.evaluate(async () => {
    const get=id=>document.getElementById(id);
    const csv=parseCsvFile('Date;Description;Débit;Crédit;Compte\n12/03/2026;Achat;90;;Épargne\n13/03/2026;Virement;;150;Épargne\n31/02/2026;Date impossible;;30;Épargne');
    const before = supabaseClient.from;
    const writes=[];
    supabaseClient.from = table=>({
      update:values=>{const q={eq:()=>q,select:()=>q,single:async()=>{writes.push(table);return {error:table==='accounts'?{message:'Test'}:null}}};return q},
      upsert:async()=>({error:{message:'Refus simulé'}})
    });
    try {
      const toggle=get('toggleMensuel');
      await handleToggleNotifPref('notif_mensuel',toggle);
      get('settingBudget').value='';
      await saveAllParametres();
      const saved = await applyBalanceChange(D.accounts[0], -100);
      return {writes, saved, balance:D.accounts[0].balance, toggle:toggle.getAttribute('aria-pressed'),
        csv:csv.rows.map(r=>[r.type,r.amount,r.valid])};
    } finally {supabaseClient.from=before}
  });
  assert.deepEqual(checks,{writes:['accounts'],saved:false,balance:4000,toggle:'true',
    csv:[['expense',90,true],['income',150,true],['income',30,false]]});
  const native=await page.evaluate(()=>{
    const parsed=parseCsvFile('\uFEFF"TYPE";"DATE";"NOM/DESCRIPTION";"COMPTE";"CATEGORIE";"MONTANT";"TYPE TX"\r\n"COMPTE";"2026-03-10";"Épargne";"Banque";"Livret";"8000";"SOLDE"\r\n"TRANSACTION";"2026-03-10";"Virement";"Épargne";"Salaire";"200";"ENTRÉE"\r\n"HISTORIQUE";"Mars";"3000";"3000";"0";"0";"0"');
    openImportCsvModal();
    _importState.rows=parsed.rows;
    _importState.detected=parsed.detected;
    goToImportStep(2);
    return parsed.rows.map(row=>[row.account,row.amount,row.type,row.valid]);
  });
  assert.deepEqual(native,[[2,200,'income',true]]);
  const account=page.locator('#importPreviewBody [data-field="account"]');
  await account.selectOption('');
  assert(await page.locator('#importNextBtn').isDisabled());
  await account.selectOption('1');
  assert(await page.locator('#importNextBtn').isEnabled());
  await page.locator('#importNextBtn').click();
  assert(await page.locator('#importStep3Summary').isVisible());
  await page.evaluate(()=>closeImportCsvModal());
  const doubleClick=await page.evaluate(async()=>{
    const initial=supabaseClient.from;
    let writes=0;
    supabaseClient.from=table=>table==='transactions'?{insert:row=>{
      writes++;
      return {select:()=>({single:async()=>({data:{...row,id:555}})})};
    }}:initial(table);
    try {
      openModal('addTx');
      document.getElementById('txAccount').value='2';
      document.getElementById('txType').value='expense';
      document.getElementById('txDesc').value='Courses';
      document.getElementById('txAmount').value='10';
      await Promise.all([addTransaction(),addTransaction()]);
      return [writes,D.accounts[1].balance];
    } finally {supabaseClient.from=initial}
  });
  assert.deepEqual(doubleClick,[1,7990]);
  const session=await page.evaluate(async()=>{
    const initial = supabaseClient.from;
    let resume;
    const pending = new Promise(resolve=>{resume=resolve});
    const result = new Proxy({}, {get:(_,key)=>key==='then'?pending.then.bind(pending):()=>result});
    supabaseClient.from = () => result;
    D.profile.age = 45;
    renderParametres();
    const old = loadAllData();
    supabaseClient.from = initial;
    await refreshAuthUI(null);
    resume({data:[{id:99,name:'Compte précédent',balance:42}],error:null});
    await old;
    return [D.accounts.length,document.getElementById('profileAge').value,document.getElementById('expenseResult')._lastAnalysis];
  });
  assert.deepEqual(session,[0,'',null]);
  console.log('PASS balances, goals, history, currency, CSV, transaction edits, failures and stale session.');
}
async function checkClassic(browser,mode,options,classic) {
  const {page,context,errors}=await open(browser,options,classic?'classic':'v2');
  assert.equal(await page.locator('#ipMonthsPanel,.ip-wiz,.ip-evo-chips').count(),0);
  assert(await page.locator('#ipTabbar').isHidden());
  for (const id of ['overview','comptes','evolution','analyse','objectifs','projection','parametres']) {
    await go(page,id);
    assert(await page.locator('#page-'+id).isVisible());
    assert.equal(await page.locator('[data-nav="'+id+'"].active').count(),2);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1),mode+' '+id);
    const issues=await page.evaluate(()=> {
      const shown = selector=>[...document.querySelectorAll(selector)].filter(el=>el.getClientRects().length);
      return [
        ...shown('button').filter(el=>!(el.innerText.trim()||el.getAttribute('aria-label')||el.title)).map(el=>el.id||el.className),
        ...shown('.ui-icon use').filter(el=>!el.getBBox().width).map(el=>el.getAttribute('href'))
      ];
    });
    assert.deepEqual(issues,[],mode+' '+id+' accessible controls and rendered symbols');
  }
  if (mode==='desktop') await checkDashboard(page);
  assert.deepEqual(errors,[]);
  await context.close();
  console.log('PASS '+mode+' navigation, icons, controls and layout.');
}
module.exports = {open, go, seed};
if (require.main === module) (async()=>{
  for (const [name,type] of [['chromium',chromium],['webkit',webkit]]) {
    if(process.env.TEST_ENGINE && name!==process.env.TEST_ENGINE) continue;
    const browser=await type.launch({headless:true,...(name==='chromium'?{args:['--no-sandbox']}: {})});
    try {
      await checkIphone(browser,name);
      if(name==='chromium') {
        for (const [mode,options,classic] of [
          ['desktop',{viewport:{width:1440,height:1000},isMobile:false,hasTouch:false,userAgent:'Desktop test'},false],
          ['android',{userAgent:'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36'},false],
          ['iphone-classic',{},true]
        ]) {
          await checkClassic(browser,mode,options,classic);
        }
      }
    } finally {await browser.close()}
  }
})().catch(e=>{console.error(e);process.exit(1)});
