#!/usr/bin/env bash
# Build dos fixtures e testes contra preview e dev.
#   clone: o build.sh copia os fixtures para content/, como faz com o clone
#   link:  content/ é um link para uma pasta fora do projeto, como no dia a dia
#   minimo: como o clone, com um conteúdo só de texto, sem os opcionais
set -euo pipefail

mode="${1:-}"
if [[ $mode != clone && $mode != link && $mode != minimo ]]; then
  echo "uso: run.sh <clone|link|minimo>" >&2
  exit 2
fi
cd "$(dirname "$0")/../.."
source tests/e2e/content-guard.sh
install_fixture_images
# O store do servidor de dev, que o --force do build não limpa e que guarda HTML
# apontando para folhas de estilo antigas.
rm -f .astro/data-store.json

if [[ $mode == clone ]]; then
  # Primeiro o build de produção, que não publica os rascunhos.
  SHOW_DRAFTS=false CONTENT_SOURCE=tests/fixtures/content bash build.sh
  E2E_DRAFTS=hidden bunx playwright test posts.spec.ts -g "rascunhos"
  CONTENT_SOURCE=tests/fixtures/content bash build.sh
elif [[ $mode == minimo ]]; then
  cp -R tests/fixtures/content "$scratch/content"
  rm -r "$scratch"/content/{components,mdsvex,package.json,bun.lock}
  rm -r "$scratch"/content/posts/*/03-vivo
  # Sem projetos em inglês, para o teste das seções vazias.
  rm -r "$scratch"/content/projects/en
  # O bloco :::nota sai do post de texto, que não pode depender do resto.
  sed -i '/^:::nota/,/^:::$/d' "$scratch"/content/posts/*/02-texto/article.svx
  CONTENT_SOURCE="$scratch/content" bash build.sh
  export E2E_CONTENT=minimo
  # Só os testes do post de texto e das seções vazias.
  bunx playwright test posts.spec.ts -g "post .svx de texto|seção vazia"
  E2E_SERVER=dev bunx playwright test posts.spec.ts -g "post .svx de texto"
  exit
else
  # Uma cópia, para nada escrever nos fixtures através do link.
  cp -R tests/fixtures/content "$scratch/content"
  ln -s "$scratch/content" content
  # Sem o build.sh, as dependências do conteúdo são instaladas aqui.
  (cd content && bun install --frozen-lockfile)
  bun astro sync --force
  # Como o build.sh faz com uma pasta local, o autor vê os rascunhos.
  SHOW_DRAFTS=true bun astro build --force
fi

bunx playwright test posts.spec.ts site.spec.ts style.spec.ts
E2E_SERVER=dev bunx playwright test posts.spec.ts
# Escreve no content/: depois dos outros, com um servidor só dele.
E2E_SERVER=dev E2E_SERVER_LOG="$scratch/dev.log" \
  bunx playwright test dev.spec.ts
