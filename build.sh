#!/usr/bin/env bash
# Traz o conteúdo para content/ e gera o site em dist/.
#   CONTENT_REF     branch do blog-content (padrão: main)
#   CONTENT_SOURCE  pasta local copiada no lugar do clone (usada nos testes)
#   SHOW_DRAFTS     publicar os rascunhos: só quando o conteúdo não é o clone do
#                   main; "false" mostra o build de produção de outro conteúdo
# Um comando por linha: numa cadeia com && o `set -e` não interrompe o script.
set -euo pipefail

CONTENT_REPO="https://github.com/tpougy/blog-content.git"
CONTENT_REF="${CONTENT_REF:-main}"
CONTENT_SOURCE="${CONTENT_SOURCE:-}"

# O clone do main é o site publicado, e nada no ambiente faz os rascunhos
# entrarem nele.
if [[ -z $CONTENT_SOURCE && $CONTENT_REF == main ]]; then
  SHOW_DRAFTS=false
fi
export SHOW_DRAFTS="${SHOW_DRAFTS:-true}"

# O caminho relativo vale a partir de onde o script foi chamado.
if [[ -n $CONTENT_SOURCE ]]; then
  if [[ ! -d $CONTENT_SOURCE ]]; then
    echo "CONTENT_SOURCE não existe ou não é uma pasta: $CONTENT_SOURCE" >&2
    exit 1
  fi
  CONTENT_SOURCE="$(cd "$CONTENT_SOURCE" && pwd -P)"
fi

cd "$(dirname "$0")"

if [[ -n $CONTENT_SOURCE ]]; then
  # Apagar content/ abaixo apagaria uma origem de dentro dele, e uma pasta que o
  # contém seria copiada para dentro de si mesma.
  target="$(pwd -P)/content/"
  if [[ $target == "${CONTENT_SOURCE%/}/"* ]] ||
    [[ ! -L content && "$CONTENT_SOURCE/" == "$target"* ]]; then
    echo "CONTENT_SOURCE não pode ser o content/ nem uma pasta que o contenha: $CONTENT_SOURCE" >&2
    exit 1
  fi
  echo "Copying content from $CONTENT_SOURCE..."
  rm -rf content
  cp -R "$CONTENT_SOURCE" content
else
  echo "Cloning blog-content ($CONTENT_REF)..."
  rm -rf content
  git clone --depth=1 --branch "$CONTENT_REF" "$CONTENT_REPO" content
fi

# Sem posts o Astro só avisa e publicaria o blog vazio.
if [[ -z $(find content/posts -name article.svx -print -quit 2>/dev/null) ]]; then
  echo "Nenhum article.svx em $PWD/content/posts (conteúdo de ${CONTENT_SOURCE:-$CONTENT_REPO, branch $CONTENT_REF}): os posts precisam se chamar article.svx (posts/{en,pt}/NN-slug/article.svx)" >&2
  exit 1
fi

# Um post só com article.md (formato antigo) sumiria do site sem aviso. Ao lado
# de um article.svx, como durante a troca, ele é ignorado.
forgotten="$(find content/posts -name article.md |
  while IFS= read -r file; do
    if [[ ! -f ${file%.md}.svx ]]; then echo "  ${file%/*}: tem article.md e não tem article.svx"; fi
  done)"
if [[ -n $forgotten ]]; then
  echo "Posts que não seriam publicados (o post precisa se chamar article.svx):" >&2
  echo "$forgotten" >&2
  exit 1
fi

if [[ -f content/package.json ]]; then
  if [[ ! -f content/bun.lock ]]; then
    echo 'content/package.json exige bun.lock; rode "bun install" no blog-content e faça commit do bun.lock' >&2
    exit 1
  fi
  (cd content && bun install --frozen-lockfile)
fi

echo "Building..."
# --force: o Astro guarda o HTML dos .md em node_modules/.astro, que o Cloudflare
# traz de volta entre builds, e não vê mudanças nas opções do Expressive Code: a
# página ficaria apontando para uma folha de estilo que não existe mais. O cache
# de imagens fica.
bun astro sync --force
bun astro build --force
bun pagefind --site dist

echo "Build complete."
