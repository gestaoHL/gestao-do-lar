#!/usr/bin/env bash
# Gera o build apontando para a nuvem e publica no branch gh-pages.
# Uso: VITE_SUPABASE_URL=... VITE_SUPABASE_PUBLISHABLE_KEY=... bash scripts/publicar.sh
set -euo pipefail
: "${VITE_SUPABASE_URL:?}" "${VITE_SUPABASE_PUBLISHABLE_KEY:?}"
npm run build
remoto="$(git remote get-url origin)"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
cp -r dist/. "$tmp/"; touch "$tmp/.nojekyll"
cd "$tmp"
git init -q -b gh-pages
git config core.autocrlf false
git add -A
git -c user.name=gestaoHL -c user.email=gestaoHL@users.noreply.github.com commit -qm "Publica a página"
git -c credential.helper= -c credential.helper='!f() { echo username=gestaoHL; echo "password=$(gh auth token -u gestaoHL)"; }; f' \
  push -q -f "$remoto" gh-pages
