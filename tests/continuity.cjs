const {chromium,webkit}=require('playwright');
const {start,capture}=require('./capital.cjs');
const {fixture}=require('./session.cjs');
const assert=require('node:assert/strict');

(async()=>{
 const b=await (process.env.TEST_ENGINE==='webkit'?webkit:chromium).launch();
 try{
  const data=fixture();
  const day=(offset,d=1)=>new Date(Date.UTC(new Date().getFullYear(),new Date().getMonth()+offset,d)).toISOString().slice(0,10);
  data.net_worth_history=[[-11,1000,{1:0,2:1000}],[-10,1100,{1:100,2:1000}],
   [-7,1220,null],[-6,1310,{1:500,2:810}],[-5,1250,{2:1250}],
   [-3,1430,{1:750,2:680}],[-2,1600,{1:920,2:680}],[-1,1530,{1:710,2:820}]]
   .map(([i,total,account_values],j)=>({id:j+1,month_date:day(i),month_label:day(i).slice(0,7),
    total,complete:!!account_values,account_values}));
  data.score_history=[[-10,1,65],[-10,15,67],[-9,15,63],[-8,1,61],[-7,1,72],[-6,1,77],[-3,1,73],[-2,1,78],[-1,1,80]]
    .map(([i,d,score])=>({month:day(i,d),score,...(i>=-7?{method:'monthly'}:{})}));
  const {p,errors}=await start(b,{data},{viewport:{width:1868,height:952}});
  const ref=process.env.BASELINE?'avant':'apres';
  await p.waitForFunction(()=>charts.evoChart?.width);
  if(!process.env.BASELINE)assert.deepEqual(await p.evaluate(()=>charts.evoChart.data.datasets[0].bridges),[[1,4],[6,8]]);
  await p.evaluate(()=>showPage('evolution'));
  await p.waitForFunction(()=>charts.evoDetailChart?.width);
  await p.waitForTimeout(140);
  await capture(p,'Evolution-'+ref);
  if(!process.env.BASELINE){
    const details=await p.evaluate(()=>{
      const c=charts.evoDetailChart,strokes=[],stroke=c.ctx.stroke;
      c.ctx.stroke=function(...args){
        if(this.getLineDash().join(',')==='4,4')strokes.push(this.strokeStyle);
        return stroke.apply(this,args);
      };
      c.draw();
      c.ctx.stroke=stroke;
      return {strokes,labels:c.data.labels,series:c.data.datasets.map((s,i)=>({
        label:s.label,bridges:s.bridges,data:s.data,drawn:c.getDatasetMeta(i).data.filter(pt=>!pt.skip).length
      }))};
    });
    const [total]=details.series;
    assert.equal(details.strokes.length,3);
    assert.deepEqual(total.data,[1000,1100,null,null,1220,1310,1250,null,1430,1600,1530]);
    assert.deepEqual(total.bridges,[[1,4],[6,8]]);
    assert.equal(total.drawn,8);
    assert.equal(details.labels.length,11);
    for(let n=0;n<11;n++)
      assert.equal(details.labels[n],await p.evaluate(d=>integrity.monthText(d),day(n-11)));
    const account=details.series.find(s=>s.label==='Courant');
    assert.equal(account.data[0],0);
    assert.equal(account.drawn,6);
    assert.deepEqual(account.bridges,[[1,5]]);
    assert.deepEqual(details.series.find(s=>s.label==='Réserve').bridges,[[1,5],[6,8]]);
    assert.deepEqual(details.series.find(s=>s.label==='Fonds').bridges,[]);
    const [known,gap]=await p.evaluate(()=>{
      const c=charts.evoDetailChart,r=c.canvas.getBoundingClientRect();
      return [[1,1100],[2,1140]].map(([i,v])=>[r.left+c.scales.x.getPixelForValue(i),r.top+c.scales.y.getPixelForValue(v)]);
    });
    await p.mouse.move(...known);await p.waitForTimeout(75);
    assert.deepEqual(await p.evaluate(()=>charts.evoDetailChart.tooltip.dataPoints.map(t=>t.raw).sort((a,b)=>a-b)),[100,1000,1100]);
    await p.mouse.move(...gap);await p.waitForTimeout(120);
    assert.equal(await p.evaluate(()=>charts.evoDetailChart.tooltip.getActiveElements().length),0);
    assert.deepEqual(await p.evaluate(()=>[[],[0],[1,2],[null,null,1,null]].map(v=>integrity.bridges(v))),[[],[],[],[]]);
  }
  await p.evaluate(()=>openHealthDashboard());await p.waitForSelector('.history-point');
  await capture(p,'Sante-'+ref);
  const height=await p.locator('.diagnostic-history').evaluate(n=>n.offsetHeight);
  console.log('hauteur',height);
  if(process.env.BASELINE)return;
  assert.equal(await p.locator('.history-point').count(),9);
  assert.equal(await p.locator('.history-gap').count(),2);
  assert(height>=190 && height<=214);
  const mid=await p.locator('.history-gap').last().evaluate(n=>{
    const r=n.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];
  });
  const read=()=>p.locator('.diagnostic-history output').textContent();
  const text=await read();
  await p.mouse.click(...mid);
  assert.equal(await read(),text);
  await p.locator('.history-plot input').press('ArrowLeft');
  assert.match(await read(),/78\/100/);
  for(const n of [2,1,0]){
    await p.evaluate(n=>{D.scoreHistory=D.scoreHistory.slice(0,n);renderHealthDashboard()},n);
    assert.equal(await p.locator('.history-point').count(),n);
    assert.equal(await p.locator('.history-plot polyline').count(),n===2?1:0);
    assert.equal(await p.locator('.history-gap').count(),0);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS tracés, mesures et infobulles, zéro, absences, réactivation, 2 fréquences, sélection et clavier');
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)});
