// pg_dump/pg_restore de la base éphémère uniquement, sans identifiant de connexion externe.
const isolated=require('./isolated.cjs'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path');
async function roundtrip({db,connect,A,B,root},name){
 assert(/^\/tmp\/patrimoine-pg-\w+$/.test(root));
 const run=(cmd,...flags)=>execFileSync(cmd,['--host',root,'--port','5432','--username','postgres','--no-password',...flags],
   {env:{PATH:process.env.PATH,HOME:root},cwd:root,stdio:'pipe'});
 const dump=dest=>run('pg_dump','--format=custom','--file',dest,'postgres');
 const file=path.join(root,name+'.dump');
 dump(file);
 run('pg_restore','--list',file);
 await db('create database '+name+' template template0');
 run('pg_restore','--single-transaction','--exit-on-error','--dbname',name,file);
 const copy=await connect(null,name);
 // Les rôles sont communs au cluster. Comparer les droits effectifs sur les deux bases.
 const snapshot=async q=>{
  const tables=await q("select schemaname||'.'||tablename as t from pg_tables where schemaname in ('public','auth','coffre') order by 1");
  const content={};
  for(const {t} of tables)content[t]=await q(`select to_jsonb(v) as r from ${t} v order by 1`);
  return {content,
   keys:await q("select conrelid::regclass::text,pg_get_constraintdef(oid) from pg_constraint where connamespace in ('public'::regnamespace,'auth'::regnamespace) order by 1,2"),
   rules:await q("select * from pg_policies where schemaname='public' order by tablename,policyname"),
   roles:await q("select table_name,grantee,privilege_type from information_schema.table_privileges where table_schema='public' order by 1,2,3"),
   triggers:await q("select pg_get_triggerdef(oid) from pg_trigger where not tgisinternal order by 1"),
   functions:await q("select pg_get_functiondef(p.oid),has_function_privilege('authenticated',p.oid,'execute'),has_function_privilege('anon',p.oid,'execute') from pg_proc p join pg_namespace n on n.oid=p.pronamespace where nspname in ('public','coffre','auth') order by 1"),
   security:await q("select relname,relrowsecurity from pg_class where relnamespace='public'::regnamespace and relkind='r' order by 1")};
 };
 const before=await snapshot(db);
 assert.deepEqual(await snapshot(copy),before);
 const a=await connect(A,name),b=await connect(B,name);
 assert((await a('select * from net_worth_history')).length);
 assert.equal((await b('select * from net_worth_history')).length,0);
 await assert.rejects(copy("insert into transactions(user_id,account_id,account_name,amount,type,date,description) values($1,123456,'Test',1,'income',current_date,'Test')",A),{code:name==='aftertest'?'P0001':'23503'});
 if(name==='aftertest'){
  await assert.rejects(b('select coffre.daily()'),{code:'42501'});
  await assert.rejects(a("update net_worth_history set total=12"),{code:'42501'});
  await a("select revise_month('1',1,'2023-10-01',null,'{}',false,0)");
  assert.equal((await a.one("select total from net_worth_history where id=1")).total,'220.00');
  assert.equal((await a('select * from history_versions')).length,2);
 }
 console.log(name,fs.statSync(file).size,'bytes',Object.keys(before.content).length,'tables',before.rules.length,'policies',before.triggers.length,'triggers');
}
isolated(async ctx=>{
 await ctx.a("select revise_month('1',0,'2023-10-01','240','{}',false)");
 await roundtrip(ctx,'aftertest');
 console.log('PASS pg_dump / pg_restore, données, versions, droits, routines, contraintes et RLS');
},true,ctx=>roundtrip(ctx,'beforetest')).catch(e=>{console.error(e.message.slice(0,200),e.code);process.exitCode=1});
