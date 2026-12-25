#!/usr/bin/env bash
# Build dos fixtures e testes contra preview e dev.
#   clone: o build.sh copia os fixtures para content/, como faz com o clone
#   link:  content/ é um link para uma pasta fora do projeto, como no dia a dia
set -euo pipefail

mode="${1:-}"
if [[ $mode != clone && $mode != link ]]; then
  echo "uso: run.sh <clone|link>" >&2
  exit 2
fi
cd "$(dirname "$0")/../.."
source tests/e2e/content-guard.sh
install_fixture_images

if [[ $mode == clone ]]; then
  CONTENT_SOURCE=tests/fixtures/content bash build.sh
else
  # Uma cópia, para nada escrever nos fixtures através do link.
  cp -R tests/fixtures/content "$scratch/content"
  ln -s "$scratch/content" content
  # Sem o build.sh, as dependências do conteúdo são instaladas aqui.
  (cd content && bun install --frozen-lockfile)
  bun astro sync
  bun astro build
  bun pagefind --site dist
fi

bunx playwright test posts.spec.ts site.spec.ts
E2E_SERVER=dev bunx playwright test posts.spec.ts
