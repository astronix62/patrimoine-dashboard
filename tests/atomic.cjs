// Base PostgreSQL éphémère. Aucun accès au réseau. Dépendance de test uniquement.
const {PGlite}=require('@electric-sql/pglite');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
 const db=new PGlite();
 const user='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
 await db.exec(`create role anon; create role authenticated;
 create schema auth;create table auth.users(id uuid primary key);
 insert into auth.users values ('${user}'),('${other}');
 create function auth.uid() returns uuid language sql as $$select '${user}'::uuid$$;
 grant usage on schema auth to authenticated;
 create table accounts(id int primary key,user_id uuid,name text,balance numeric);
 create table transactions(id int generated always as identity,user_id uuid,account_id int,account_name text,date date,description text,category text,amount numeric,type text);
 insert into accounts values(1,'${user}','Test',100),(2,'${user}','Test 2',100),(3,'${other}','Autre',100);
 grant select,insert,update,delete on accounts,transactions to authenticated;
 alter table accounts enable row level security;alter table transactions enable row level security;
 create policy own on accounts using (auth.uid()=user_id);
 create policy own on transactions using (auth.uid()=user_id);`);
 const script=file=>fs.readFileSync(__dirname+'/../database/'+file,'utf8');
 await db.exec(script('movements.sql'));
 await db.exec('set role authenticated');
 const apply=(id,mode,items,prev)=>db.query('select apply_movements($1,$2,$3,$4) as ok',
 [id,mode,JSON.stringify(items),prev?JSON.stringify(prev):null]);
 const balances=async()=> (await db.query('select balance from accounts order by id')).rows.map(a=>Number(a.balance));
 const key=()=>crypto.randomUUID();
 const id=key(),row={description:'Test',date:'2026-03-20',amount:20,account_id:1,category:'Exemple',type:'expense'};
 assert.equal((await apply(id,'add',[row])).rows[0].ok,true);
 assert.equal((await apply(id,'add',[row])).rows[0].ok,false);
 assert.deepEqual(await balances(),[80,100]);
 await assert.rejects(apply(key(),'add',[row,{...row,account_id:3}]));
 await assert.rejects(apply(key(),'add',[{...row,amount:-10}]));
 assert.deepEqual(await balances(),[80,100]);
 const changed={...row,amount:30,account_id:2};
 await apply(key(),'edit',[changed],{...row,id:1});
 assert.deepEqual(await balances(),[100,70]);
 await assert.rejects(apply(key(),'delete',[],{...row,id:1}));
 await apply(key(),'delete',[],{...changed,id:1});
 assert.deepEqual(await balances(),[100,100]);
 await db.exec('reset role');
 await db.exec(script('rollback.sql'));
 await db.exec('set role authenticated');
 await assert.rejects(apply(key(),'add',[row]));
 await db.close();
 console.log('PASS PostgreSQL isolé, RLS, rejeu, lot annulé, modification, suppression et révocation');
})().catch(err=>{console.error(err.message);process.exit(1)})
