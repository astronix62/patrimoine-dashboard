-- CANDIDAT HORS PRODUCTION. Nécessite le contrat vérifié et movements.sql.
-- N'exécuter qu'après audit des autres triggers, ACL, FK, sauvegarde et répétition sur clone.
begin;
set local lock_timeout='3s';
do $$
declare t text;
begin
 foreach t in array array['accounts','transactions','objectives','net_worth_history','score_history','settings','profiles','account_types','transaction_categories','notification_prefs','indicators','push_subscriptions'] loop
  -- En production les rôles API ont aussi TRUNCATE (hors RLS), REFERENCES et TRIGGER.
  execute format('revoke all on public.%I from public,anon',t);
  execute format('revoke truncate,references,trigger on public.%I from authenticated',t);
  if not (select relrowsecurity from pg_class where oid=('public.'||t)::regclass)
    or has_table_privilege('anon','public.'||t,'select,insert,update,delete,truncate,references,trigger')
    or has_table_privilege('authenticated','public.'||t,'truncate,references,trigger') then
    raise exception 'RLS ou ACL à vérifier sur %',t;
  end if;
 end loop;
 if to_regclass('public.movement_requests') is null or to_regprocedure('public.apply_movements(uuid,text,jsonb,jsonb)') is null then raise exception 'Mouvements atomiques requis'; end if;
 if exists(select from information_schema.columns where table_schema='public' and
   ((table_name='accounts' and column_name='balance') or (table_name='net_worth_history' and column_name='total'))
   and data_type<>'numeric') then raise exception 'Vérifier les décimales'; end if;
end $$;

create schema coffre;
revoke all on schema coffre from public,anon,authenticated;
alter default privileges in schema coffre revoke execute on functions from public;
alter table public.accounts add column archived_at timestamptz;
-- Les anciens liens et ordres n'existent que sur les appareils. Aucune déduction.
alter table public.objectives add column account_id text, add column sort_order integer;
-- Permettre un total seul sans fabriquer trois soldes nuls.
alter table public.net_worth_history
 alter column livret drop not null, alter column livret drop default,
 alter column banque drop not null, alter column banque drop default,
 alter column especes drop not null, alter column especes drop default,
 add column if not exists account_values jsonb;
alter table public.net_worth_history
 add column snapshot jsonb, add column revision bigint not null default 0,
 add column phase text check(phase in ('open','closed','manual')),
 add column captured_at timestamptz, add column recorded_at timestamptz,
 add column complete boolean not null default false;
create unique index history_month_once on public.net_worth_history(user_id,(date_trunc('month',month_date::timestamp)));
-- RLS active mais sans politique sur la table constatée. Conserver month en texte.
alter table public.score_history add constraint score_owner_fk foreign key(user_id) references auth.users(id) on delete cascade;
grant select on public.score_history to authenticated;
create policy score_owner on public.score_history for select to authenticated using(user_id=(select auth.uid()));
alter table public.score_history add column method text, add column measured_at timestamptz,
 add column details jsonb, add column period date;
create unique index score_month_once on public.score_history(user_id,period) where period is not null;
create table public.history_versions(
 user_id uuid not null references auth.users on delete cascade, entry text not null,
 revision bigint not null, saved_at timestamptz not null, action text not null,
 restored_from bigint, previous jsonb not null, primary key(user_id,entry,revision)
);
create table public.automation_events(
 user_id uuid not null references auth.users on delete cascade, period date not null,
 task text not null check(task in ('capture','close','health','check','cycle')),
 outcome text not null check(outcome in ('ok','missing','failed','protected','partial')),
 attempted timestamptz not null, succeeded timestamptz, primary key(user_id,task,period)
);
-- Une seule observation de calcul en attente par utilisateur, jamais une seconde série.
create table coffre.pending(
 user_id uuid primary key references auth.users on delete cascade,
 period date not null, measured_at timestamptz not null, details jsonb, last_tx bigint
);
alter table coffre.pending enable row level security;
revoke all on coffre.pending from public,anon,authenticated;
alter table public.history_versions enable row level security;
alter table public.automation_events enable row level security;
revoke all on public.history_versions,public.automation_events from public,anon,authenticated;
grant select on public.history_versions,public.automation_events to authenticated;
create policy versions_owner on public.history_versions for select to authenticated using(user_id=(select auth.uid()));
create policy events_owner on public.automation_events for select to authenticated using(user_id=(select auth.uid()));
revoke insert,update,delete,truncate on public.net_worth_history,public.score_history from public,anon,authenticated;
revoke delete,truncate on public.accounts from public,anon,authenticated;
-- Les règles restrictives s'ajoutent aux politiques existantes sans octroyer d'accès.
do $$
declare t text;
begin
 foreach t in array array['accounts','transactions','objectives','net_worth_history','score_history','settings','account_types','transaction_categories','notification_prefs'] loop
  execute format('create policy scope_guard on public.%I as restrictive for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()))',t);
 end loop;
end $$;
create policy scope_guard on public.profiles as restrictive for all to authenticated
 using(id=(select auth.uid())) with check(id=(select auth.uid()));

create function coffre.instant() returns timestamptz language sql volatile set search_path='' as $$select clock_timestamp()$$;
create function coffre.month_of(timestamptz) returns date language sql stable set search_path=''
 as $$select date_trunc('month',$1 at time zone 'Europe/Paris')::date$$;
create function coffre.lock_owner(u uuid) returns void language plpgsql set search_path='' as $$
begin
 if u is null or not pg_try_advisory_xact_lock(hashtextextended(u::text,317)) then
   raise exception 'Opération concurrente' using errcode='40001';
 end if;
end $$;

create function coffre.log_event(u uuid,m date,k text,s text,t timestamptz) returns void
language sql set search_path='' as $$
 insert into public.automation_events as e values(u,m,k,s,t,case when s in ('ok','protected') then t end)
 on conflict(user_id,task,period) do update set outcome=s,attempted=t,succeeded=coalesce(excluded.succeeded,e.succeeded)
$$;

-- Même ordre des opérations en double précision que calcScore, montants stockés en numeric.
create function coffre.score(u uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare
 f public.settings%rowtype; p public.profiles%rowtype; o public.objectives%rowtype;
 a float8; cash float8; types int; reached float8; goal float8; charges float8;
 avg_up float8; n int; rises int; w float8[]; d float8[]; s float8; j int; linked float8;
begin
 select * into f from public.settings where user_id=u;
 select * into p from public.profiles where id=u;
 if (select count(*) from public.objectives where user_id=u and is_main)>1 or
    exists(select from public.objectives where user_id=u and (target is null or target<=0 or current is null))
    or f.revenu<0 or f.budget<0 or f.goal<0 or p.charges<0 then return null; end if;
 select * into o from public.objectives where user_id=u and is_main and target>0;
 select coalesce(sum(balance::float8 order by id),0),coalesce(sum(balance::float8 order by id)
   filter(where type in ('banque','especes')),0),count(distinct type)
 into a,cash,types from public.accounts where user_id=u and archived_at is null;
 if o.account_id::text='__total__' then linked:=a;
 elsif o.account_id is not null then
   select balance into linked from public.accounts where user_id=u and id::text=o.account_id::text and archived_at is null;
   if not found then return null; end if;
 end if;
 reached:=coalesce(linked,o.current::float8,a);
 goal:=coalesce(o.target,case when f.goal>0 then f.goal end);
 charges:=case when p.charges>0 then p.charges::float8 when f.budget>0 then f.budget::float8*0.6::float8 else 0 end;
 with recent as (select month_date,total::float8 as total from public.net_worth_history where user_id=u order by month_date desc limit 13),
 gaps as (select total-lag(total) over(order by month_date) as v,row_number() over(order by month_date desc) as rn from recent)
 select coalesce(floor(avg(v order by rn desc) filter(where v>0)+0.5),0),
 count(v) filter(where rn<=11),count(*) filter(where rn<=11 and v>=0) into avg_up,n,rises from gaps;
 d:=array[case when goal>0 then greatest(0,least(100,reached/goal*100)) else 50 end,
   case when f.revenu>0 then least(100,avg_up/f.revenu::float8*100/50*100) else 50 end,
   case when charges>0 then greatest(0,least(100,cash/charges/(case p.horizon when 'court' then 3 when 'long' then 6 else 4 end)*100)) else 50 end,
   case when n>0 then floor(rises::float8/n*100+0.5) else 50 end,least(100,types::float8/3*100)];
 w:=case p.situation when 'etudiant' then array[.25,.15,.25,.25,.10]
 when 'independant' then array[.25,.20,.30,.15,.10]
 when 'retraite' then array[.30,.10,.35,.15,.10]
 when 'sans_emploi' then array[.15,.10,.35,.30,.10] else array[.30,.25,.20,.15,.10] end;
 if p.horizon='long' then w[1]:=greatest(.10,w[1]-.05::float8);w[4]:=least(.40,w[4]+.05::float8);
 elsif p.horizon='court' then w[1]:=least(.50,w[1]+.05::float8);w[3]:=least(.40,w[3]+.05::float8);end if;
 s:=w[1]+w[2]+w[3]+w[4]+w[5];
 for j in 1..5 loop w[j]:=w[j]/s;end loop;
 s:=d[1]*w[1]+d[2]*w[2]+d[3]*w[3]+d[4]*w[4]+d[5]*w[5];
 return jsonb_build_object('score',floor(s+.5),'dimensions',d,'weights',w,'origin','server',
 'method','calcScore-d41614d','defaultGoal',goal is null,'defaultIncome',coalesce(f.revenu,0)=0,
 'estimatedCharges',coalesce(p.charges,0)=0,'shortHistory',n=0);
end $$;

-- Fin d'une période. N'utilise ni les soldes actuels ni les paramètres du mois suivant.
create function coffre.finish(u uuid,m date,t timestamptz) returns void language plpgsql set search_path='' as $$
declare h public.net_worth_history%rowtype; r coffre.pending%rowtype; d jsonb; lastday date;
begin
 lastday:=(m+interval '1 month')::date-1;
 select * into h from public.net_worth_history where user_id=u and month_date between m and lastday for update;
 if not found then perform coffre.log_event(u,m,'close','missing',t);
 elsif h.phase='open' then
   if coffre.month_of(h.captured_at) is distinct from m or h.complete is not true then
     raise exception 'Capture incohérente';
   end if;
   update public.net_worth_history set phase='closed',revision=revision+1,recorded_at=t where id=h.id and user_id=u;
   perform coffre.log_event(u,m,'close','ok',t);
 else perform coffre.log_event(u,m,'close','protected',t);
 end if;
 select * into r from coffre.pending where user_id=u and period=m;
 d:=r.details->'dimensions';
 if d is null or coffre.month_of(r.measured_at) is distinct from m then
   perform coffre.log_event(u,m,'health','missing',t);
 else
   insert into public.score_history(user_id,month,period,score,goal,epargne,coussin,regularite,diversite,method,measured_at,details)
   values(u,to_char(lastday,'YYYY-MM-DD'),m,(r.details->>'score')::int,round((d->>0)::numeric),round((d->>1)::numeric),
    round((d->>2)::numeric),round((d->>3)::numeric),round((d->>4)::numeric),
    r.details->>'method',r.measured_at,r.details) on conflict do nothing;
   perform coffre.log_event(u,m,'health',case when found then 'ok' else 'protected' end,t);
 end if;
end $$;

create function coffre.cycle(u uuid,financial boolean,scheduled boolean) returns void language plpgsql set search_path='' as $$
declare
 t timestamptz; m date; prior date; h public.net_worth_history%rowtype;
 a record; curr text; vals jsonb; meta jsonb; res jsonb; status text;
begin
 perform coffre.lock_owner(u);
 t:=coffre.instant();m:=coffre.month_of(t);
 select period into prior from coffre.pending where user_id=u;
 if prior>m then raise exception 'Période incohérente'; end if;
 if scheduled and prior=m and exists(select from public.automation_events where user_id=u and task='cycle'
    and outcome='ok' and (attempted at time zone 'Europe/Paris')::date=(t at time zone 'Europe/Paris')::date)
 then return; end if;
 -- Aucun rattrapage antérieur à la mise en service. Pas de report de solde dans un trou.
 while prior<m loop
   perform coffre.finish(u,prior,t);
   prior:=(prior+interval '1 month')::date;
 end loop;
 select * into h from public.net_worth_history where user_id=u and month_date>=m and month_date<m+interval '1 month';
 if financial or h.id is null then
   select currency into curr from public.settings where user_id=u;
   select count(*) n,sum(balance) total,
     coalesce(sum(balance) filter(where type='livret'),0) l,
     coalesce(sum(balance) filter(where type='banque'),0) b,
     coalesce(sum(balance) filter(where type='especes'),0) e,
     bool_and(balance is not null and balance::text not in ('NaN','Infinity','-Infinity') and name is not null and type is not null) valid,
     jsonb_object_agg(id::text,balance::text) amounts,
     jsonb_object_agg(id::text,jsonb_build_object('name',name,'type',type)) labels
     into a from public.accounts where user_id=u and archived_at is null;
   if a.n>0 and not a.valid then raise exception 'Compte incomplet'; end if;
   vals:=coalesce(a.amounts,'{}');meta:=jsonb_build_object('origin','auto','currency',coalesce(curr,'EUR'),'accounts',coalesce(a.labels,'{}'));
   if h.id is null and a.n=0 then
     if scheduled then perform coffre.log_event(u,m,'capture','missing',t); end if;
   elsif h.id is null then
     insert into public.net_worth_history(user_id,month_date,month_label,total,livret,banque,especes,
       account_values,snapshot,phase,revision,captured_at,recorded_at,complete)
     values(u,m,to_char(m,'YYYY-MM'),a.total,a.l,a.b,a.e,vals,meta,'open',1,t,t,true);
     perform coffre.log_event(u,m,'capture','ok',t);
   elsif h.phase='open' then
     if h.account_values is distinct from vals or h.snapshot is distinct from meta then
       update public.net_worth_history set total=coalesce(a.total,0),livret=a.l,banque=a.b,especes=a.e,
        account_values=vals,snapshot=meta,captured_at=t,recorded_at=t,revision=revision+1
        where id=h.id and user_id=u;
       perform coffre.log_event(u,m,'capture','ok',t);
     end if;
   else perform coffre.log_event(u,m,'capture','protected',t);
   end if;
 end if;
 if not exists(select from public.net_worth_history where user_id=u)
    and not exists(select from public.accounts where user_id=u and archived_at is null)
    and not exists(select from public.objectives where user_id=u)
    and not exists(select from public.transactions where user_id=u) then return; end if;
 res:=coffre.score(u);
 insert into coffre.pending as p(user_id,period,measured_at,details) values(u,m,t,res) on conflict(user_id) do update
   set period=m,measured_at=t,details=res where p.period<>m or p.details is distinct from res;
 if scheduled then
   select case when complete and jsonb_typeof(account_values)='object' and
     coalesce((select sum(value::numeric) from jsonb_each_text(account_values)),0)=total and res is not null
     then 'ok' else 'partial' end into status from public.net_worth_history
     where user_id=u and month_date>=m and month_date<m+interval '1 month';
   perform coffre.log_event(u,m,'check',coalesce(status,'missing'),t);
   perform coffre.log_event(u,m,'cycle','ok',t);
 end if;
end $$;

-- Au retour dans l’application après une veille, le serveur décide de la période.
-- Ne pas exposer les dates, les comptes ni un identifiant de propriétaire en arguments.
create function coffre.ensure_current_month() returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); m date;
begin
 if u is null then raise exception 'Session requise' using errcode='42501';end if;
 perform coffre.lock_owner(u);
 m:=coffre.month_of(coffre.instant());
 if not exists(select from public.net_worth_history where user_id=u
     and month_date>=m and month_date<m+interval '1 month') then
   if not exists(select from public.accounts where user_id=u and archived_at is null) then return null;end if;
   perform coffre.cycle(u,true,false);
 end if;
 return to_char(m,'YYYY-MM');
end $$;

-- Une exécution par lot, avec sous-transaction par propriétaire. Relance sûre.
create function coffre.daily() returns void language plpgsql security definer set search_path='' as $$
declare u uuid; t timestamptz:=coffre.instant();
begin
 if not pg_try_advisory_xact_lock(317,99) then return; end if;
 for u in
   select distinct x.user_id from (
    select user_id from public.accounts union select user_id from coffre.pending
    union select user_id from public.net_worth_history union select user_id from public.objectives
    union select user_id from public.transactions) x
   where not exists(select from public.automation_events e where e.user_id=x.user_id
    and task='cycle' and outcome='ok' and (attempted at time zone 'Europe/Paris')::date=(t at time zone 'Europe/Paris')::date)
   order by 1
 loop
   begin
     perform coffre.cycle(u,true,true);
   exception when others then
     perform coffre.log_event(u,coffre.month_of(t),'cycle','failed',t);
   end;
 end loop;
end $$;

-- Refuser les réaffectations et l'édition d'un compte archivé, y compris via un ancien client.
create function coffre.guard() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='accounts' then
   if tg_op='UPDATE' and (new.id<>old.id or new.user_id<>old.user_id) then raise exception 'Identité stable requise';end if;
   if current_user='authenticated' and ((tg_op='UPDATE' and old.archived_at is not null) or new.archived_at is not null)
    then raise exception 'Compte protégé'; end if;
   if new.archived_at is not null and new.balance is distinct from 0 then raise exception 'Solde restant';end if;
 else
   -- Un ancien client procède en plusieurs requêtes. Exiger que la même transaction
   -- ait inscrit sa demande avant toute mutation, y compris au début d'une réinitialisation.
   if tg_table_name='transactions' then
     if current_user='authenticated' and not exists(select from public.movement_requests
       where owner_id=auth.uid() and xmin=pg_current_xact_id()::xid)
     then raise exception 'Mouvement atomique requis';end if;
     if tg_op='DELETE' and current_user<>'authenticated' then return old;end if;
   end if;
   if tg_op<>'INSERT' and old.account_id is not null and old.account_id::text<>'__total__'
    and exists(select from public.accounts where id::text=old.account_id::text and user_id=old.user_id and archived_at is not null)
    then raise exception 'Compte archivé'; end if;
   if tg_op='DELETE' then return old; end if;
   if new.account_id is not null and (tg_table_name='transactions' or new.account_id::text<>'__total__') then
    perform id from public.accounts where id::text=new.account_id::text and user_id=new.user_id and archived_at is null for share;
    if not found then raise exception 'Compte inaccessible';end if;
   end if;
 end if;
 return new;
end $$;
create trigger accounts_protected before insert or update on public.accounts for each row execute function coffre.guard();
create trigger tx_protected before insert or update or delete on public.transactions for each row execute function coffre.guard();
create trigger goals_protected before insert or update on public.objectives for each row execute function coffre.guard();

-- Regrouper les changements d'une transaction (dont les imports) avant de mesurer le solde final.
create function coffre.on_change() returns trigger language plpgsql security definer set search_path='' as $$
declare u uuid;
begin
 if tg_table_name='profiles' then u:=new.id;
 elsif tg_op='DELETE' then u:=old.user_id;
 else u:=new.user_id; end if;
 if not exists(select from auth.users where id=u) then return null; end if;
 if auth.uid() is not null and auth.uid()<>u then raise exception 'Propriétaire incorrect';end if;
 if not exists(select from coffre.pending where user_id=u and last_tx=txid_current()) then
   perform coffre.cycle(u,true,false);
   update coffre.pending set last_tx=txid_current() where user_id=u;
 end if;
 return null;
end $$;
create constraint trigger snapshot_account after insert or update of balance,name,type,archived_at on public.accounts
 deferrable initially deferred for each row execute function coffre.on_change();
create constraint trigger score_profile after insert or update of charges,horizon,situation on public.profiles
 deferrable initially deferred for each row execute function coffre.on_change();
create constraint trigger score_settings after insert or update of revenu,goal,budget,currency on public.settings
 deferrable initially deferred for each row execute function coffre.on_change();
create constraint trigger score_goal after insert or update of current,target,is_main,account_id or delete on public.objectives
 deferrable initially deferred for each row execute function coffre.on_change();

create function coffre.archive_account(entry text,archive boolean) returns boolean language plpgsql
security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 perform coffre.lock_owner(u);
 if archive is null or exists(select from public.objectives where user_id=u and account_id::text=entry)
 then raise exception 'Détacher les objectifs liés';end if;
 update public.accounts set archived_at=case when archive then coffre.instant() end
 where user_id=u and id::text=entry and (archived_at is null)=archive and balance=0;
 if not found then raise exception 'Compte inaccessible ou solde restant';end if;
 if exists(select from public.objectives where user_id=u and account_id::text=entry)
 then raise exception 'Objectif lié pendant la modification';end if;
 return true;
end $$;

-- Patch partiel, jamais de remplacement par la seule liste des comptes actifs.
create function coffre.revise_month(entry text,expected bigint,period_start date,
 amount text,changes jsonb,certified boolean,restore bigint default null)
 returns boolean language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); t timestamptz; m date; h public.net_worth_history%rowtype;
 old public.net_worth_history%rowtype; a public.accounts%rowtype;
 v jsonb; labels jsonb; patch record; k text; n numeric; l numeric; b numeric; e numeric;
begin
 perform coffre.lock_owner(u);t:=coffre.instant();
 if expected is null or period_start is null or period_start>coffre.month_of(t)
  or period_start<date '1900-01-01' or extract(day from period_start)<>1 then raise exception 'Période invalide'; end if;
 m:=period_start;
 select * into old from public.net_worth_history where user_id=u and month_date>=m and month_date<m+interval '1 month' for update;
 if old.id::text is distinct from entry or coalesce(old.revision,-1)<>expected then
   raise exception 'Relevé modifié' using errcode='40001';
 end if;
 h:=old;
 if restore is not null then
   select (jsonb_populate_record(null::public.net_worth_history,previous)).* into strict h
     from public.history_versions where user_id=u and history_versions.entry=$1 and revision=restore;
   if h.user_id is distinct from u or h.id is distinct from old.id or h.month_date<>old.month_date then raise exception 'Version incompatible';end if;
   if (h.account_values,h.snapshot,h.total,h.complete,h.livret,h.banque,h.especes)
      is not distinct from (old.account_values,old.snapshot,old.total,old.complete,old.livret,old.banque,old.especes) then return false; end if;
 else
   amount:=coalesce(amount,old.total::text);
   if amount is null or amount !~ '^-?[0-9]{1,12}([.][0-9]{1,2})?$' or certified is null or
     jsonb_typeof(changes) is distinct from 'object' or length(changes::text)>100000 then raise exception 'Saisie invalide';end if;
   v:=coalesce(h.account_values,'{}');labels:=coalesce(h.snapshot->'accounts','{}');
   if jsonb_typeof(v)<>'object' then raise exception 'Format historique à contrôler';end if;
   for patch in select * from jsonb_each_text(changes) loop
     k:=patch.key;
     if patch.value is null or patch.value !~ '^-?[0-9]{1,12}([.][0-9]{1,2})?$' then raise exception 'Montant invalide';end if;
     if not v?k then
       select * into strict a from public.accounts where user_id=u and id::text=k;
       labels:=labels||jsonb_build_object(k,jsonb_build_object('name',a.name,'type',a.type,'source','manual'));
     elsif (v->>k)::numeric=patch.value::numeric then continue;
     end if;
     v:=v||jsonb_build_object(k,patch.value);
   end loop;
   if entry is not null and v=coalesce(old.account_values,'{}') and amount::numeric=old.total and certified=old.complete then return false;end if;
   if certified and (v='{}' or exists(select from jsonb_each_text(v) where value is null)
      or (select sum(value::numeric) from jsonb_each_text(v))<>amount::numeric) then raise exception 'Répartition incomplète';end if;
   h.total:=amount::numeric;
   if h.total<>amount::numeric then raise exception 'Précision insuffisante';end if;
   h.complete:=certified;h.account_values:=v;
   h.snapshot:=(coalesce(h.snapshot,'{}')-'legacyGroups')||jsonb_build_object('accounts',labels,'origin','manual');
   -- Ne pas réattribuer les anciennes catégories quand le type historique est inconnu.
   if certified and not exists(select from jsonb_object_keys(v) i where labels->i->>'type' is null) then
     select coalesce(sum(value::numeric) filter(where labels->key->>'type'='livret'),0),
      coalesce(sum(value::numeric) filter(where labels->key->>'type'='banque'),0),
      coalesce(sum(value::numeric) filter(where labels->key->>'type'='especes'),0) into l,b,e from jsonb_each_text(v);
     h.livret:=l;h.banque:=b;h.especes:=e;
   elsif h.total is distinct from old.total or old.snapshot->>'legacyGroups'='true' then
     h.snapshot:=h.snapshot||'{"legacyGroups":true}';
   end if;
 end if;
 if entry is null then
   insert into public.net_worth_history(user_id,month_date,month_label,total,livret,banque,especes,account_values,snapshot,revision,phase,complete,recorded_at)
    values(u,m,to_char(m,'YYYY-MM'),h.total,h.livret,h.banque,h.especes,h.account_values,h.snapshot,1,'manual',h.complete,t);
 else
   insert into public.history_versions values(u,entry,expected,t,case when restore is null then 'edit' else 'restore' end,restore,to_jsonb(old));
   update public.net_worth_history set total=h.total,account_values=h.account_values,snapshot=h.snapshot,revision=expected+1,
    livret=h.livret,banque=h.banque,especes=h.especes,complete=h.complete,phase='manual',recorded_at=t,captured_at=h.captured_at
    where user_id=u and id=old.id;
 end if;
 -- Une correction ne déclenche ni création ni clôture d'un autre relevé.
 update coffre.pending set measured_at=t,details=coffre.score(u) where user_id=u and period=coffre.month_of(t);
 return true;
end $$;

-- Format fermé. Une seule vue transactionnelle, décimales intactes dans le texte exporté.
-- Ajouter toute colonne métier supplémentaire SEULEMENT après examen du vrai schéma.
create function public.portable_data() returns text language sql stable security invoker set search_path='' as $$
 with owner as (select auth.uid() u)
 select jsonb_build_object(
 'accounts',(select jsonb_agg(r order by id) from (select id,name,type,bank,icon,balance,archived_at from public.accounts where user_id=u) r),
 'transactions',(select jsonb_agg(r order by id) from (select id,account_id,account_name,date,description,category,amount,type from public.transactions where user_id=u) r),
 'objectives',(select jsonb_agg(r order by id) from (select id,name,target,current,target_date,color,is_main,account_id,sort_order from public.objectives where user_id=u) r),
 'net_worth_history',(select jsonb_agg(r order by month_date) from (select id,month_date,month_label,total,livret,banque,especes,account_values,snapshot,revision,phase,complete,captured_at,recorded_at,created_at from public.net_worth_history where user_id=u) r),
 'history_versions',(select jsonb_agg(r order by entry,revision) from (select entry,revision,saved_at,action,restored_from,previous-'user_id' as previous from public.history_versions where user_id=u) r),
 'score_history',(select jsonb_agg(r order by month) from (select month,score,goal,epargne,coussin,regularite,diversite,method,measured_at,period,details,created_at from public.score_history where user_id=u) r),
 'profiles',(select jsonb_agg(r) from (select prenom,situation,age,charges,horizon from public.profiles where id=u) r),
 'settings',(select jsonb_agg(r) from (select revenu,budget,goal,currency,date_format from public.settings where user_id=u) r),
 'account_types',(select jsonb_agg(r order by value) from (select value,label from public.account_types where user_id=u) r),
 'transaction_categories',(select jsonb_agg(r order by label) from (select label from public.transaction_categories where user_id=u) r),
 'notification_prefs',(select jsonb_agg(r) from (select push_enabled,notif_mensuel,notif_objectif,notif_hebdo,last_mensuel_sent,last_hebdo_sent from public.notification_prefs where user_id=u) r)
 )::text from owner where u is not null
$$;
-- API publique sans élévation de privilèges. Ne jamais exposer le schéma coffre via la Data API.
create function public.archive_account(entry text,archive boolean) returns boolean
 language sql security invoker set search_path='' as $$select coffre.archive_account($1,$2)$$;
create function public.revise_month(entry text,expected bigint,period_start date,
 amount text,changes jsonb,certified boolean,restore bigint default null) returns boolean
 language sql security invoker set search_path='' as $$select coffre.revise_month($1,$2,$3,$4,$5,$6,$7)$$;
create function public.ensure_current_month() returns text language sql security invoker
 set search_path='' as $$select coffre.ensure_current_month()$$;
revoke all on function public.ensure_current_month() from public,anon,authenticated;
grant execute on function public.ensure_current_month() to authenticated;
revoke all on all functions in schema coffre from public,anon,authenticated;
grant usage on schema coffre to authenticated;
grant execute on function coffre.ensure_current_month(),coffre.archive_account(text,boolean),coffre.revise_month(text,bigint,date,text,jsonb,boolean,bigint) to authenticated;
revoke all on function public.archive_account(text,boolean),public.revise_month(text,bigint,date,text,jsonb,boolean,bigint),public.portable_data() from public,anon,authenticated;
grant execute on function public.archive_account(text,boolean),public.revise_month(text,bigint,date,text,jsonb,boolean,bigint),public.portable_data() to authenticated;
commit;

-- Deux passages UTC couvrent les deux minuits de Paris. Le contrôle par jour local
-- écarte le second passage si le premier a déjà traité la journée.
-- Plan séparé NON ACTIVÉ. Après validation seulement, planificateur UTC, propriétaire contrôlé.
-- select cron.schedule('patrimoine-daily','0 22,23 * * *','select coffre.daily()');
-- Une ligne récapitulative par mois et tâche. Purge éventuelle après 24 mois sur autorisation distincte.
