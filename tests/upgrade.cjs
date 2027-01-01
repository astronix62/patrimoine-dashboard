// Exécuter depuis la racine avec les trois révisions dans l'historique Git.
// Aucun routage Playwright (il désactive le cache HTTP). Le SDK et le SW sont réels.
const {chromium}=require('playwright');
const {fixture}=require('./session.cjs');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs');
const http=require('node:http');
const {once}=require('node:events');
const {extname}=require('node:path');
const previous='4d82b41', incident='f56214b', candidate='local';
const prefix='/patrimoine-dashboard/';
const user={id:'11111111-1111-4111-8111-111111111111',email:'upgrade@example.test',user_metadata:{}};
const data=fixture();
data.transaction_categories=[{label:'Trajet'}];
data.net_worth_history=Array.from({length:48},(_,i)=>{
  const month=new Date(Date.UTC(2022,i,1)).toISOString().slice(0,7);
  const total=8000+100*i;
  return {id:i+1,month_date:month+'-01',month_label:month,total,banque:total-7000,livret:7000,especes:0,
    account_values:i<24?null:{1:total-7000,2:7000}};
});
data.transactions=Array.from({length:503},(_,i)=>({...data.transactions[0],id:i+1,date:data.net_worth_history[i%48].month_date}));
const preference=JSON.stringify({name:'midnight',custom:Array(12).fill('#222222'),at:1});
let version=previous,base,blocked=false,empty=false;
const hits=[],writes=[],errors=[],reads=[];
const load=(v,file)=>v===candidate?fs.readFileSync(file):execFileSync('git',['show',v+':'+file]);
const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,base);
  const table=url.pathname.split('/').pop();
  const reply=body=>{
    res.writeHead(200,{'Cache-Control':'no-store','Content-Type':'application/json'});
    res.end(JSON.stringify(body));
  };
  if(url.pathname.startsWith('/auth/v1/')){
    if(table==='token')return reply({access_token:'local-fixture',refresh_token:'fixture',expires_in:3600,token_type:'bearer',user});
    return reply(table==='user'?user:{});
  }
  if(url.pathname.startsWith('/rest/v1/') && Object.hasOwn(data,table)){
    if(req.method!=='GET'){writes.push(table);return reply([])}
    reads.push(table);
    if(blocked && table==='accounts'){
      res.writeHead(403,{'Cache-Control':'no-store','Content-Type':'application/json'});
      return res.end('{"code":"42501","message":"refus simulé"}');
    }
    const rows=empty?[]:data[table], start=Number(url.searchParams.get('offset'))||0;
    const chunk=rows.slice(start,start+(Number(url.searchParams.get('limit'))||500));
    res.setHeader('content-range',(chunk.length?start+'-'+(start+chunk.length-1):'*')+'/'+rows.length);
    return setTimeout(()=>reply(chunk),blocked && table==='settings'?900:10+Object.keys(data).indexOf(table)*25);
  }
  const file=url.pathname.slice(prefix.length)||'index.html';
  const type=types[extname(file)];
  if(!url.pathname.startsWith(prefix)||!type||!/^([\w-]+\/)?[\w.-]+$/.test(file)){res.writeHead(404);res.end();return}
  hits.push([version,file]);
  let body=load(version,file);
  if(file==='index.html'){
    body=body.toString().replace(/const SUPABASE_URL = "[^"]+";/,'const SUPABASE_URL = "'+base+'";')
      .replace(/const SUPABASE_ANON_KEY = "[^"]+";/,'const SUPABASE_ANON_KEY = "local";');
    assert(!body.includes('.supabase.co'));
    res.setHeader('Content-Security-Policy',"connect-src 'self'; form-action 'self'");
  }
  res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'public, max-age=600'});
  res.end(body);
});
async function tab(context,documentPath=''){
  const p=await context.newPage();
  p.setDefaultTimeout(14000);
  p.on('pageerror',err=>errors.push(err.name+':'+(err.message.match(/\b(quietWorkspace|configurePlotMotion|cancelWorkspaceMotion|enterWorkspace|resetPlots)\b/)?.[0]||'other')));
  await p.goto(base+prefix+documentPath);
  return p;
}
async function login(p){
  await p.fill('#loginEmail',user.email);
  await p.fill('#loginPassword','fixture-local-123');
  await p.click('#loginBtn');
}
async function ready(p){
  await p.waitForFunction(()=>currentUserId && !dataLoad.busy() && document.getElementById('loadStatus').hidden &&
    !document.querySelector('.app').inert && !document.querySelector('#authModal.show') && charts.evoChart?.width>0);
  assert.deepEqual(await p.evaluate(()=>[getTotal(),D.history.length,D.transactions.length,D.accountTypes.some(t=>t.value==='fonds'),
    D.txCategories.includes('Trajet'),D.settings.currency,!!D.scoreBreakdown,!!headerDate.textContent,!!quoteText.textContent,
    document.documentElement.dataset.theme]),[13400,48,503,true,true,'EUR',true,true,true,'midnight']);
  assert.deepEqual(errors,[]);
}
async function shoot(p,name){
  if(process.env.P0_SHOTS)await p.screenshot({path:process.env.P0_SHOTS+'/'+name+'.png'});
}
(async()=>{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  base='http://127.0.0.1:'+server.address().port;
  const b=await chromium.launch({args:['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  try{
    const options={viewport:{width:1868,height:952},reducedMotion:'reduce',serviceWorkers:'allow'};
    const context=await b.newContext(options);
    const old=await tab(context);
    await old.waitForSelector('#authModal.show');
    await old.evaluate(({id,preference})=>{
      localStorage.setItem('patrimoine:apparence:v1:'+id,preference);
      localStorage.setItem('patrimoine_evolution_monthly_reminder_'+id,JSON.stringify({lastShownMonth:localTodayStr().slice(0,7)}));
    },{id:user.id,preference});
    await login(old);
    await ready(old);
    await old.evaluate(()=>pendingScore);
    await old.waitForFunction(()=>!!navigator.serviceWorker.controller);
    const saved=await old.evaluate(()=>D.scoreBreakdown.score);
    console.log('PASS 4d82b41, session, préférences, 48 mois, 503 opérations, SW actif');
    version=incident;
    const firstRead=reads.length;
    const firstWrite=writes.length;
    // L'URL du document change. Les sous-ressources restent fraîches dans le cache.
    const broken=await tab(context,'index.html');
    await broken.waitForFunction(()=>currentUserId && !dataLoad.busy() && document.querySelectorAll('#loadStatus button').length===3);
    await broken.waitForSelector('.toast');
    assert.deepEqual(hits.filter(([v,f])=>v===incident && ['plots.js','workspace.js'].includes(f)),[]);
    assert(errors.includes('ReferenceError:quietWorkspace'));
    assert.deepEqual([...new Set(reads.slice(firstRead))].sort(),Object.keys(data).sort());
    assert.equal(writes.length,firstWrite);
    assert(await broken.evaluate(()=>{
      const inaccessible=read=>{try{read();return false}catch(e){return e instanceof ReferenceError}};
      return [()=>charts,()=>CURRENCY_MAP,()=>DEFAULT_ACCOUNT_TYPES,()=>DEFAULT_TX_CATEGORIES].every(inaccessible);
    }));
    assert.deepEqual(await broken.evaluate(()=>[!!navigator.serviceWorker.controller,
      Object.keys(dataLoad.state).filter(k=>dataLoad.state[k]==='error'),D.accounts.length,
      document.getElementById('kpi-total').textContent,headerDate.textContent,quoteText.textContent,
      insightsList.textContent.includes('saine')]),[true,['settings','accountTypes','txCategories'],3,'—','','',true]);
    console.log('PASS reproduction f56214b, cache HTTP réel, 3 erreurs locales et Insights incorrect');
    await shoot(broken,'01-incident');
    empty=true;
    const blank=await tab(context,'?vide');
    await blank.waitForFunction(()=>currentUserId && !dataLoad.busy() && dataLoad.state.settings==='empty');
    assert.deepEqual(await blank.evaluate(()=>Object.keys(dataLoad.state).filter(k=>dataLoad.state[k]==='error')),
      ['accountTypes','txCategories']);
    await blank.close();
    empty=false;
    console.log('PASS même cache avec compte vide, deux erreurs locales sans devise enregistrée');
    errors.length=0;
    const fresh=await b.newContext({...options,storageState:await context.storageState()});
    const clean=await tab(fresh);
    await ready(clean);
    console.log('PASS f56214b sans cache, même session historique');
    version=candidate;
    blocked=true;
    const before=reads.length;
    await clean.reload();
    await clean.waitForSelector('#loadStatus button');
    assert.equal(await clean.textContent('#kpi-total'),'—');
    assert.match(await clean.textContent('#insightsList'),/indisponible/);
    blocked=false;
    await clean.evaluate(()=>{
      document.querySelector('#loadStatus button').click();
      void dataLoad.load(['accounts']);
    });
    await ready(clean);
    assert.equal(reads.slice(before).filter(t=>t==='accounts').length,2);
    await fresh.close();
    console.log('PASS mise à niveau depuis f56214b, refus, latence, reprise concurrente dédupliquée');
    for(const baseline of ['582083b','d41614d','d1751b3']){
    version=baseline;
    const prior=await b.newContext({...options,storageState:await context.storageState()});
    const existing=await tab(prior);
    await ready(existing);
    await existing.waitForFunction(()=>!!navigator.serviceWorker.controller);
    assert.equal(await existing.locator('#capitalDesk').count(),baseline==='582083b'?0:1);
    const copies={['patrimoine_history_account_values_'+user.id]:'{"2022-01-01":{"1":0,"2":null}}',
      ['patrimoine_score_history_'+user.id]:'[{"month":"2022-01-15","score":43}]'};
    await existing.evaluate(c=>Object.entries(c).forEach(([k,v])=>localStorage.setItem(k,v)),copies);
    version=candidate;
    await existing.reload();
    await ready(existing);
    assert(await existing.evaluate(c=>Object.entries(c).every(([k,v])=>localStorage.getItem(k)===v),copies));
    await existing.evaluate(()=>showPage('comptes'));
    await existing.waitForSelector('.pillar');
    await existing.evaluate(()=>showPage('analyse'));
    await existing.waitForSelector('#historyRows tr');
    assert.equal(await existing.evaluate(()=>charts.catChart.config.type),'doughnut');
    await prior.close();
    console.log('PASS mise à niveau',baseline,'SW actif, compte existant, temple et analyse');
    }
    const updated=await tab(context,'?mise-a-jour');
    await ready(updated);
    for(const f of ['plots.js','workspace.js','loading.js','desktop-auth.js','settings.js','workspace.css','settings.css']){
      assert(hits.some(([v,file])=>v===candidate && file===f),f);
    }
    assert.equal(await updated.evaluate(()=>D.scoreBreakdown.score),saved);
    assert(await updated.evaluate(()=>!!navigator.serviceWorker.controller));
    assert.equal(await old.evaluate(()=>getTotal()),13400);
    await updated.close();
    await old.reload();
    await ready(old);
    assert(await old.evaluate(()=>!dataLoad.busy()));
    await old.close();
    await broken.reload();
    await ready(broken);
    const p=broken;
    await shoot(p,'02-reprise');
    console.log('PASS passage direct et reprise après incident, onglets rechargés, préférences et score conservés');
    await p.emulateMedia({reducedMotion:'no-preference'});
    for(let i=0;i<5;i++){
      await p.click('#logoutBtn');
      await p.waitForSelector('#authModal.show');
      assert.deepEqual(await p.evaluate(()=>[currentUserId,D.accounts.length,Object.keys(charts).length]),[null,0,0]);
      await login(p);
      await p.waitForSelector('.desktop-welcome:not([hidden])');
      await ready(p);
      await p.waitForSelector('.desktop-welcome',{state:'hidden'});
      await p.waitForFunction(()=>!workspaceAnimations.size);
      assert.equal(await p.evaluate(()=>D.scoreBreakdown.score),saved);
      for(const page of ['evolution','analyse','objectifs','projection','comptes','parametres','overview']){
        await p.click('.nav-tabs [data-nav='+page+']');
        await p.waitForSelector('#page-'+page+'.active');
        if(page==='projection'){
          await p.click('[data-type=objectifs].proj-type-tab');
          await p.fill('#durationMonths','35');
          await p.press('#durationMonths','Tab');
          await p.waitForFunction(()=>charts.goalSimChart?.width && charts.goalSimChart.data.labels.at(-1)==='M35');
          assert(!/NaN|Infinity/.test(await p.textContent('#goalSimResult')));
        }
        await p.waitForFunction(()=>!workspaceAnimations.size && getComputedStyle(document.querySelector('.page.active')).opacity==='1');
        assert.equal(await p.locator('#loadStatus:visible,.toast.error,.page.active .plot-state').count(),0,page);
      }
      assert.equal(await p.evaluate(id=>localStorage.getItem('patrimoine:apparence:v1:'+id),user.id),preference);
      assert.deepEqual(errors,[]);
    }
    assert(writes.every(t=>t==='score_history'));
    console.log('PASS 5 reconnexions, 7 rubriques, simulateur, aucune écriture de solde, mouvement ou réglage');
    await context.close();
  }finally{await b.close();server.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
