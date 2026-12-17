-- Carnet de vol en ligne (quelques pilotes du club). À exécuter une fois dans l'éditeur SQL de Supabase.
-- Une seule table, aucune donnée de licence, médicale ou d'adresse. Pas de SECURITY DEFINER.
-- Chaque pilote ne voit et ne modifie que ses vols, et seulement après double authentification (aal2).

create table if not exists public.flights (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  flight_date  date not null,
  registration text not null,
  dep          text not null,
  arr          text not null,
  block_off    time not null,
  block_on     time not null,
  landings     smallint not null default 1,
  night        boolean not null default false,
  remark       text not null default '',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint flights_dep_icao  check (dep ~ '^[A-Z]{4}$'),
  constraint flights_arr_icao  check (arr ~ '^[A-Z]{4}$'),
  constraint flights_reg       check (registration ~ '^[A-Z0-9-]{2,10}$'),
  constraint flights_block     check (block_on > block_off),   -- shortcut: un vol qui passe minuit UTC est refusé ; saisir deux lignes
  constraint flights_landings  check (landings between 0 and 50),
  constraint flights_remark    check (char_length(remark) <= 500),
  -- current_date est en UTC : +1 jour pour qu'un vol saisi à Paris juste après minuit ne soit pas « futur »
  constraint flights_date      check (flight_date >= date '1990-01-01' and flight_date <= current_date + 1)
);
-- note : un CHECK avec current_date n'est vérifié qu'à l'écriture (accepté par PostgreSQL, il ne bloque pas les anciennes lignes)

create index if not exists flights_user_date on public.flights (user_id, flight_date desc);

-- updated_at tenu à jour ; fonction ordinaire (SECURITY INVOKER) au search_path vide (exigé par le Security Advisor)
create or replace function public.flights_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end $$;
drop trigger if exists flights_touch on public.flights;
create trigger flights_touch before update on public.flights for each row execute function public.flights_touch();

-- Droits : rien pour anon. authenticated n'écrit que les colonnes de données :
-- id, user_id, created_at et updated_at ne peuvent ni être choisis à l'insertion ni modifiés ensuite.
revoke all on public.flights from public, anon, authenticated;
grant select, delete on public.flights to authenticated;
grant insert (flight_date, registration, dep, arr, block_off, block_on, landings, night, remark) on public.flights to authenticated;
grant update (flight_date, registration, dep, arr, block_off, block_on, landings, night, remark) on public.flights to authenticated;
revoke execute on function public.flights_touch() from public, anon, authenticated;

alter table public.flights enable row level security;
alter table public.flights force row level security;

-- PostgreSQL refuse WITH CHECK sur SELECT et DELETE (seul USING y a un sens) ; INSERT n'accepte que WITH CHECK ; UPDATE a les deux.
drop policy if exists flights_select on public.flights;
drop policy if exists flights_insert on public.flights;
drop policy if exists flights_update on public.flights;
drop policy if exists flights_delete on public.flights;
create policy flights_select on public.flights for select to authenticated
  using ((select auth.uid()) = user_id and (select auth.jwt() ->> 'aal') = 'aal2');
create policy flights_insert on public.flights for insert to authenticated
  with check ((select auth.uid()) = user_id and (select auth.jwt() ->> 'aal') = 'aal2');
create policy flights_update on public.flights for update to authenticated
  using ((select auth.uid()) = user_id and (select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.uid()) = user_id and (select auth.jwt() ->> 'aal') = 'aal2');
create policy flights_delete on public.flights for delete to authenticated
  using ((select auth.uid()) = user_id and (select auth.jwt() ->> 'aal') = 'aal2');

-- RGPD : export = select de ses vols (CSV dans le site) ; effacement = delete de tous ses vols (bouton du site).
-- Le compte lui-même (auth.users) est supprimé par l'administrateur sur demande ; ses vols partent avec (ON DELETE CASCADE).
