// Audit du document et des fenêtres, sans soumettre les formulaires.
const {chromium,webkit}=require('playwright');
const {openSession}=require('./session.cjs');
const assert=require('node:assert/strict');
(async()=>{
  const b=await (process.env.TEST_ENGINE==='webkit'?webkit:chromium).launch();
  try{
    const {p,login,user,errors}=await openSession(b);
    await p.evaluate(id=>localStorage.setItem('patrimoine_evolution_monthly_reminder_'+id,
      JSON.stringify({lastShownMonth:localTodayStr().slice(0,7)})),user.id);
    await login();
    await p.waitForFunction(()=>!dataLoad.busy() && !document.querySelector('.app').inert);
    const issues=[];
    for(const [width,height] of [[1024,600],[1280,650],[1366,768],[1440,760],[1440,900],
      [1536,864],[1700,850],[1920,1080],[2560,1440],[1093,614],[1600,800]]){
      await p.setViewportSize({width,height});
      const result=await p.evaluate(async()=>{
        const next=()=>new Promise(requestAnimationFrame);
        await next(); await next();
        const problems=[],scroll={};
        const inspect=(node,name)=>{
          const r=node.getBoundingClientRect();
          if(!r.width)return;
          if(r.left< -1 || r.right>innerWidth+1 || node.scrollWidth>node.clientWidth+2)
            problems.push([name,node.id||node.className,Math.round(r.left),Math.round(r.right),node.scrollWidth-node.clientWidth]);
        };
        for(const page of document.querySelectorAll('.content .page')){
          const name=page.id.slice(5);
          showPage(name);
          await next();
          const doc=document.documentElement;
          const header=document.querySelector('.header');
          scroll[name]=doc.scrollHeight-innerHeight;
          if (scroll[name]>0 && scroll[name]<=5) problems.push([name,'défilement résiduel',scroll[name]]);
          if(doc.scrollWidth>innerWidth+1 || page.getBoundingClientRect().top<header.getBoundingClientRect().bottom-1)problems.push([name,'document']);
          for(const node of page.querySelectorAll('.kpi-card,.panel,.settings-section,.chart-wrap,.page-header,.form-row,.slider-group'))inspect(node,name);
          inspect(header,name);
        }
        showPage('overview');
        const modals=document.querySelectorAll('.modal-overlay');
        for(const dialog of modals){
          const id=dialog.id.slice(6);
          if(id==='health')openHealthDashboard();
          else openModal(id);
          const box=dialog.querySelector('.modal');
          if(!box || !box.clientHeight){problems.push([id,'invisible']);continue}
          inspect(box,id);
          if(box.offsetHeight>innerHeight+1)problems.push([id,'hauteur']);
          const extra=box.scrollHeight-box.clientHeight;
          if(extra || id==='health')scroll['#'+id]=extra;
          if(extra>0 && !/scroll|auto/.test(getComputedStyle(box).overflowY))problems.push([id,'défilement']);
          closeModal(id);
          await Promise.allSettled(dialog.getAnimations({subtree:true}).map(a=>a.finished));
          await next();
          if(dialog.offsetWidth)problems.push([id,'fermeture']);
        }
        return {count:modals.length,scroll,problems};
      });
      console.log(width,height,result.count,JSON.stringify(result.scroll),JSON.stringify(result.problems));
      if(result.problems.length)issues.push([width,height,result.problems]);
    }
    assert.deepEqual(issues,[]);
    assert.deepEqual(errors,[]);
    console.log('PASS géométrie des pages et fenêtres');
  }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)});
