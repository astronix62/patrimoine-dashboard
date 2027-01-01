// Real renderer and local SDK. Sessions & all network responses remain isolated.
const {chromium,webkit,devices}=require('playwright');
const {openSession}=require('./session.cjs');
const {open,go}=require('./iphone-v2.cjs');
const assert=require('node:assert/strict');
const shots=process.env.SHOTS;
async function shot(p,file){
  if(!shots)return;
  await p.waitForTimeout(140);
  await p.screenshot({path:shots+'/'+file+'.png',scale:'css',animations:'disabled'});
}
const pages=['overview','comptes','evolution','analyse','objectifs','projection','parametres'];
async function settings(p){
  await go(p,'parametres');
  if(await p.isVisible('#tab-apparence'))await p.click('#tab-apparence');
  else await p.selectOption('#settingsCategory','apparence');
}
async function check(p,name,page){
  const issues=await p.evaluate(()=>{
    const issues=[];
    if(document.documentElement.scrollWidth>innerWidth+1)issues.push('viewport');
    for(const el of document.querySelectorAll('.page.active :is(.settings-section,.panel,.theme-card,.theme-actions,.obj-card,.kpi-card,.stat-card,#themes,.page-header)')){
      if(!el.clientWidth)continue;
      if(el.scrollWidth-el.clientWidth>2)issues.push([el.className||el.id,el.scrollWidth-el.clientWidth]);
    }
    for(const node of document.querySelectorAll('.page.active canvas')){
      if(node.offsetWidth>0 && node.offsetHeight>0 && !node.id.startsWith('spark-') && (!charts[node.id]?.width || !charts[node.id]?.height))issues.push(node.id);
    }
    if(/NaN|Infinity/.test(document.querySelector('.page.active').innerText))issues.push('numbers');
    return issues;
  });
  assert.deepEqual(issues,[],[name,page,JSON.stringify(p.viewportSize()),JSON.stringify(issues)].join(' '));
}
async function choose(p,name){
  await p.locator('[name=theme][value='+name+']').check();
  await p.waitForTimeout(100);
  assert.equal(await p.evaluate(()=>document.documentElement.dataset.theme||'signature'),name);
}
async function desktop(b){
  const options={};
  const {p,context,errors,login,user}=await openSession(b,options, {viewport:{width:1868,height:952}});
  p.setDefaultTimeout(25000);
  await login();
  await p.waitForSelector('#authModal.show',{state:'hidden'});
  await p.waitForFunction(()=>!dataLoad.busy()&&!document.querySelector('.app').inert&&charts.evoChart);
  assert.equal(await p.locator('#modal-evolutionReminder.show').count(),0);
  await shot(p,'01-signature');
  const actualPinch=process.env.TEST_ENGINE!=='webkit';
  if(actualPinch){
    const cdp=await context.newCDPSession(p);
    for(const scale of [1.25,1.5,1]){
      await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:scale});
      await p.waitForFunction(value=>Math.abs(window.visualViewport.scale-value)<.01,scale);
      await check(p,'zoom','overview');
    }
    await cdp.detach();
  }
  await p.mouse.move(1100,620);
  await p.mouse.wheel(0,100);
  await p.waitForTimeout(650);
  await shot(p,'02-signature-defilement');
  await p.evaluate(()=>window.scrollTo(0,0));
  await p.setViewportSize({width:1540,height:890});
  await settings(p);
  await shot(p,'03-apparence');
  for(const name of ['platinum','midnight','ivory','signature']){
    await choose(p,name);
    await p.waitForFunction(expected=>charts.evoChart.data.datasets[0].borderColor.toLowerCase()===expected,{platinum:'#c5ccd5',midnight:'#d8be85',ivory:'#856327',signature:'#c8a84b'}[name]);
    const color=await p.evaluate(()=>charts.evoChart.data.datasets[0].borderColor);
    assert.equal(color.toLowerCase(),{platinum:'#c5ccd5',midnight:'#d8be85',ivory:'#856327',signature:'#c8a84b'}[name]);
    for(const page of pages){
      await go(p,page);
      await check(p,name,page);
      if(page==='overview'&&name!=='signature')await shot(p,'04-'+name);
      if(page==='overview'){
        await p.click('#scoreMini');
        await p.waitForSelector('#diagnostic .factor');
        await p.click('#diagnostic [data-factor=epargne]');
        if(name==='ivory'||name==='signature')await shot(p,'11-diagnostic-'+name);
        await p.keyboard.press('Escape');
        await p.waitForSelector('#modal-health',{state:'hidden'});
      }
      if(name==='ivory'&&['projection','analyse'].includes(page))await shot(p,'05-'+page);
      if(name==='signature'&&page==='evolution')await shot(p,'06-evolution');
    }
    console.log('PASS desktop',name);
  }
  await choose(p,'custom');
  await p.fill('#hex0','x1');
  assert(await p.isDisabled('#themeApply'));
  await p.fill('#hex0','#ffffff');
  assert.match(await p.textContent('#themes [role=alert]'),/Contraste/);
  await p.click('#themeRestore');
  await p.fill('#hex8','#65d5bf');
  await p.fill('#hex3','#81decc');
  await p.fill('#hex4','#a2e3dc');
  await p.waitForFunction(()=>charts.evoChart.data.datasets[0].borderColor==='#65d5bf');
  await shot(p,'07-personnalise');
  await p.check('#themeSync');
  await p.click('#themeApply');
  await p.waitForFunction(()=>/synchronisé/.test(document.querySelector('#themes [role=status]').textContent));
  assert.equal(user.user_metadata.patrimoine_appearance.custom[8],'#65d5bf');
  options.syncFail=true;
  await p.click('#themeApply');
  await p.waitForFunction(()=>/conservé/.test(document.querySelector('#themes [role=status]').textContent));
  await p.click('#themeSignature');
  await p.click('#themeCancel');
  assert.equal(await p.inputValue('#hex8'),'#65d5bf');
  await p.reload();
  await p.waitForFunction(()=>!dataLoad.busy()&&!document.querySelector('.app').inert&&charts.evoChart);
  assert.equal(await p.evaluate(()=>charts.evoChart.data.datasets[0].borderColor),'#65d5bf');
  assert.equal(await p.locator('#modal-evolutionReminder.show').count(),0);
  await p.evaluate(()=>window.refreshAuthUI({user:{id:'another'}}));
  assert.equal(await p.evaluate(()=>document.documentElement.dataset.theme),undefined);
  assert.deepEqual(errors,[]);
  console.log('PASS editor, recalculation, persistence, isolation');
  await context.close();
}
async function mobile(b,mode){
  const {page:p,context,errors}=await open(b,{...devices['iPhone 12'],viewport:{width:390,height:844}},mode);
  p.setDefaultTimeout(25000);
  if(mode==='v2')await shot(p,'08-iphone12');
  await settings(p);
  await shot(p,'09-iphone12-'+mode);
  for(const name of ['midnight','platinum','ivory','signature','custom']){
    await choose(p,name);
    await check(p,name,'theme');
    for(const page of name==='custom'?[]:pages){
      await go(p,page);
      await check(p,name,page);
      if(page==='overview'&&name==='ivory')await shot(p,'10-ivory-'+mode);
    }
  }
  for(const [width,height] of [[320,568],[844,390],[390,844]]){
    await p.setViewportSize({width,height});
    await p.waitForTimeout(240);
    await check(p,'custom','parametres');
    await go(p,'overview');
    await check(p,'custom','overview');
    await settings(p);
  }
  assert.deepEqual(errors,[]);
  await context.close();
  console.log('PASS themes, resize, landscape',mode);
}
(async()=>{
  const b=await (process.env.TEST_ENGINE==='webkit'?webkit:chromium).launch();
  try{
    if(!process.env.MOBILE)await desktop(b);
    if(!process.env.DESKTOP)for(const m of ['v2','classic'])await mobile(b,m);
  }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)})
