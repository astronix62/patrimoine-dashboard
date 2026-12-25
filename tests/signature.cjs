// Exécuter sur un serveur local avec les doublures Supabase de la suite mobile.
const assert = require('node:assert/strict');
const { chromium, webkit, devices } = require('playwright');
const { open, go } = require('./iphone-v2.cjs');
const desktop = {viewport:{width:1540,height:784}, isMobile:false,hasTouch:false,
  userAgent:'Desktop', deviceScaleFactor:1, reducedMotion:'no-preference'};
const pages = ['overview','comptes','evolution','analyse','objectifs','projection','parametres'];

async function navigation(page) {
  await page.evaluate(() => {
    window.firstAccount = D.accounts[0];
    window.framesSeen = [];
    function measure() {
      const header = document.querySelector('.header').getBoundingClientRect();
      const cards = document.querySelector('.kpi-row').getBoundingClientRect();
      framesSeen.push([scrollY,cards.top - header.bottom]);
      if (!window.endMotionTest) requestAnimationFrame(measure);
    }
    requestAnimationFrame(measure);
  });
  await page.mouse.move(620,172);
  await page.mouse.wheel(0,120);
  await page.waitForFunction(()=>document.querySelector('.header').getBoundingClientRect().top<=1);
  const frames = await page.evaluate(()=>{window.endMotionTest=true;return framesSeen});
  assert(frames.every((v,i)=>v[1]>=0 && (!i || v[0]>=frames[i-1][0])));
  console.log('Session, positions observées', [...new Set(frames.map(v=>v[0]))]);
  await page.focus('#scoreMini');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#modal-health.show');
  const top = await page.evaluate(()=>scrollY);
  await page.mouse.wheel(0,450);
  await page.waitForTimeout(350);
  assert.equal(await page.evaluate(()=>scrollY),top);
  await page.keyboard.press('Tab');
  assert(await page.evaluate(()=>document.activeElement.closest('#modal-health')!==null));
  await page.keyboard.press('Escape');
  await page.waitForSelector('#modal-health',{state:'hidden'});
  await page.click('.nav-tabs [data-nav=projection]');
  await page.focus('.header-logo');
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>location.hash==='#overview' && scrollY===0);
  await page.goBack();
  await page.waitForSelector('#page-projection.active');
  await page.click('.header-logo');
  assert(await page.evaluate(()=>D.accounts[0]===window.firstAccount && document.querySelectorAll(
    '.nav-tabs [data-nav=overview].active[aria-current=page],#sidebar [data-nav=overview].active[aria-current=page]').length===2));
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>Chart.defaults.animation===false);
  assert(await page.evaluate(()=>document.querySelector('.page.active').getAnimations().every(a=>a.effect.getTiming().duration<1)));
}

async function settings(page) {
  await go(page,'parametres');
  await page.focus('#tab-profil');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.inputValue('#settingsCategory'),'finances');
  await page.evaluate(()=>{
    const from = supabaseClient.from;
    window.writes = [];
    window.restoreMock = ()=>{supabaseClient.from=from};
    supabaseClient.from = table => table !== 'settings' ? from(table) : {
      update: values=>({eq:()=>({select:()=>({single:()=>{
        writes.push(values);
        return new Promise(resolve=>{window.reply=resolve});
      }})})})
    };
  });
  const state = ()=>page.getAttribute('#prefs-finances','data-state');
  await page.fill('#settingRevenu','2350');
  assert.equal(await state(),'dirty');
  await page.keyboard.press('Tab');
  assert.equal(await state(),'saving');
  await page.click('#tab-profil');
  await page.evaluate(async()=>{reply({error:{message:'Refus simulé'}});await pendingSettings});
  assert.equal(await state(),'error');
  await go(page,'comptes');
  await go(page,'parametres');
  await page.click('#tab-finances');
  assert.equal(await page.inputValue('#settingRevenu'),'2350');
  await page.click('#saveSettings');
  await page.fill('#settingBudget','1875');
  await page.evaluate(async()=>{reply({error:null});await pendingSettings});
  assert.equal(await state(),'dirty');
  await page.keyboard.press('Tab');
  await page.evaluate(async()=>{reply({error:null});await pendingSettings; restoreMock()});
  assert.equal(await state(),'saved');
  assert.deepEqual(await page.evaluate(()=>[writes.length,D.settings.revenu,D.settings.budget]),[3,2350,1875]);
  await page.click('#tab-profil');
  await page.fill('#profileAge','-1');
  await page.click('#tab-compte');
  await page.click('#tab-profil');
  assert.equal(await page.inputValue('#profileAge'),'-1');
  assert.equal(await page.getAttribute('#prefs-profil','data-state'),'error');
  await page.fill('#profileAge','32');
  await page.keyboard.press('Tab');
  await page.evaluate(()=>pendingProfile);
  assert.equal(await page.evaluate(()=>D.profile.age),32);
  for (const [tab,id] of [['donnees','resetData'],['compte','deleteAccount']]) {
    const opener = '#prefs-'+tab+' .sensitive button';
    await page.click('#tab-'+tab);
    await page.focus(opener);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#modal-'+id+'.show');
    assert(await page.isDisabled('#'+id+'Confirm'));
    await page.keyboard.press('Escape');
    assert(await page.evaluate(sel=>document.activeElement.matches(sel) && document.body.style.overflow!=='hidden',opener));
  }
}

async function layout(page, mobile) {
  if (mobile) {
    await go(page,'parametres');
    await page.selectOption('#settingsCategory','apparence');
    assert(await page.isVisible('#iphoneUiMode'));
  } else {
    for (const [width,height] of [[1366,650],[1440,760],[1540,784],[1696,864],[1920,1080],[2560,1440]]) {
      await page.setViewportSize({width,height});
      await go(page,'overview');
      await page.waitForTimeout(250);
      assert(await page.evaluate(()=>{
        const rect=sel=>document.querySelector(sel).getBoundingClientRect();
        return rect('#quoteBox').bottom<=innerHeight+1 && rect('#scoreMini').top>=rect('.header').bottom &&
          rect('.kpi-row').top>=rect('.header').bottom && rect('.kpi-row').bottom<=innerHeight;
      }),width+' widgets');
      for (const id of ['parametres','projection']) {
        await go(page,id);
        await page.waitForTimeout(180);
        const excess=await page.evaluate(()=>document.documentElement.scrollHeight-innerHeight);
        if(excess>1)console.log(await page.evaluate(()=>[innerHeight,document.documentElement.style.getPropertyValue('--workspace-height'),...['body','.app','.header','.sidebar','.main-layout','.content','.page.active'].map(sel=>{const el=document.querySelector(sel);return [sel,el.offsetHeight,el.scrollHeight]})]));
        assert(excess<=1,width+' '+id+' dépasse de '+excess);
      }
    }
    await page.setViewportSize(desktop.viewport);
  }
  await page.evaluate(()=>{
    D.accounts[0].name='Compte'+'abcdefghij'.repeat(7);
    D.accounts[0].balance=1234567890.12;
    D.objectives[1].name='Objectif'+'abcdefghij'.repeat(7);
    D.objectives[1].target=1234567890;
    D.objectives[1].current=1123456789;
    D.history[3].total=1234567890;
    document.getElementById('userEmailLabel').textContent='firstnamelong'.repeat(6)+'@example.test';
    renderAll();
  });
  for (const id of pages) {
    await go(page,id);
    const issues = await page.evaluate(()=>{
      const bad = [...document.querySelectorAll('.page.active :is(.panel,.obj-card,.settings-section,.insight-text,.stat-card),#userBar')].filter(el=>
        el.clientWidth && el.scrollWidth-el.clientWidth>2).map(el=>el.className || el.id);
      if (document.documentElement.scrollWidth>innerWidth+1 || document.querySelector('#logoutBtn').getBoundingClientRect().right>innerWidth+1) bad.push('viewport');
      return bad;
    });
    assert.deepEqual(issues,[],id+' '+JSON.stringify(issues));
  }
}

(async()=>{
  const engine=process.env.TEST_ENGINE==='webkit'?webkit:chromium;
  const browser=await engine.launch();
  try {
    for (const mode of ['desktop','classic','v2']) {
      const {page,context,errors}=await open(browser,mode==='desktop'?desktop:devices['iPhone 12'],mode);
      page.setDefaultTimeout(7000);
      page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
      if(mode==='desktop'){
        await navigation(page);
        await settings(page);
      }
      await layout(page,mode!=='desktop');
      assert.deepEqual(errors,[]);
      console.log('PASS Signature',mode);
      await context.close();
    }
  } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
