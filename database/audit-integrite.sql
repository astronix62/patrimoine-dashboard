-- Lecture seule. Contrôler d'abord le projet dans le Dashboard (nom ET référence).
-- Aucun corps de fonction, secret de tâche, nom de client ou montant en sortie.
begin read only;
select c.relname,c.relrowsecurity,c.relforcerowsecurity,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull
from pg_class c join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped
where c.relnamespace='public'::regnamespace and c.relkind in ('r','p','v') order by 1,4;
select conrelid::regclass,conname,contype,confrelid::regclass,confdeltype,convalidated
from pg_constraint where connamespace='public'::regnamespace;
select tablename,indexname,indexdef from pg_indexes where schemaname='public';
select tablename,policyname,roles,cmd,permissive,qual,with_check from pg_policies where schemaname='public';
select grantee,table_name,privilege_type from information_schema.table_privileges where table_schema='public';
select p.oid::regprocedure,p.prosecdef,pg_get_userbyid(p.proowner),
 exists(select from unnest(p.proconfig) x where x like 'search_path=%') as chemin_fixe,
 has_function_privilege('anon',p.oid,'execute') as anon,
 has_function_privilege('authenticated',p.oid,'execute') as utilisateur
from pg_proc p where p.pronamespace='public'::regnamespace;
select tgrelid::regclass,tgname,tgfoid::regprocedure,tgenabled from pg_trigger where not tgisinternal;
select name,installed_version from pg_available_extensions where name in ('pg_cron','pg_net');
-- Contrôles de couverture sans lire ni imprimer de montant individuel.
select count(*) as releves,
 count(*)-count(distinct (user_id,date_trunc('month',month_date::timestamp))) as doublons_mensuels,
 count(*) filter(where extract(day from month_date)<>1) as autres_jours,
 count(*) filter(where total=livret+banque+especes) as concordants,
 count(*) filter(where jsonb_typeof(to_jsonb(n)->'account_values')='object') as avec_detail
from public.net_worth_history n;
select (select count(*) from public.score_history) as mesures,
 (select count(*) from pg_policies where schemaname='public' and tablename='score_history') as politiques,
 (select count(*) from public.transactions t where t.account_id is not null and not exists
    (select from public.accounts a where a.id=t.account_id and a.user_id=t.user_id)) as liens_invalides;
select r.rolname,r.rolbypassrls,count(*) filter(where has_table_privilege(r.oid,c.oid,'truncate')) as tables_truncate
from pg_roles r cross join pg_class c where r.rolname in ('anon','authenticated','service_role')
 and c.relnamespace='public'::regnamespace and c.relkind='r' group by 1,2;
-- Si pg_cron est installé, avec accès autorisé seulement, sans commande ni journal brut :
-- select j.active,j.schedule,d.status,count(d.runid) from cron.job j left join cron.job_run_details d
-- on j.jobid=d.jobid and d.start_time>=now()-interval '14 days' group by j.jobid,j.active,j.schedule,d.status;
rollback;

-- Seulement dans la session authentifiée du propriétaire concerné. Sans auth.uid(), aucun résultat.
begin read only;
with h as (
 select month_date,total,to_jsonb(n)->'account_values' v from public.net_worth_history n
 where user_id=auth.uid()
)
select to_char(month_date,'YYYY-MM') as periode,jsonb_typeof(v) as format,
 count(k) as references,count(k) filter(where a.id is null) as non_associees,
 count(k) filter(where x is null or x !~ '^-?[0-9]+([.][0-9]+)?$') as inconnues,
 case when count(k)>0 and bool_and(coalesce(x ~ '^-?[0-9]+([.][0-9]+)?$',false))
 then sum(case when x ~ '^-?[0-9]+([.][0-9]+)?$' then x::numeric end)=total end as somme_concordante
from h left join lateral jsonb_each_text(case when jsonb_typeof(v)='object' then v else '{}' end) d(k,x) on true
left join public.accounts a on a.id::text=k and a.user_id=auth.uid()
group by month_date,total,v order by month_date;
rollback;
