-- Plafond de vols par pilote (carnet en ligne) : un compte ne peut pas remplir la base sans fin.
-- À exécuter une fois dans l'éditeur SQL de Supabase, après 20261217_carnet.sql. Le relancer ne casse rien.
-- 5000 vols : plusieurs vies de pilote de club ; au-delà, l'ajout est refusé avec un message clair.
create or replace function public.flights_limit() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- SECURITY INVOKER : le pilote ne compte que ses vols (RLS)
  if (select count(*) from public.flights where user_id = new.user_id) >= 5000 then
    raise exception 'carnet plein : 5000 vols au plus par pilote' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists flights_limit on public.flights;
create trigger flights_limit before insert on public.flights for each row execute function public.flights_limit();
revoke execute on function public.flights_limit() from public, anon, authenticated;
