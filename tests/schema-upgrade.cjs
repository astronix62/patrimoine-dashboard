// Reproduire les particularités du catalogue audité avec des montants et dates synthétiques.
const isolated=require('./isolated.cjs'),assert=require('node:assert/strict');
const history="select id,month_date,month_label,total,livret,banque,especes,created_at from net_worth_history order by month_date";
let originals;
async function old({db,A,connect}){
 const owner=await connect(A);
 assert((await db.one("select has_table_privilege('anon','accounts','truncate') p")).p);
 await db(`insert into net_worth_history(user_id,month_date,month_label,total,livret,banque,especes)
   select $1,make_date(2023,n,case when n%3=0 then 1 else 21 end),'Relevé '||n,100+n,40,60+n,0
   from generate_series(1,9) n`,A);
 await owner(`insert into accounts(user_id,name,type,balance)
     select auth.uid(),'Essai '||n, (array['livret','banque','especes'])[1+(n-1)/2],10+n from generate_series(1,6) n;
   insert into objectives(user_id,name,target,current,is_main) values(auth.uid(),'Test',300,50,true)`);
 await assert.rejects(owner("select account_values from net_worth_history"),{code:'42703'});
 await assert.rejects(owner("select account_id from objectives"),{code:'42703'});
 await assert.rejects(owner("insert into score_history(user_id,month,score) values(auth.uid(),'2023-10-15',12)"),{code:'42501'});
 originals=await owner(history);assert.equal(originals.length,9);
}
isolated(async({a,b,A,B,at,db,tables})=>{
 assert.deepEqual(await a(history),originals);
 for(const table of [...tables,'push_subscriptions','indicators','movement_requests','automation_events','history_versions']){
   const {anon,wide}=await db.one(`select has_table_privilege('anon',$1,'select,insert,update,delete,truncate,references,trigger') anon,
     has_table_privilege('authenticated',$1,'truncate,references,trigger') wide`,table);
   assert(!anon&&!wide,table);
 }
 assert(!(await db.one("select bool_or(prosecdef) privileged from pg_proc where pronamespace='public'::regnamespace")).privileged);
 assert.equal((await a('select * from net_worth_history where phase is null and not complete and account_values is null')).length,9);
 assert.equal((await a.one("select account_id from objectives")).account_id,null);
 await assert.rejects(a("update objectives set account_id='1234'"));
 await a("update objectives set account_id='__total__',sort_order=1");
 await db('select coffre.daily()');
 await at('2024-01-03T11:00Z');await db('select coffre.daily()');
 assert.deepEqual((await a(history)).slice(0,9),originals);
 assert.deepEqual(await a("select month from score_history"),[{month:'2023-12-31'}]);
 assert.deepEqual(await b("select month from score_history"),[]);
 await assert.rejects(a("insert into score_history(user_id,month,score) values(auth.uid(),'2024-01-15',72)"),{code:'42501'});
 for(const v of ['12.225','1000000000000','Infinity','NaN']){
   await assert.rejects(a("select revise_month('1',0,'2023-01-01',null,$1,false)",JSON.stringify({1:v})));
 }
 await assert.rejects(a("select apply_movements($1,'add',$2)",crypto.randomUUID(),JSON.stringify([{amount:5.123,account_id:2,date:'2024-01-01',type:'income',description:'Essai'}])));
 await a(`select revise_month('1',0,'2023-01-01',null,'{"1":"0","2":"40"}',false)`);
 assert.deepEqual((await a(history)).slice(0,9),originals);
 await a("select revise_month('1',1,'2023-01-01',null,'{}',false,0)");
 assert.deepEqual((await a(history)).slice(0,9),originals);
 await a("select revise_month(null,-1,'2023-10-01','109.00','{}',false)");
 assert.deepEqual(await a.one("select livret,banque,especes from net_worth_history where month_date='2023-10-01'"),{livret:null,banque:null,especes:null});
 // Effacement fictif de l'identité dans une transaction intégralement annulée.
 await db('begin');
 await db("delete from auth.users where id=$1",A);
 for(const table of ['score_history','history_versions','net_worth_history','automation_events','coffre.pending'])
   assert.deepEqual(await db(`select 1 from ${table} where user_id=$1`,A),[]);
 assert((await db.one("select exists(select from auth.users where id=$1) ok",B)).ok);
 await db('rollback');
 assert.deepEqual((await a(history)).slice(0,9),originals);
 console.log('PASS upgrade: nine aggregates, six non-first days, owner-only score read, ACL, precision, revision, nulls, cascades');
},false,old).catch(err=>{console.error(err);process.exitCode=1});
