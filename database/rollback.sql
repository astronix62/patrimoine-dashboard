-- Revenir au client précédent, attendre la fin des écritures puis désactiver la RPC.
-- Conserver le registre des requêtes pour préserver la déduplication.
begin;
revoke execute on function public.apply_movements(uuid,text,jsonb,jsonb) from authenticated;
revoke insert on public.movement_requests from authenticated;
commit;
