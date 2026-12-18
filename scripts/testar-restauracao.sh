#!/usr/bin/env bash
# Ensaio de restauração no ambiente LOCAL: copia o banco para uma base temporária e compara as linhas.
set -euo pipefail
c=supabase_db_Gestao_do_lar
base=restauracao_teste
sql() { docker exec -i "$c" psql -U postgres -d "$1" -qtA -v ON_ERROR_STOP=1 -c "$2"; }
contar="select string_agg(format('%s=%s', t, (xpath('/row/n/text()', query_to_xml(format('select count(*) n from %s', t), false, true, '')))[1]::text), ' ' order by t)
  from (select schemaname || '.' || tablename as t from pg_tables where schemaname in ('public', 'privado')
        union all select 'auth.users' union all select 'storage.objects') x"

if [ -n "$(sql postgres "select 1 from pg_database where datname = '$base'")" ]; then
  echo "A base $base já existe. Confira e apague antes de repetir."; exit 1
fi
sql postgres "create database $base" >/dev/null
trap 'sql postgres "drop database $base" >/dev/null' EXIT
# Extensões internas do Supabase podem reclamar; o que vale é a comparação das linhas.
docker exec "$c" sh -c "pg_dump -U postgres -Fc postgres | pg_restore -U postgres -d $base" 2>/tmp/restauracao.log || true
antes="$(sql postgres "$contar")"
depois="$(sql "$base" "$contar")"
if [ "$antes" = "$depois" ]; then
  echo "OK: linhas iguais em $(wc -w <<< "$antes") tabelas (avisos do pg_restore: $(grep -c '^pg_restore: error' /tmp/restauracao.log || true))"
else
  echo "DIFERENÇA"; diff <(tr ' ' '\n' <<< "$antes") <(tr ' ' '\n' <<< "$depois") || true; exit 1
fi
