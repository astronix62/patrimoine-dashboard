// TEST_ORIGIN points to a local static server. All Supabase access is mocked.
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const { open, go, seed } = require('./iphone-v2.cjs');
const dir = process.env.SHOTS;
async function shot(page, name) {
  if (dir) await page.screenshot({path:dir+'/'+name+'.png',scale:'css'});
}
async function checkLayout(p) {
  const issues = await p.evaluate(() => {
    const selectors = '.page.active :is(.settings-section,.panel,.kpi-card,.settings-actions,.page-header),.header,.modal-overlay.show .modal,#diagnostic,#diagnostic section,button.factor';
    const list = [...document.querySelectorAll(selectors)].filter(el => {
      const r = el.getBoundingClientRect();
      return !el.closest(".ip-cards") && r.width && (r.left < -1 || r.right > innerWidth+1 || el.scrollWidth > el.clientWidth+2);
    }).map(el => [el.id || el.className,el.innerText.slice(0,40),el.scrollWidth,el.clientWidth]);
    if (document.documentElement.scrollWidth > innerWidth) list.push('document');
    return list;
  });
  assert.deepEqual(issues,[], JSON.stringify([p.viewportSize(),issues]));
}
async function checkOverview(p, collapsed) {
  const result = await p.evaluate(hidden => {
    const rect = selector => document.querySelector(selector).getBoundingClientRect();
    const header = rect('.header'), sidebar = rect('#sidebar');
    const cards = [...document.querySelectorAll('.kpi-card')].map(e=>e.getBoundingClientRect());
    return {
      session:hidden ? Math.abs(header.top)<1 : header.top>0,
      visible:cards.length===4 && cards.every(r => r.width && r.top>=header.bottom && r.bottom<=innerHeight+1),
      sidebar:Math.abs(header.bottom-sidebar.top)<1 && sidebar.bottom <= innerHeight+1,
      widgets:rect('#scoreMini').top>=header.bottom && rect('#quoteBox').bottom<=innerHeight+1
    };
  },collapsed);
  if(!result.sidebar)console.log(await p.evaluate(()=>[innerHeight,scrollY,...['.header','.sidebar'].map(sel=>{const r=document.querySelector(sel).getBoundingClientRect();return [sel,r.top,r.bottom]})]));
  assert.deepEqual(result,{session:true,visible:true,sidebar:true,widgets:true});
  await checkLayout(p);
}
async function desktop(browser) {
  const {page:p,context,errors}=await open(browser,{viewport:{width:1868,height:952},isMobile:false,hasTouch:false,userAgent:'Desktop',deviceScaleFactor:1});
  p.setDefaultTimeout(5000);
  for (const [width,height] of [[1868,952],[1920,1080],[1440,900],[1366,768],[1280,720],[1536,864],[1170,810],[1024,768]]) {
    await p.setViewportSize({width,height});
    await go(p,'overview');
    await p.waitForTimeout(300);
    console.log('Checking',width,height);
    if(await p.getAttribute('#sessionToggle','aria-expanded')==='false'){
      await checkOverview(p,true);
      await p.click('#sessionToggle');
    }
    await checkOverview(p,false);
    await shot(p,'vue-'+width+'x'+height);
    await p.mouse.move(width/2,170);
    await p.mouse.wheel(0,120);
    await p.waitForFunction(()=>document.querySelector('.header').getBoundingClientRect().top<1);
    await p.waitForTimeout(300);
    await checkOverview(p,true);
    if(width===1868) await shot(p,'defilement');
    const before = await p.evaluate(()=>scrollY);
    await p.mouse.wheel(0,172);
    await p.waitForFunction(prev=>scrollY>prev,before);
    await go(p,'parametres');
    await checkLayout(p);
    if(width===1868) await shot(p,'parametres');
    if(width===1280) {
      for (const id of ['evolution','analyse','projection','comptes','objectifs']) {
        await go(p,id);
        await checkLayout(p);
      }
    }
  }
  await p.setViewportSize({width:1868,height:952});
  await go(p,'overview');
  await checkOverview(p,true); // le changement de rubrique conserve le choix
  await p.click('#sessionToggle');
  await p.evaluate(()=>document.activeElement.blur());
  await checkOverview(p,false);
  await p.keyboard.press('PageDown');
  await p.waitForTimeout(250);
  await checkOverview(p,true);
  await p.keyboard.press('Home');
  await p.waitForTimeout(300);
  await p.evaluate(()=>{
    D.defaultSettings=false;
    D.scoreHistory=[63,69,67,74,73,78,81,79,84].map((score,i)=>{
      const date=new Date();
      return {month:new Date(Date.UTC(date.getFullYear(),date.getMonth()-9+i,1)).toISOString().slice(0,10),score};
    });
    D.scoreHistory.push({month:localTodayStr(),score:84});
    renderOverview();
  });
  await p.focus('#scoreMini');
  await p.keyboard.press('Enter');
  await p.waitForSelector('#modal-health.show');
  await checkLayout(p);
  assert.equal(await p.textContent('.diagnostic-delta'),'Stable · 0 pt');
  assert.match(await p.textContent('#factorDetail'),/Sécurité/);
  await shot(p,'sante');
  await p.locator('.history-plot input').focus();
  await p.keyboard.press('ArrowLeft');
  assert.match(await p.textContent('.diagnostic-history output'),/84\/100/);
  await p.keyboard.press('ArrowLeft');
  assert.match(await p.textContent('.diagnostic-history output'),/79\/100/);
  for(const key of ['goal','epargne','coussin','regularite','diversite']) {
    await p.click('[data-factor='+key+']');
    assert.equal(await p.getAttribute('[data-factor='+key+']','aria-pressed'),'true');
  }
  const scores = await p.evaluate(()=>{
    const list=[];
    for (const situation of ['etudiant','salarie','independant','retraite','sans_emploi']) {
      for (const horizon of ['court','moyen','long']) {
        Object.assign(D.profile,{situation,horizon});
        const b=calcScore();
        renderHealthDashboard();
        const pts=[...document.querySelectorAll('button.factor b')].map(x=>Number(x.textContent.replace(',','.')));
        const expected=['Goal','Epargne','Coussin','Regularite','Diversite'].map(k=>b['pct'+k]*b.weights[k.toLowerCase()]);
        list.push(pts.every((v,i)=>Math.abs(v-expected[i])<.006) &&
          Math.round(expected.reduce((a,b)=>a+b))===b.score &&
          Math.abs(Object.values(b.weights).reduce((a,b)=>a+b)-1)<1e-8);
      }
    }
    return list;
  });
  assert(scores.every(Boolean));
  await p.evaluate(()=>{
    D.settings.revenu=0;
    renderOverview(); renderHealthDashboard();
  });
  assert.equal(await p.textContent('[data-factor=epargne] > span:nth-child(2)'),'50/100');
  assert.match(await p.textContent('#factorDetail'),/Revenu non défini.*par défaut/);
  await shot(p,'revenu-absent');
  await p.evaluate(()=>{D.objectives[1].name='<b>test</b>'; calcScore(); renderHealthDashboard()});
  await p.click('[data-factor=goal]');
  assert.equal(await p.locator('#factorDetail b').count(),0);
  assert(await p.evaluate(()=>{
    D.accounts[0].balance=-800;
    return calcScore().pctCoussin===0;
  }));
  await p.keyboard.press('Escape');
  await p.waitForTimeout(340);
  assert.equal(await p.evaluate(()=>document.activeElement.id),'scoreMini');
  await p.evaluate(async()=>{
    await window.refreshAuthUI({user:{id:'demo-test',is_anonymous:true,user_metadata:{}}});
    document.querySelectorAll('.modal-overlay').forEach(el=>el.classList.remove('show','closing'));
    document.body.style.overflow='';
  });
  await p.waitForFunction(()=>dataLoad.state.objectives==='empty' && !dataLoad.busy() && document.getElementById('ringTitle').textContent!=='Objectif · —');
  assert.match(await p.textContent('#userEmailLabel'),/Visiteur/);
  assert.equal(await p.evaluate(()=>D.scoreBreakdown),null);
  assert.equal(await p.textContent('#ringTitle'),'Objectif à définir');
  assert.equal(await p.textContent('#ringGoal'),'—');
  await p.click('#scoreMini');
  await p.waitForSelector('.diagnostic-empty');
  assert(!/Sécurité|Alice|<img/.test(await p.textContent('#diagnostic')));
  await shot(p,'vide');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(320);
  await p.evaluate(seed);
  await checkOverview(p,false);
  await shot(p,'demo');
  await go(p,'parametres');
  await p.fill('#profilePrenom','Lou');
  await p.keyboard.press('Tab');
  await p.click('#tab-finances');
  await p.fill('#settingRevenu','2350');
  await p.click('#saveSettings');
  await p.evaluate(()=>Promise.all([pendingProfile,pendingSettings]));
  assert.deepEqual(await p.evaluate(()=>[D.profile.prenom,D.settings.revenu]),['Lou',2350]);
  // Equivalent CSS viewports for desktop browser zoom, changed without reloading.
  for(const zoom of [.8,1.1,1.25,1.5,1.75,2]) {
    await p.setViewportSize({width:Math.round(1868/zoom),height:Math.round(952/zoom)});
    await go(p,'parametres');
    await checkLayout(p);
    await go(p,'overview');
    await checkLayout(p);
    await p.evaluate(()=>openHealthDashboard());
    await checkLayout(p);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
  }
  await p.setViewportSize({width:1250,height:425});
  await p.focus('#scoreMini');
  await p.waitForFunction(()=>sidebar.scrollTop>0 && scoreMini.getBoundingClientRect().bottom<=sidebar.getBoundingClientRect().bottom+1);
  assert(await p.evaluate(()=>sidebar.scrollTop > 0 && scoreMini.getBoundingClientRect().top>=document.querySelector('.header').getBoundingClientRect().bottom));
  assert.deepEqual(errors,[]);
  await context.close();
}
async function mobile(browser) {
  const {page:p,context,errors}=await open(browser);
  await p.click('#scoreMini');
  for(const width of [390,320,430,768]) {
    await p.setViewportSize({width,height:844});
    await p.waitForTimeout(240);
    await checkLayout(p);
    if (width===390) await shot(p,'sante-mobile');
    await p.click('[data-factor=epargne]');
    assert.match(await p.textContent('#factorDetail'),/épargne moyenne/);
  }
  assert.deepEqual(errors,[]);
  await context.close();
}
(async()=>{
  const engine=process.env.TEST_ENGINE==='webkit'?webkit:chromium;
  const browser=await engine.launch();
  try { await desktop(browser); await mobile(browser); console.log('PASS workspace and diagnostic') }
  finally {await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)});
