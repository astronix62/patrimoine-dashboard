-- Proposition à tester sur une copie de schéma. Ne pas exécuter au chargement.
begin;
create table public.movement_requests (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  request_id uuid not null,
  created_at timestamptz not null default now(),
  primary key(owner_id,request_id)
);
alter table public.movement_requests enable row level security;
revoke all on public.movement_requests from public, anon, authenticated;
grant select,insert on public.movement_requests to authenticated;
create policy read_own on public.movement_requests for select to authenticated using (owner_id=auth.uid());
create policy insert_own on public.movement_requests for insert to authenticated with check (owner_id=auth.uid());

create function public.apply_movements(request_id uuid,operation text,items jsonb,previous jsonb default null)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  oldrow public.transactions%rowtype;
  item public.transactions%rowtype;
  elem jsonb;
  account_name_value public.accounts.name%type;
  n integer := jsonb_array_length(items);
begin
  if uid is null or request_id is null or operation is null or n is null or
     not ((operation='add' and n between 1 and 5000 and previous is null)
      or (operation='edit' and n=1 and previous is not null)
      or (operation='delete' and n=0 and previous is not null)) then
    raise exception 'Requête invalide';
  end if;
  insert into public.movement_requests(owner_id,request_id) values(uid,$1) on conflict do nothing;
  if not found then return false; end if;
  if operation <> 'add' then
    select t.* into strict oldrow from public.transactions t
      where t.user_id=uid and t.id::text=previous->>'id' for update;
    if oldrow.account_id is null or oldrow.account_id::text is distinct from previous->>'account_id'
      or oldrow.amount is distinct from (previous->>'amount')::numeric
      or oldrow.type::text is distinct from previous->>'type'
      or oldrow.description is distinct from previous->>'description'
      or oldrow.category is distinct from previous->>'category'
      or oldrow.date is distinct from (previous->>'date')::date then
      raise exception 'Mouvement modifié';
    end if;
  end if;
  -- Ordre déterministe des verrous pour les mouvements entre comptes.
  perform a.id from public.accounts a where a.user_id=uid and
    (a.id=oldrow.account_id or a.id::text in (select value->>'account_id' from jsonb_array_elements(items)))
    order by a.id for update;
  if operation <> 'add' then
    update public.accounts set balance=balance+(case when oldrow.type='income' then -oldrow.amount else oldrow.amount end)
      where user_id=uid and id=oldrow.account_id and balance is not null;
    if not found then raise exception 'Compte source inaccessible'; end if;
    if operation='delete' then
      delete from public.transactions where user_id=uid and id=oldrow.id;
      if not found then raise exception 'Suppression refusée'; end if;
    end if;
  end if;
  for elem in select value from jsonb_array_elements(items) loop
    item:=jsonb_populate_record(null::public.transactions,elem);
    if item.amount is null or item.amount<>(elem->>'amount')::numeric or item.amount<>round(item.amount,2) or item.amount<=0 or item.amount::text in ('NaN','Infinity')
      or item.type is null or item.type not in ('income','expense')
      or item.date is null or coalesce(trim(item.description),'')='' then
      raise exception 'Mouvement invalide';
    end if;
    update public.accounts set balance=balance+(case when item.type='income' then item.amount else -item.amount end)
      where id=item.account_id and user_id=uid and balance is not null returning name into account_name_value;
    if not found then raise exception 'Compte inaccessible'; end if;
    if operation='add' then
      insert into public.transactions(user_id,account_id,account_name,date,description,category,amount,type)
        values(uid,item.account_id,account_name_value,item.date,item.description,item.category,item.amount,item.type);
    else
      update public.transactions set account_id=item.account_id,account_name=account_name_value,date=item.date,
        description=item.description,category=item.category,amount=item.amount,type=item.type
        where id=oldrow.id and user_id=uid;
    end if;
    if not found then raise exception 'Mouvement refusé'; end if;
  end loop;
  return true;
end $$;
revoke all on function public.apply_movements(uuid,text,jsonb,jsonb) from public, anon;
grant execute on function public.apply_movements(uuid,text,jsonb,jsonb) to authenticated;
commit;
