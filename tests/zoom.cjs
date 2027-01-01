// Test facultatif avec Chromium complet. Le navigateur calcule le zoom à
// partir des préférences d'un profil neuf, isolé pour chaque échelle.
const {chromium}=require('playwright');
const {openSession}=require('./session.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');

(async()=>{
  for(const zoom of [.8,1,1.25]){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'patrimoine-zoom-'));
    fs.mkdirSync(path.join(dir,'Default'));
    fs.writeFileSync(path.join(dir,'Default','Preferences'),JSON.stringify({
      partition:{default_zoom_level:{x:Math.log(zoom)/Math.log(1.2)}}
    }));
    const context=await chromium.launchPersistentContext(dir,{
      executablePath:process.env.CHROMIUM_BIN||'/usr/bin/chromium',headless:true,
      env:{...process.env,HOME:dir},serviceWorkers:'block',
      viewport:{width:1366,height:768},reducedMotion:'reduce'
    });
    try{
      const {p,login,user,errors}=await openSession({newContext:()=>context});
      await p.evaluate(id=>localStorage.setItem('patrimoine_evolution_monthly_reminder_'+id,
        JSON.stringify({lastShownMonth:localTodayStr().slice(0,7)})),user.id);
      await login();
      await p.waitForFunction(()=>!dataLoad.busy() && !document.querySelector('.app').inert);
      await p.evaluate(()=>{showPage('projection');switchProjType('objectifs')});
      await p.waitForFunction(()=>Math.abs(charts.goalSimChart.width-goalSimChart.parentNode.clientWidth)<2 &&
        Math.abs(charts.goalSimChart.height-goalSimChart.parentNode.clientHeight)<2);
      const info=await p.evaluate(()=>[innerWidth,innerHeight,document.documentElement.scrollWidth,
        goalSimChart.getBoundingClientRect().bottom,goalSimResult.getBoundingClientRect().bottom,devicePixelRatio]);
      console.log(zoom,info);
      assert(Math.abs(info[5]-zoom)<.001 && Math.abs(1366/zoom-info[0])<1);
      assert(info[2]<=info[0]+1 && info[3]<=info[1]+1 && info[4]<=info[1]+1);
      await p.evaluate(()=>showPage('comptes'));
      await p.waitForSelector('.pillar');
      for(const order of ['asc','center','desc']){
        await p.selectOption('#templeOrder',order);
        await require('./temple-labels.cjs').clearance(p);
      }
      assert.deepEqual(errors,[]);
    }finally{
      await context.close();
      fs.rmSync(dir,{recursive:true,force:true});
    }
  }
  console.log('PASS zoom natif Chromium');
})().catch(err=>{console.error(err);process.exit(1)});
