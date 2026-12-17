#!/usr/bin/env bash
# Preuve de la sécurité du carnet en ligne (supabase/migrations/20261217_carnet.sql) sur un PostgreSQL local,
# avec un schéma auth simulé comme celui de Supabase : auth.uid() et auth.jwt() lisent le réglage de session request.jwt.claims.
# Usage : bash tests/test_supabase_rls.sh            (lance un PostgreSQL jetable : initdb doit être installé)
#         PGURL=postgres://postgres@localhost/x bash tests/test_supabase_rls.sh   (base vide existante, compte superutilisateur)
# Aucun accès à un vrai projet Supabase.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MIG="$ROOT/supabase/migrations/20261217_carnet.sql"
MIG2="$ROOT/supabase/migrations/20261218_carnet_limite.sql"
TMP="$(mktemp -d)"
RUN=""
if [ -z "${PGURL:-}" ]; then
  BIN="$(dirname "$(command -v initdb 2>/dev/null || ls -d /usr/lib/postgresql/*/bin/initdb /opt/homebrew/opt/postgresql*/bin/initdb /usr/local/opt/postgresql*/bin/initdb 2>/dev/null | sort -V | tail -1)")"
  [ -x "$BIN/initdb" ] || { echo "initdb introuvable : installer PostgreSQL (ou donner PGURL)"; exit 2; }
  if [ "$(id -u)" = 0 ]; then RUN="runuser -u postgres --"; chown postgres "$TMP"; fi   # initdb refuse root
  $RUN "$BIN/initdb" -D "$TMP/data" -U postgres -A trust --no-sync >/dev/null
  $RUN "$BIN/pg_ctl" -D "$TMP/data" -l "$TMP/log" -w -o "-k $TMP -p 54329 -c listen_addresses=''" start >/dev/null
  trap '$RUN "$BIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1; rm -rf "$TMP"' EXIT
  PGURL="postgresql://postgres@/postgres?host=$TMP&port=54329"
  PSQL="$BIN/psql"
else
  trap 'rm -rf "$TMP"' EXIT
  PSQL="$(command -v psql)"
fi
psql_q() { "$PSQL" "$PGURL" -X -q -v ON_ERROR_STOP=1 "$@"; }

# ---------- Supabase simulé : schéma auth, rôles, deux pilotes
psql_q <<'SQL'
do $$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
grant usage on schema auth, public to anon, authenticated;
insert into auth.users values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'), ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
SQL
psql_q -f "$MIG"
psql_q -f "$MIG2"
psql_q <<'SQL'
-- outils de test : t.rows (nombre de lignes lues ou touchées attendu), t.err (code d'erreur attendu)
create schema t;
create function t.rows(q text, expected bigint) returns void language plpgsql as $$
declare n bigint;
begin
  if q ~* '^\s*select' then execute format('select count(*) from (%s) s', q) into n;
  else execute q; get diagnostics n = row_count; end if;
  if n is distinct from expected then raise exception 'attendu % ligne(s), obtenu % : %', expected, n, q; end if;
end $$;
create function t.err(q text, states text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'aurait dû échouer (%) : %', states, q using errcode = 'P0002';
exception when others then
  if sqlstate = 'P0002' or position(sqlstate in states) = 0 then raise; end if;
end $$;
grant usage on schema t to anon, authenticated;
-- 2 vols pour A, 1 pour B (écrits en superutilisateur, hors RLS)
insert into public.flights (user_id, flight_date, registration, dep, arr, block_off, block_on, landings, remark) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-12-01', 'F-HAFF', 'LFBP', 'LFBZ', '09:00', '10:00', 1, 'vol A1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '2026-12-02', 'F-HAFF', 'LFBZ', 'LFBP', '11:00', '12:00', 2, 'vol A2'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '2026-12-03', 'F-GXYZ', 'LFBP', 'LFCL', '08:00', '09:30', 1, 'vol B1');
SQL

A=aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa; B=bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb
COLS="flight_date, registration, dep, arr, block_off, block_on, landings, night, remark"
OKV="'2026-12-10', 'F-HAFF', 'LFBP', 'LFBZ', '09:00', '10:00', 1, false, 'ok'"
pass=0; fail=0
# check <nom> <rôle> <claims JSON> <SQL> : exécuté dans une transaction annulée, avec le rôle et le jeton donnés
check() {
  if printf "begin;\nset local role %s;\nselect set_config('request.jwt.claims', '%s', true);\n%s\nrollback;\n" "$2" "$3" "$4" | psql_q >/dev/null 2>"$TMP/err"; then
    pass=$((pass + 1)); echo "ok   $1"
  else
    fail=$((fail + 1)); echo "ÉCHEC $1"; sed 's/^/     /' "$TMP/err"
  fi
}
jA2="{\"sub\":\"$A\",\"aal\":\"aal2\",\"role\":\"authenticated\"}"
jA1="{\"sub\":\"$A\",\"aal\":\"aal1\",\"role\":\"authenticated\"}"
jB2="{\"sub\":\"$B\",\"aal\":\"aal2\",\"role\":\"authenticated\"}"
dq() { printf '%s' "$1" | sed "s/'/''/g"; }   # double les apostrophes (SQL dans une chaîne SQL)
q() { printf "select t.%s;" "$1"; }   # q "rows('…', n)" ; les apostrophes SQL sont doublées dans les chaînes

# anon : ni lecture ni écriture
check "anon ne lit rien"        anon '{"role":"anon"}' "$(q "err('select * from public.flights', '42501')")"
check "anon n'insère rien"      anon '{"role":"anon"}' "$(q "err('insert into public.flights ($COLS) values ($(dq "$OKV"))', '42501')")"
check "anon ne modifie rien"    anon '{"role":"anon"}' "$(q "err('update public.flights set remark = ''x''', '42501')")"
check "anon ne supprime rien"   anon '{"role":"anon"}' "$(q "err('delete from public.flights', '42501')")"
# A en aal2 : ses vols seulement
check "A voit ses 2 vols"       authenticated "$jA2" "$(q "rows('select * from public.flights', 2)")"
check "A ne voit pas B"         authenticated "$jA2" "$(q "rows('select * from public.flights where user_id = ''$B''', 0)")"
check "A ne modifie pas B"      authenticated "$jA2" "$(q "rows('update public.flights set remark = ''x'' where user_id = ''$B''', 0)")"
check "A ne supprime pas B"     authenticated "$jA2" "$(q "rows('delete from public.flights where user_id = ''$B''', 0)")"
check "A modifie ses vols"      authenticated "$jA2" "$(q "rows('update public.flights set remark = ''x''', 2)")"
check "A ajoute un vol (à son nom)" authenticated "$jA2" "$(q "rows('insert into public.flights ($COLS) values ($(dq "$OKV"))', 1)") $(q "rows('select * from public.flights where user_id = ''$A''', 3)")"
check "A n'écrit pas au nom de B" authenticated "$jA2" "$(q "err('insert into public.flights (user_id, $COLS) values (''$B'', $(dq "$OKV"))', '42501')")"
check "A ne change pas user_id" authenticated "$jA2" "$(q "err('update public.flights set user_id = ''$B''', '42501')")"
check "A ne choisit pas l'id"   authenticated "$jA2" "$(q "err('insert into public.flights (id, $COLS) values (gen_random_uuid(), $(dq "$OKV"))', '42501')")"
check "A ne touche pas created_at" authenticated "$jA2" "$(q "err('update public.flights set created_at = now()', '42501')")"
check "RGPD : A efface tout ce qui est à lui, B garde le sien" authenticated "$jA2" "$(q "rows('delete from public.flights', 2)") reset role; select t.rows('select * from public.flights', 1);"
check "B voit son seul vol"     authenticated "$jB2" "$(q "rows('select * from public.flights', 1)")"
# A en aal1 (sans TOTP) : rien
check "aal1 : ne lit rien"      authenticated "$jA1" "$(q "rows('select * from public.flights', 0)")"
check "aal1 : n'insère rien"    authenticated "$jA1" "$(q "err('insert into public.flights ($COLS) values ($(dq "$OKV"))', '42501')")"
check "aal1 : ne modifie rien"  authenticated "$jA1" "$(q "rows('update public.flights set remark = ''x''', 0)")"
check "aal1 : ne supprime rien" authenticated "$jA1" "$(q "rows('delete from public.flights', 0)")"
check "sans jeton : ne lit rien" authenticated '' "$(q "rows('select * from public.flights', 0)")"
check "aal absent : ne lit rien" authenticated "{\"sub\":\"$A\"}" "$(q "rows('select * from public.flights', 0)")"
# CHECK : valeurs fausses refusées (23514)
bad() { check "CHECK refuse $1" authenticated "$jA2" "$(q "err('insert into public.flights ($COLS) values ($(dq "$2"))', '23514')")"; }
bad "OACI en minuscules"    "'2026-12-10', 'F-HAFF', 'lfbp', 'LFBZ', '09:00', '10:00', 1, false, ''"
bad "OACI de 3 lettres"     "'2026-12-10', 'F-HAFF', 'LFBP', 'LFB', '09:00', '10:00', 1, false, ''"
bad "immatriculation longue" "'2026-12-10', 'F-HAFFXXXXXXX', 'LFBP', 'LFBZ', '09:00', '10:00', 1, false, ''"
bad "immatriculation <script>" "'2026-12-10', '<b>', 'LFBP', 'LFBZ', '09:00', '10:00', 1, false, ''"
bad "fin avant début"       "'2026-12-10', 'F-HAFF', 'LFBP', 'LFBZ', '10:00', '09:00', 1, false, ''"
bad "fin égale début"       "'2026-12-10', 'F-HAFF', 'LFBP', 'LFBZ', '10:00', '10:00', 1, false, ''"
bad "51 atterrissages"      "'2026-12-10', 'F-HAFF', 'LFBP', 'LFBZ', '09:00', '10:00', 51, false, ''"
bad "atterrissages négatifs" "'2026-12-10', 'F-HAFF', 'LFBP', 'LFBZ', '09:00', '10:00', -1, false, ''"
bad "remarque de 501 caractères" "'2026-12-10', 'F-HAFF', 'LFBP', 'LFBZ', '09:00', '10:00', 1, false, repeat('x', 501)"
bad "date future"           "current_date + 5, 'F-HAFF', 'LFBP', 'LFBZ', '09:00', '10:00', 1, false, ''"
bad "date avant 1990"       "'1989-12-31', 'F-HAFF', 'LFBP', 'LFBZ', '09:00', '10:00', 1, false, ''"
check "remarque de 500 caractères acceptée" authenticated "$jA2" "$(q "rows('insert into public.flights ($COLS) values (''2026-12-10'', ''F-HAFF'', ''LFBP'', ''LFBZ'', ''09:00'', ''10:00'', 0, true, repeat(''x'', 500))', 1)")"
# plafond : A a 2 vols ; 4997 de plus écrits en superutilisateur (plafond coupé le temps du remplissage), puis le 5000e passe et le 5001e est refusé
FILL="reset role; alter table public.flights disable trigger flights_limit; insert into public.flights (user_id, flight_date, registration, dep, arr, block_off, block_on) select '$A', '2026-12-01', 'F-HAFF', 'LFBP', 'LFBZ', '09:00', '10:00' from generate_series(1, 4997); alter table public.flights enable trigger flights_limit; set local role authenticated;"
check "plafond : 5000e vol accepté, 5001e refusé" authenticated "$jA2" "$FILL $(q "rows('insert into public.flights ($COLS) values ($(dq "$OKV"))', 1)") $(q "err('insert into public.flights ($COLS) values ($(dq "$OKV"))', '23514')")"
check "plafond : B n'est pas gêné par les vols de A" authenticated "$jB2" "$FILL $(q "rows('insert into public.flights ($COLS) values ($(dq "$OKV"))', 1)")"
# structure : RLS activée et forcée, aucune fonction SECURITY DEFINER, 4 politiques réservées à authenticated
check "RLS activée et forcée"   postgres '' "do \$\$ begin if not (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.flights'::regclass) then raise exception 'RLS non forcée'; end if; end \$\$;"
check "aucune SECURITY DEFINER" postgres '' "do \$\$ begin if exists (select from pg_proc where prosecdef and pronamespace = 'public'::regnamespace) then raise exception 'SECURITY DEFINER présente'; end if; end \$\$;"
check "4 politiques, authenticated seulement" postgres '' "do \$\$ begin if (select count(*) from pg_policies where tablename = 'flights' and roles = '{authenticated}') <> 4 or (select count(*) from pg_policies where tablename = 'flights') <> 4 then raise exception 'politiques inattendues'; end if; end \$\$;"
check "updated_at mis à jour"  postgres '' "update public.flights set remark = 'y', updated_at = '2000-01-01' where remark = 'vol B1'; do \$\$ begin if (select updated_at from public.flights where remark = 'y') < now() - interval '1 minute' then raise exception 'updated_at figé'; end if; end \$\$;"
# suppression du compte : ses vols partent avec (ON DELETE CASCADE)
check "compte supprimé => vols supprimés" postgres '' "delete from auth.users where id = '$A'; do \$\$ begin if exists (select from public.flights where user_id = '$A') then raise exception 'vols orphelins'; end if; end \$\$;"

echo "$pass réussis, $fail en échec"
[ "$fail" = 0 ]
