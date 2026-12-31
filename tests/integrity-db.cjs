const assert=require('node:assert/strict');
const isolated=require('./isolated.cjs');
isolated(async({a,b,A,B,db,connect,at,tables})=>{
 const a2=await connect(A),sys=await connect();
 const daily=()=>db('select coffre.daily()');
 const get=(date,q=a)=>q.one('select * from net_worth_history where month_date=$1',date);
 const dec='2023-12-01',jan='2024-01-01',oct='2023-10-01',nov='2023-11-01';
 const initial=await get(oct);
 await a("insert into accounts(id,user_id,name,type,balance) overriding system value values (1,auth.uid(),'Test','banque',10.10),(2,auth.uid(),'Livret','livret',5)");
 await b("insert into accounts(id,user_id,name,type,balance) overriding system value values (3,auth.uid(),'Autre','banque',15)");
 assert.equal((await get(dec)).phase,'open');
 await a("update accounts set balance=11.11 where id=1");
 assert.equal((await get(dec)).total,'16.11');
 const tx="insert into transactions(user_id,account_id,account_name,description,date,amount,type) values(auth.uid(),2,'Livret','Test','2023-10-01',5,'income')";
 await assert.rejects(a(tx),/Mouvement atomique/);
 await db(tx.replace('auth.uid()','$1'),A);
 await assert.rejects(a("update transactions set amount=1"),/Mouvement atomique/);
 await a("insert into objectives(id,user_id,name,target,current,is_main,account_id) overriding system value values(1,auth.uid(),'Cible',100,10,true,'1')");
 await a("insert into settings(user_id,revenu,budget,currency) values(auth.uid(),100,60,'EUR')");
 await a("insert into profiles(id,horizon,situation) values(auth.uid(),'long','etudiant')");
 await a("insert into notification_prefs(user_id) values(auth.uid());insert into transaction_categories(user_id,label) values(auth.uid(),'Test');insert into account_types(user_id,value,label) values(auth.uid(),'test','Test')");
 await at('2023-12-31T22:59:59Z');
 await a('update accounts set balance=15.70 where id=1');
 await at('2023-12-31T23:00:00Z');
 await a('update accounts set balance=20 where id=1');
 const frozen=await get(dec);
 assert.equal(frozen.phase,'closed');assert.equal(frozen.account_values[1],'15.70');
 assert.equal((await get(jan)).total,'25.00');
 await Promise.all([daily(),sys('select coffre.daily()')]);await daily();
 assert.equal((await get(dec,b)).phase,'closed');
 assert.equal((await a('select * from score_history')).length,3);
 assert.equal((await a.one('select method from score_history where period=$1',dec)).method,'calcScore-d41614d');
 assert.equal((await b('select * from score_history')).length,1);
 for(const sql of [
  "update accounts set name='Renommé' where id=1","update accounts set type='livret' where id=1",
  "insert into accounts(id,user_id,name,type,balance) overriding system value values(4,auth.uid(),'Nouveau','livret',0)",
  "update accounts set balance=0 where id=2","select archive_account('2',true)","select archive_account('2',false)",
  "select archive_account('2',true)","update settings set revenu=120"]){
   await a(sql);assert.deepEqual(await get(dec),frozen);assert.deepEqual(await get(oct),initial);
 }
 assert.equal((await a('select * from transactions')).length,1);
 assert.equal((await get(jan)).account_values[2],undefined);
 await assert.rejects(a("select archive_account('1',true)"));
 await assert.rejects(a("update accounts set balance=50 where id=2"));
 await assert.rejects(a("delete from accounts where id=2"));
 await assert.rejects(a("delete from transactions where account_id=2"));
 await assert.rejects(a("insert into transactions(user_id,account_id) values(auth.uid(),3)"));
 assert.equal((await b('select * from accounts where id=2')).length,0);
 for(const t of [...tables,'history_versions','automation_events']){
   const key=t==='profiles'?'id':'user_id';
   assert.equal((await b(`select * from ${t} where ${key}=$1`,A)).length,0);
   await assert.rejects(b(`insert into ${t}(${key}) values($1)`,A));
 }
 await assert.rejects(b("select archive_account('2',false)"));
 const anon=await connect();
 await anon('set role anon');
 for(const stmt of ['select portable_data()', 'select * from public.history_versions', 'select * from public.automation_events',
   "select archive_account('2',false)",'select coffre.daily()', "select revise_month('1',0,'2023-10-01',null,'{}',false)"]){
    await assert.rejects(anon(stmt),{code:'42501'});
 }
 assert.equal((await b('select * from automation_events where user_id=$1',A)).length,0);
 assert(!(await b.one('select portable_data() raw')).raw.includes('Renommé'));
 await assert.rejects(b('select coffre.daily()'));
 await assert.rejects(b('select coffre.score($1)',A));
 await assert.rejects(b("update net_worth_history set total=0"));
 await assert.rejects(a("delete from score_history"));
 assert.equal((await a('update accounts set balance=8 where id=3 returning id')).length,0);
 const revise=async(q,row,v={},amount=row.total,restore=null,complete=false)=>
   (await q.one('select revise_month($1,$2,$3,$4,$5,$6,$7) ok',String(row.id),row.revision,row.month_date,amount,JSON.stringify(v),complete,restore)).ok;
 assert.equal(await revise(a,initial),false);
 assert.equal((await a('select * from history_versions')).length,0);
 await assert.rejects(revise(b,initial,{3:'30'}));
 await assert.rejects(revise(a,initial,{3:'30'}));
 await assert.rejects(revise(a,initial,{1:'2'},'220',null,true));
 await a('begin');await revise(a,initial,{1:'2.50'});
 await assert.rejects(revise(a2,initial,{1:'3'}),{code:'40001'});
 await a('commit');
 await assert.rejects(revise(a2,initial,{1:'4'}),{code:'40001'});
 const changed=await get(oct);
 assert.deepEqual(changed.account_values,{1:'2.50',91:'1.20'});
 assert.equal(changed.total,initial.total);
 assert.equal((await b('select * from history_versions')).length,0);
 await assert.rejects(revise(b,changed,{},'220',0));
 assert(await revise(a,changed,{},'220',0));
 assert.deepEqual((await get(oct)).account_values,initial.account_values);
 assert.equal((await a('select * from history_versions')).length,2);
 const totalOnly=await get(nov);
 assert.equal(await revise(a,totalOnly),false);
 assert.deepEqual(await get(nov),totalOnly);
 assert.deepEqual(await get(dec),frozen);
 await a("select revise_month(null,-1,'2023-09-01','14.59','{}',false)");
 const manual=await get('2023-09-01');
 assert.equal(manual.total,'14.59');assert(!manual.complete);
 const current=await get(jan);
 await revise(a,current,{1:'99'},'99');
 const protectedMonth=await get(jan);
 await a('update accounts set balance=70 where id=1');
 assert.deepEqual(await get(jan),protectedMonth);
 await at('2024-02-29T22:59:59Z');await daily();
 assert.deepEqual(await get(jan),protectedMonth);
 await at('2024-02-29T23:00:01Z');
 await db(`create function inject() returns trigger language plpgsql as $$begin if new.user_id='${A}' then raise exception 'test';end if;return new;end$$;
 create trigger inject before insert on score_history for each row execute function inject()`);
 await daily();
 assert.equal((await get('2024-02-01')).phase,'open');
 assert.equal((await get('2024-02-01',b)).phase,'closed');
 assert.equal((await a.one("select outcome from automation_events where period='2024-03-01' and task='cycle'")).outcome,'failed');
 await db('alter table score_history disable trigger inject');await daily();
 assert.equal((await get('2024-02-01')).phase,'closed');
 assert.equal((await a("select * from score_history where month='2024-02-29'")).length,1);
 for(const [t,m] of [['2024-03-31T00:59Z',3],['2024-03-31T01:01Z',3],['2024-03-31T22:00Z',4],['2024-10-27T00:59Z',10],['2024-10-27T01:01Z',10],['2024-10-31T22:30Z',10],['2024-10-31T23:01Z',11]]){
    await at(t);await daily();
    assert.equal((await a.one("select extract(month from month_date)::int m from net_worth_history where phase='open'")).m,m);
 }
 assert.equal(await get('2024-05-01'),undefined);
 assert.equal((await a.one("select outcome from automation_events where task='close' and period='2024-05-01'")).outcome,'missing');
 assert.deepEqual(await get(dec),frozen);
 const mutation=async(op,items,prev)=>a('select apply_movements($1,$2,$3,$4)',crypto.randomUUID(),op,JSON.stringify(items),prev?JSON.stringify(prev):null);
 const item={account_id:1,amount:6.42,type:'income',date:'2024-11-02',category:'Test',description:'Essai'};
 await mutation('add',[item]);
 const id=(await a.one("select id from transactions where description='Essai'")).id;
 const currentMonth=()=>get('2024-11-01');
 assert.equal((await currentMonth()).total,'76.42');
 await assert.rejects(a("delete from transactions where account_id=1"));
 await mutation('edit',[{...item,amount:10}],{...item,id});
 assert.equal(Number((await currentMonth()).total),80);
 await mutation('delete',[],{...item,id,amount:10});
 assert.equal(Number((await currentMonth()).total),70);
 await assert.rejects(mutation('add',[item,{...item,account_id:3}]));
 assert.equal(Number((await currentMonth()).total),70);
 assert.deepEqual(await get(dec),frozen);
 await a2('begin');await a2('update accounts set balance=110 where id=1');
 await a2('rollback');
 assert.equal(Number((await currentMonth()).total),70);
 await at('2024-12-01T04:00Z');
 await db('begin');await db('select pg_advisory_xact_lock(317,99)');
 await sys('select coffre.daily()');
 await db('commit');
 assert.equal(await get('2024-12-01'),undefined);
 await daily();
 assert.equal((await get('2024-12-01')).phase,'open');
 const begin=performance.now();for(let i=0;i<30;i++)await daily();
 console.log('PASS PostgreSQL, 2 owners, RLS, concurrent locks, revisions, archive, retries, Paris boundaries. daily repeated ms',((performance.now()-begin)/30).toFixed(2));
}).catch(e=>{console.error(e);process.exitCode=1});
