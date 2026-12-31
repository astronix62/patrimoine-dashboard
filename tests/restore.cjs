// Exercice de récupération hors ligne, de base jetable à base jetable.
// L'autorité conserve l'empreinte obtenue de la source, indépendamment du fichier.
const isolated=require('./isolated.cjs'),{inspect,wrap}=require('../portable.js');
const assert=require('node:assert/strict');
const dump=async a=>(await a.one('select portable_data() as raw')).raw;
isolated(async({a,A,B,at,db})=>{
 await a(`insert into accounts(id,user_id,name,type,balance) overriding system value values (1,auth.uid(),'Test','banque',17.12),(2,auth.uid(),'Clos','livret',0);
 insert into objectives(id,user_id,account_id,name,target,current,is_main) overriding system value values(1,auth.uid(),'1','Test',1000,17.12,true);
 insert into profiles(id,charges,situation) values(auth.uid(),55,'salarie');
 insert into settings(user_id,revenu,budget) values(auth.uid(),1500,100);
 insert into account_types(user_id,value,label) values(auth.uid(),'fonds','Fonds');
 insert into transaction_categories(user_id,label) values(auth.uid(),'Trajet');
 insert into notification_prefs(user_id,notif_objectif) values(auth.uid(),true)`);
 await db("insert into transactions(id,user_id,account_id,account_name,amount,date,type,description) overriding system value values(1,$1,2,'Clos',50,'2023-10-10','income','Exemple')",A);
 await a("select archive_account('2',true)");
 await a("select revise_month('1',0,'2023-10-01','220','{\"1\":\"33\"}',false)");
 await at('2024-01-03T02:00Z');await db('select coffre.daily()');
 const raw=await dump(a),file=await wrap(raw,A);
 const trusted=JSON.parse(file).sha256;
 const archive=JSON.parse(raw);
 assert(!raw.includes(A));assert(!raw.includes(B));
 assert(Object.values(archive).every(x=>x.length));
 assert.equal((await inspect(file,A,raw)).modified,0);
 await assert.rejects(inspect(file,B,raw));
 await assert.rejects(inspect(file.replace('17.12','87.12'),A,raw));
 await assert.rejects(inspect(file.slice(2),A,raw));
 for(const f of [
   d=>d.transactions[0].account_id=9,d=>d.accounts.push(d.accounts[0]),d=>d.accounts[1].user_id=B,
   d=>d.accounts[1].balance='NaN',d=>d.accounts[0].balance=false,d=>d.settings[0].access_token='invalid',
   d=>d.history_versions[0].entry=99,d=>d.score_history[0].score=101,d=>d.accounts[0].id='</script>',
   d=>d.incompatible=true]){
    const copy=structuredClone(archive);f(copy);
    await assert.rejects(inspect(await wrap(JSON.stringify(copy),A),A,raw));
 }
 await isolated(async({a:local,db:admin,A:recipient,at:clock})=>{
   await clock('2024-01-03T02:00Z');
   const empty=await dump(local);
   const preview=await inspect(file,recipient,empty);
   assert.equal(preview.count,preview.added);
   const restore=async(text,fail)=>{
     const checked=await inspect(text,recipient,await dump(local));
     assert.equal(JSON.parse(text).sha256,trusted);
     assert.equal(checked.added,checked.count);assert.equal(checked.missing,0);
     await admin('begin');
     try{
       for(const name of ['accounts','transactions','objectives','profiles','settings','account_types','transaction_categories',
         'notification_prefs','net_worth_history','history_versions','score_history']){
         const owner=name==='profiles'?'id':'user_id';
         // La liste de tables et le propriétaire viennent exclusivement du programme de test.
         const version=name==='accounts'?",'archived_at',null":name==='history_versions'?",'previous', (v->'previous')||jsonb_build_object('user_id',$2::uuid)":"";
         // Colonnes vérifiées par inspect et par l’empreinte indépendante. Laisser les autres valeurs par défaut.
         const keys=Object.keys(JSON.parse(checked.raw)[name][0]);
         assert(keys.every(k=>/^[a-z_]+$/.test(k)));
         const fields=[owner,...keys].map(k=>'"'+k+'"').join(',');
         await admin(`insert into public.${name} (${fields}) overriding system value select r.${fields.replaceAll(',',',r.')}
           from jsonb_array_elements($1::jsonb->'${name}') v,
           lateral jsonb_populate_record(null::public.${name},v||jsonb_build_object('${owner}',$2::uuid${version})) r`,checked.raw,recipient);
         if(fail&&name==='settings')await admin('select 1/0');
       }
       await admin(`update accounts set archived_at=(r->>'archived_at')::timestamptz from jsonb_array_elements($1::jsonb->'accounts') r where accounts.id::text=r->>'id' and r->>'archived_at' is not null`,checked.raw);
       await admin('set constraints all immediate');
       for(const n of ['accounts','objectives','transactions','net_worth_history']){
         const value=(await admin.one(`select max(id)+1 as next from ${n}`)).next;
         assert(/^[0-9]+$/.test(value));
         await admin(`alter table ${n} alter column id restart with ${value}`);
       }
       await admin(`set local test.uid='${recipient}'`);
       assert.equal(await dump(admin),raw);
       await admin('commit');
     }catch(err){await admin('rollback');throw err}
   };
   await assert.rejects(restore(file,true),{code:'22012'});
   assert.equal(await dump(local),empty);
   await restore(file,false);
   assert.equal(await dump(local),raw);
   await assert.rejects(restore(file,false));
   assert.equal(await dump(local),raw);
   await local("select revise_month('1',1,'2023-10-01','220','{}',false,0)");
   assert.deepEqual((await local.one("select account_values from net_worth_history where id=1")).account_values,{1:null,91:'1.20'});
   console.log('PASS isolated recovery, verified 11 collections, rollback, protected revision, objects',preview.count);
 },false);
}).catch(error=>{console.error(error.message.slice(0,200),error.code);process.exitCode=1});
