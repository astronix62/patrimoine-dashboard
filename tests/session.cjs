// Real SDK, login and application queries. Every remote endpoint is intercepted.
const {chromium,webkit,devices}=require('playwright');
const assert=require('node:assert/strict');
const origin=process.env.TEST_ORIGIN||'http://127.0.0.1:8000';
const fixture=()=>({
  accounts:[{id:1,name:'Courant',balance:4500,type:'banque'},{id:2,name:'Réserve',balance:7500,type:'livret'},{id:3,name:'Fonds',balance:1400,type:'fonds'}],
  account_types:[{value:'fonds',label:'Fonds privé'}],
  transactions:[{id:8,date:'2026-02-01',account_id:1,amount:35,type:'expense',description:'Transport',category:'Trajet'}],
  net_worth_history:[10000,11000,10500,12000,12000].map((total,i)=>({id:i+1,month_date:'2026-0'+(i+1)+'-01',month_label:'Mois '+(i+1),total,account_values:i===4?{1:total-7000,2:7000}:null,livret:7000,banque:total-7000,especes:0})),
  objectives:[{id:11,name:'Projet',target:18000,current:12000,is_main:true,color:'#C8A84B',account_id:null,sort_order:0}],
  settings:[{revenu:2600,budget:1500,goal:22000,currency:'EUR'}],
  profiles:[{prenom:'Lou',situation:'salarie',charges:900,horizon:'moyen'}],
  score_history:[],notification_prefs:[],transaction_categories:[]
});
async function openSession(browser, options={}, device={}) {
  const context=await browser.newContext({viewport:{width:1540,height:784},reducedMotion:'reduce',serviceWorkers:'block',...device});
  if(options.iphone)await context.addInitScript(()=>localStorage.setItem('patrimoine_iphone_ui','v2'));
  const p=await context.newPage(), requests=[], errors=[];
  p.setDefaultTimeout(9000);
  p.on('pageerror',err=>errors.push(err.name+' '+err.message.slice(0,70)));
  const user={id:'11111111-1111-4111-8111-111111111111',email:'lou@example.test',user_metadata:{}};
  const data=options.data||fixture();
  const respond=async route=>{
    const req=route.request(),url=new URL(req.url()), method=req.method();
    if(options.noCharts && url.pathname.includes('chart.umd'))return route.abort();
    if(url.origin===new URL(origin).origin){
      if(options.unavailable?.includes(url.pathname.split('/').pop()))return route.abort();
      return route.continue();
    }
    if(!url.hostname.endsWith('.supabase.co'))return route.abort();
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS,PATCH,DELETE,PUT','access-control-expose-headers':'content-range'};
    const reply=(json,status=200)=>route.fulfill({status,headers,json});
    if(method==='OPTIONS')return reply({});
    const table=url.pathname.split('/').pop();
    requests.push({method,table,time:Date.now()});
    if(url.pathname.startsWith('/auth/')){
      if(table==='token'||(table==='signup'&&user.is_anonymous))return reply({access_token:'local-fixture',refresh_token:'fixture',expires_in:3600,token_type:'bearer',user});
      if(table==='user'){
        if(method==='PUT'){
          if(options.syncFail)return reply({message:'Échec simulé'},403);
          Object.assign(user.user_metadata,req.postDataJSON().data);
        }
        return reply(user);
      }
      return reply({});
    }
    if(method!=='GET' && options.write){
      const result=await options.write(table,method,req.postData()?req.postDataJSON():null,url.searchParams);
      if(result)return reply(result.data,result.status);
    }
    const rows=data[table]||[];
    const wait=options.delay?.[table]??options.latency??0;
    if(wait)await new Promise(r=>setTimeout(r,wait));
    if(options.fail?.[table])return reply({message:'refus simulé',code:'42501'},options.fail[table]);
    if(method!=='GET')return reply([]);
    const start=Number(url.searchParams.get('offset'))||0;
    const chunk=rows.slice(start,start+Math.min(options.limit||1000,Number(url.searchParams.get('limit'))||1000));
    headers['content-range']=(chunk.length?start+'-'+(start+chunk.length-1):'*')+'/'+rows.length;
    return reply(chunk);
  };
  await context.route('**/*',r=>respond(r).catch(()=>r.abort().catch(()=>{})));
  await p.goto(origin);
  if(device.isMobile && !await p.isVisible('#authModal.show'))await p.evaluate(()=>document.getElementById('openAuth').click());
  await p.waitForSelector('#authModal.show');
  const login=async()=>{
    await p.fill('#loginEmail',user.email);
    await p.fill('#loginPassword','fixture-local-123');
    await p.click('#loginBtn');
    await p.waitForFunction(()=>typeof currentUserId==='string');
  };
  return {p,context,requests,errors,data,login,user};
}
async function bench(b,latency,options={}){
  const {p,context,requests,errors,login}=await openSession(b,{latency,...options});
  await p.evaluate(()=>{
    let start;
    const enter=window.onUserLoggedIn;
    window.stats={};
    window.onUserLoggedIn=async user=>{
      start=performance.now();
      await enter(user);
      stats.enter=Math.round(performance.now()-start);
    };
    const observer=new MutationObserver(()=>{
      if(start&&!stats.kpi&&/13\D*400/.test(document.getElementById('kpi-total').textContent))
        stats.kpi=Math.round(performance.now()-start);
    });
    observer.observe(document.querySelector('#page-overview'),{subtree:true,childList:true});
    window.readyMs=()=>Math.round(performance.now()-start);
  });
  await login();
  await p.waitForFunction(()=>stats.enter!==undefined && (!dataLoad.busy() && document.getElementById("loadStatus").hidden));
  await p.evaluate(()=>stats.complete=readyMs());
  const metrics=await p.evaluate(()=>({...stats,score:!!D.scoreBreakdown,plots:Object.keys(charts).length}));
  console.log({latency,...metrics,reads:requests.filter(r=>r.method==='GET').length,errors:errors.map(e=>e.split(' ')[0])});
  await context.close();
  return {...metrics,errors};
}
module.exports={openSession,fixture,bench};
if(require.main===module)(async()=>{
 const b=await chromium.launch();
 try{for(const t of [50,250,800])assert((await bench(b,t)).score);
 await bench(b,30,{fail:{indicators:403}});
 const noCharts=await bench(b,30,{noCharts:true});
 assert(noCharts.score && !noCharts.errors.length && !noCharts.plots);
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exit(1)})
