// Deux passages UTC par nuit, y compris les transitions été/hiver et l’année bissextile.
const assert=require('node:assert/strict');
const isolated=require('./isolated.cjs');
isolated(async({a,b,db,at})=>{
 const period=n=>'2024-'+String(n).padStart(2,'0');
 const report=async owner=>JSON.parse((await owner.one('select portable_data() raw')).raw);
 await at('2023-12-31T23:00:00Z');
 await a("insert into accounts(user_id,name,type,balance) values(auth.uid(),'Actif','banque',1)");
 await a("insert into settings(user_id,goal,budget,revenu) values(auth.uid(),50,1,1)");
 await assert.rejects(a("insert into net_worth_history(user_id,month_date,month_label,total) values(auth.uid(),'2023-12-01','Déc. 23',999)"),{code:'42501'});
 for(let m=1;m<=12;m++){
   const k=period(m);
   await a('update accounts set balance=$1',m);
   const before=await report(a);
   assert.equal(before.net_worth_history.length,m);
   const row=before.net_worth_history.at(-1);
   assert.deepEqual([row.month_date,row.phase,row.total],[k+'-01','open',m]);
   const end=new Date(Date.UTC(2024,m,0)).toISOString().slice(0,10);
   for(const hour of [22,23]){
     await at(end+'T'+hour+':00Z');
     await db('select coffre.daily()');
     await a('select ensure_current_month()');
     const expected=m+Number(hour===23||m>=3&&m<10);
     assert.equal((await report(a)).net_worth_history.length,expected);
   }
   const after=await report(a);
   assert.equal(after.net_worth_history.at(-2).phase,'closed');
   assert.equal(after.score_history.length,m);
   assert.equal(after.score_history.at(-1).month,end);
   assert.equal(after.score_history.at(-1).period,k+'-01');
   await b("select revise_month(null,-1,$1,$2,'{}',false)",k+'-01',String(m));
 }
 const initial=await report(a);
 for(let m=1;m<=12;m++){
   const k=period(m),r=(await report(b)).net_worth_history[m-1];
   await b("select revise_month($1,$2,$3,$4,'{}',false)",String(r.id),r.revision,k+'-01',String(100+m));
   const changed=await report(b);
   assert.equal(changed.history_versions.length,m);
   assert.deepEqual(changed.net_worth_history.map(x=>[x.month_date,x.total]),
    Array.from({length:12},(_,i)=>[period(i+1)+'-01',(i<m?100:0)+i+1]));
 }
 assert.deepEqual(await report(a),initial);
 console.log('PASS 12 ouvertures et clôtures, 12 scores, 12 corrections, 29 février, horaires été/hiver, changement d’année et deux propriétaires.');
},false).catch(err=>{console.error(err);process.exitCode=1});
