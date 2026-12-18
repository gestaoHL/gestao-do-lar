#!/usr/bin/env bash
# Envia migrações e Edge Functions ao projeto na nuvem.
# Uso: SUPABASE_ACCESS_TOKEN=... bash scripts/implantar.sh <ref-do-projeto> [--dry-run]
set -euo pipefail
ref="$1"; extra="${2:-}"
: "${SUPABASE_ACCESS_TOKEN:?Defina SUPABASE_ACCESS_TOKEN (nunca grave em arquivo do projeto)}"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
cp -r supabase "$tmp/"; rm -rf "$tmp/supabase/.temp" "$tmp/supabase/.branches"
# A CLI atual renomeou esta seção; a versão usada no ambiente local ainda usa o nome antigo.
sed -i 's/^\[inbucket\]/[local_smtp]/' "$tmp/supabase/config.toml"
sb() { npx -y supabase@3.7.0 --workdir "$tmp" "$@" < /dev/null; }
sb link --project-ref "$ref"
sb db push --linked --yes $extra
[ "$extra" = "--dry-run" ] || sb functions deploy --project-ref "$ref" --use-api --yes
