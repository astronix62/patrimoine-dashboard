// Strictement local. PostgreSQL 17 sur socket Unix privé. Aucun DSN externe.
const {execFileSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path');
const {Client}=require('pg');
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const tables=['accounts','transactions','net_worth_history','score_history','settings','objectives','profiles','notification_prefs','account_types','transaction_categories'];
const schema=`
 create role anon;create role authenticated;
 create schema auth;create table auth.users(id uuid primary key);
 insert into auth.users values ('${A}'),('${B}');
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 grant usage on schema auth to authenticated;
 create table accounts(id bigint generated always as identity primary key,user_id uuid not null references auth.users on delete cascade,name text not null,type text not null check(type ~ '^[a-z0-9_]{1,32}$'),bank text,icon text,balance numeric(14,2) not null,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
 create table transactions(id bigint generated always as identity primary key,user_id uuid not null references auth.users on delete cascade,account_id bigint references accounts on delete set null,account_name text not null,date date not null,description text not null,category text,amount numeric(14,2) not null check(amount>=0),type text not null check(type in ('income','expense')),created_at timestamptz not null default now());
 create table objectives(id bigint generated always as identity primary key,user_id uuid not null references auth.users on delete cascade,name text not null,target numeric(14,2) not null check(target>0),current numeric(14,2) not null,target_date date,color text,is_main boolean,created_at timestamptz not null default now(),updated_at timestamptz not null default now());
 create table net_worth_history(id bigint generated always as identity primary key,user_id uuid not null references auth.users on delete cascade,month_date date not null,month_label text not null,total numeric(14,2) not null,livret numeric(14,2) not null default 0,banque numeric(14,2) not null default 0,especes numeric(14,2) not null default 0,created_at timestamptz not null default now(),unique(user_id,month_date));
 create table score_history(user_id uuid,month text,score int,goal int,epargne int,coussin int,regularite int,diversite int,created_at timestamptz not null default now(),primary key(user_id,month));
 create table settings(user_id uuid primary key references auth.users on delete cascade,revenu numeric(14,2) not null default 0,goal numeric(14,2) not null default 0,budget numeric(14,2) not null default 0,currency text not null default 'EUR',date_format text not null default 'fr',updated_at timestamptz not null default now());
 create table profiles(id uuid primary key references auth.users on delete cascade,prenom text,age smallint check(age between 15 and 99),charges numeric(14,2) not null default 0,horizon text not null default 'moyen',situation text not null default 'salarie',created_at timestamptz not null default now());
 create table notification_prefs(user_id uuid primary key references auth.users on delete cascade,push_enabled boolean not null default false,notif_mensuel boolean not null default false,notif_objectif boolean not null default false,notif_hebdo boolean not null default false,last_mensuel_sent date,last_hebdo_sent date,updated_at timestamptz not null default now());
 create table account_types(id bigserial primary key,user_id uuid references auth.users on delete cascade,value text not null,label text not null,created_at timestamptz default now(),unique(user_id,value));
 create table transaction_categories(id bigserial primary key,user_id uuid references auth.users on delete cascade,label text not null,created_at timestamptz default now(),unique(user_id,label));
 create table indicators(user_id uuid primary key references auth.users on delete cascade);
 create table push_subscriptions(user_id uuid references auth.users on delete cascade);
 grant all on all tables in schema public to anon,authenticated;
 grant usage on all sequences in schema public to authenticated;
 ${[...tables,'indicators','push_subscriptions'].map(t=>`alter table ${t} enable row level security;`+(t==='score_history'?'':`create policy original on ${t} for all to authenticated using (${t==='profiles'?'id':'user_id'}=auth.uid());`)).join('\n')}
 insert into net_worth_history(user_id,month_date,month_label,total,livret,banque,especes) values('${A}','2023-10-01','Oct. 2023',220,100,120,0),('${A}','2023-11-01','Nov. 2023',221,101,120,0);
 insert into score_history(user_id,month,score) values('${A}','2023-11-01',43),('${A}','2023-11-15',45);
`;
const read=file=>fs.readFileSync(path.join(__dirname,'../database',file+'.sql'),'utf8');
async function isolated(run,seed=true,beforeMigration){
 const root=fs.mkdtempSync('/tmp/patrimoine-pg-'),clients=[];
 const bin=path.resolve(path.dirname(require.resolve('@embedded-postgres/linux-x64')),'../native/bin');
 const exec=(cmd,...args)=>execFileSync(path.join(bin,cmd),args,{cwd:root,stdio:'pipe',env:{...process.env,LD_LIBRARY_PATH:path.resolve(bin,'../lib')}});
 let up=false;
 try{
  exec('initdb','-D','db','--no-locale','-E','UTF8','-U','postgres','--no-sync');
  exec('pg_ctl','-D','db','-l','server.log','-o',`-F -k ${root} -c listen_addresses=''`,'-w','start');
  up=true;
  const connect=async(uid,database='postgres')=>{
   const c=new Client({host:root,user:'postgres',database,port:5432,ssl:false});
   await c.connect();clients.push(c);
   if(uid)await c.query(`set role authenticated;set test.uid='${uid}'`);
   const q=async(s,...args)=>(await c.query(s,args)).rows;
   q.one=async(...args)=>(await q(...args))[0];return q;
  };
  const db=await connect();
  await db(seed?schema:schema.split(' insert into net_worth_history')[0]);
  if(beforeMigration)await beforeMigration({db,connect,A,B,root});
  await db(read('audit-integrite'));
  await db(read('movements'));
  await db(read('integrite'));
  // Cas complémentaire issu d’un ancien import, avec un identifiant sans compte et un solde inconnu.
  if(seed)await db(`update net_worth_history set account_values='{"91":"1.20","1":null}' where id=1`);
  await db(`create table coffre.clock(t timestamptz);insert into coffre.clock values('2023-12-10 10:00Z');
    create or replace function coffre.instant() returns timestamptz language sql volatile set search_path='' as $$select t from coffre.clock$$;`);
  await run({db,connect,A,B,root,tables,at:t=>db('update coffre.clock set t=$1',t),a:await connect(A),b:await connect(B)});
 }finally{
  await Promise.all(clients.map(c=>c.end()));
  if(up)exec('pg_ctl','-D','db','-m','immediate','-w','stop');
  fs.rmSync(root,{recursive:true,force:true});
 }
}
module.exports=isolated;
