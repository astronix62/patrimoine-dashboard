const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {start}=require('./capital.cjs');
const isolated=require('./isolated.cjs');
isolated(async({a,A,db})=>{
 const browser=await chromium.launch();
 try{
  const {p,errors}=await start(browser);
  await a(`insert into accounts(id,user_id,name,balance,type) overriding system value values
   (1,auth.uid(),'Test',42.71,'banque'),(2,auth.uid(),'Autre',-33.01,'especes'),(3,auth.uid(),'Livret',205.87,'livret');
   insert into profiles(id) values(auth.uid());insert into settings(user_id) values(auth.uid());
   insert into objectives(id,user_id,name,target,current,is_main) overriding system value values(1,auth.uid(),'Cible',300,75,true)`);
  let count=0;
  for(let mode=0;mode<5;mode++){
    if(mode===1)await db(`insert into net_worth_history(user_id,month_label,month_date,total)
      select $1,'Essai','2021-01-01'::date+i*interval '1 month', 10+(i*101%7)*54.33 from generate_series(0,22) i`,A);
    await a('update objectives set is_main=$1,account_id=$2',mode!==0,[null,'1','__total__',null,null][mode]);
    await a('update settings set revenu=$1,budget=$2,goal=$3',[0,500,1300,50,0][mode],mode===0?0:63.12,mode===0?0:900);
    if(mode===3)await a("update accounts set type='livret' where id=2");
    if(mode===4)await a("update accounts set balance=-34.67 where id=1");
    const values=JSON.parse((await a.one('select portable_data() data')).data);
    await p.evaluate(d=>{
      D.accounts=d.accounts;D.history=d.net_worth_history;D.objectives=d.objectives.map(o=>({...o,isMain:o.is_main,
        current:o.account_id==='__total__'?getTotal():o.account_id?D.accounts.find(a=>String(a.id)===o.account_id).balance:o.current}));
      D.settings=d.settings[0];
    },values);
    for(const sit of ['etudiant','salarie','independant','retraite','sans_emploi','unknown'])for(const horizon of ['court','long','moyen']){
      const charges=mode===2?120:0;
      await a('update profiles set situation=$1,horizon=$2,charges=$3',sit,horizon,charges);
      const server=(await db.one("select coffre.score($1) as score",A)).score;
      const browserValue=await p.evaluate(profile=>{
        D.profile=profile;renderOverview();
        const b=D.scoreBreakdown;
        return {score:b.score,dimensions:[b.pctGoal,b.pctEpargne,b.pctCoussin,b.pctRegularite,b.pctDiversite],weights:Object.values(b.weights)};
      },{situation:sit,horizon,charges});
      assert.equal(browserValue.score,server.score);
      for(const field of ['dimensions','weights'])server[field].forEach((v,i)=>assert(Math.abs(browserValue[field][i]-v)<1e-10));
      assert.equal((await db.one('select details from coffre.pending where user_id=$1',A)).details.score,server.score);
      count++;
    }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS parity calcScore client/PostgreSQL',count);
 } finally{await browser.close()}
}).catch(e=>{console.error(e);process.exitCode=1});
