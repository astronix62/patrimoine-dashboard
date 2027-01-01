const {chromium,webkit}=require('playwright');
const {start,capture,sample}=require('./capital.cjs');
const assert=require('node:assert/strict');

async function clearance(p){
  const result=await p.evaluate(()=>{
    const row=document.querySelector('.colonnade'),motto=document.querySelector('.capital-motto');
    const box=n=>n.getBoundingClientRect(),center=r=>r.left+r.width/2;
    const rects=[],problems=[];
    let clearance=Infinity;
    for(const col of row.querySelectorAll('.pillar')){
      const label=col.querySelector('.pillar-amount'),cap=box(col.querySelector('.cap'));
      const r=box(label),a=D.accounts.find(x=>String(x.id)===col.dataset.account);
      const plaque=col.querySelector('.plaque');
      if(label.textContent!==fmt(a.balance)||plaque.textContent!==a.name||box(plaque).top<box(col.querySelector('.base')).bottom-1)problems.push('association');
      const space=r.top-box(row).top;
      clearance=Math.min(clearance,space);
      if(!r.width||space<0||r.top<=box(motto).bottom||r.bottom>=cap.top||Math.abs(center(r)-center(cap))>1)problems.push(['vertical',space,r.bottom-cap.top]);
      if(label.scrollWidth>label.clientWidth+1||r.left<box(col).left||r.right>box(col).right||parseFloat(getComputedStyle(label).fontSize)<12)problems.push(['largeur',r.width,label.scrollWidth]);
      if(rects.some(b=>r.left<b.right&&r.right>b.left))problems.push('chevauchement');
      rects.push(r);
    }
    return {clearance,problems,width:innerWidth,count:rects.length};
  });
  assert.deepEqual(result.problems,[],JSON.stringify(result));
  assert(result.count>0);
  return result.clearance;
}
module.exports={clearance};

if(require.main===module)(async()=>{
  const b=await (process.env.TEST_ENGINE==='webkit'?webkit:chromium).launch();
  try{
    const data=sample();
    data.accounts[0].balance=4898.57;
    const {p,errors,requests}=await start(b,{data},{viewport:{width:1868,height:952}});
    await p.evaluate(()=>showPage('comptes'));
    await p.waitForSelector('.pillar');
    const before=requests.length;
    const orders=['asc','desc','center'];
    for(const order of orders){
      await p.selectOption('#templeOrder',order);
      await capture(p,'Temple-'+(process.env.BASELINE?'avant':'apres')+'-'+order);
    }
    if(process.env.BASELINE)return;
    const tests=[];
    for(const [width,height] of [[1868,952],[1920,1080],[1440,900],[1366,768],[1280,720],[1024,600],[820,550]]){
      await p.setViewportSize({width,height});
      for(let n=1;n<=5;n++){
        await p.evaluate(n=>{
          D.accounts=Array.from({length:n},(_,i)=>({id:i+1,name:'Compte de démonstration au nom très long '+i,balance:[999999999999.99,999999999999.99,1234567.89,6.51,.01][i],type:'banque'}));
          renderComptes();
        },n);
        for(const order of orders){
          await p.selectOption('#templeOrder',order);
          tests.push(await clearance(p));
          if(n===5&&order==='center'&&[820,1868].includes(width))await capture(p,'Temple-long-'+width,{fullPage:true});
        }
      }
    }
    await p.setViewportSize({width:1366,height:768});
    for(const theme of ['platinum','midnight','ivory','signature']){
      await p.evaluate(t=>{
        document.querySelector('[name=theme][value='+t+']').click();
        renderComptes();
      },theme);
      assert.equal(await p.evaluate(()=>document.documentElement.dataset.theme||'signature'),theme);
      await p.hover('.pillar.gold');
      tests.push(await clearance(p));
    }
    await p.emulateMedia({reducedMotion:'no-preference'});
    await p.selectOption('#templeOrder','desc');
    await p.waitForTimeout(900);
    tests.push(await clearance(p));
    assert.deepEqual(errors,[]);
    assert.equal(requests.length,before);
    console.log('PASS',tests.length,'cas. Espace minimal sous la corniche',Math.min(...tests),'px');
  }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)});
