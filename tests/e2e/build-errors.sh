#!/usr/bin/env bash
# Cada caso estraga uma cópia dos fixtures e exige que o build.sh falhe citando
# o problema.
set -euo pipefail

cd "$(dirname "$0")/../.."
source tests/e2e/content-guard.sh

failures=0
post="posts/pt/02-texto/article.svx"

# Copia os fixtures para uma pasta nova e imprime o caminho dela.
fixtures() {
  local dir
  dir="$(mktemp -d "$scratch/XXXXXX")"
  cp -R tests/fixtures/content/. "$dir"
  echo "$dir"
}

# expect_failure <nome> <texto esperado> [VAR=valor...]
expect_failure() {
  local name="$1" text="$2" status=0 log="$scratch/build.log"
  shift 2
  env "$@" bash build.sh >"$log" 2>&1 || status=$?
  if ((status != 0)) && grep -qF -- "$text" "$log" &&
    ! grep -qF "Build complete." "$log"; then
    echo "ok    $name (exit $status): $(grep -m1 -F -- "$text" "$log")"
  else
    echo "FALHA $name (exit $status), esperava \"$text\""
    tail -n 30 "$log"
    failures=$((failures + 1))
  fi
}

expect_failure "branch inexistente" "nao-existe" CONTENT_REF=nao-existe

expect_failure "CONTENT_SOURCE inexistente" "CONTENT_SOURCE não existe" \
  CONTENT_SOURCE=pasta-que-nao-existe

for ancestor in . ..; do
  expect_failure "CONTENT_SOURCE=$ancestor" "nem uma pasta que o contenha" \
    CONTENT_SOURCE="$ancestor"
done

dir="$(fixtures)"
for article in "$dir"/posts/*/*/article.svx; do
  mv "$article" "${article%.svx}.md"
done
expect_failure "nenhum article.svx" "os posts precisam se chamar article.svx" \
  CONTENT_SOURCE="$dir"

# Uma pasta que ficou no formato antigo sumiria do site sem aviso.
dir="$(fixtures)"
mv "$dir/posts/pt/02-texto/article.svx" "$dir/posts/pt/02-texto/article.md"
expect_failure "article.md sem article.svx" "posts/pt/02-texto: tem article.md" \
  CONTENT_SOURCE="$dir"

dir="$(fixtures)"
echo '{ "private": true }' >"$dir/package.json"
rm "$dir/bun.lock"
expect_failure "package.json sem lock" "bun.lock" CONTENT_SOURCE="$dir"

dir="$(fixtures)"
rm "$dir/posts/pt/02-texto/assets/chart.png"
expect_failure "imagem inexistente" "article.svx" CONTENT_SOURCE="$dir"

dir="$(fixtures)"
sed -i 's/Caixa\.svelte/NaoExiste.svelte/' "$dir/posts/pt/03-vivo/article.svx"
expect_failure "componente inexistente" "NaoExiste.svelte" CONTENT_SOURCE="$dir"

dir="$(fixtures)"
sed -i '/^title:/d' "$dir/$post"
expect_failure "frontmatter sem title" "title: Required" CONTENT_SOURCE="$dir"

# O mesmo erro que o dev.spec.ts usa.
dir="$(fixtures)"
sed -i 's/PT Text with/PT { Text with/' "$dir/$post"
expect_failure "chave sem fechar" "$post" CONTENT_SOURCE="$dir"

dir="$(fixtures)"
line=$(($(wc -l <"$dir/$post") + 2))
printf '\n{#if true}\n\nsem fechar\n' >>"$dir/$post"
expect_failure "bloco {#if} aberto" "$post:$line: bloco {#if} sem {/if}" \
  CONTENT_SOURCE="$dir"

# Um rascunho não é publicado, mas o erro nele para o build do mesmo jeito.
draft="posts/pt/06-rascunho/article.svx"

dir="$(fixtures)"
sed -i 's/^rascunhopostpt$/rascunho { sem fechar/' "$dir/$draft"
expect_failure "rascunho com chave sem fechar" "$draft" \
  CONTENT_SOURCE="$dir" SHOW_DRAFTS=false

dir="$(fixtures)"
rm "$dir/posts/pt/06-rascunho/assets/rascunho.png"
expect_failure "rascunho com imagem inexistente" "$draft" \
  CONTENT_SOURCE="$dir" SHOW_DRAFTS=false

dir="$(fixtures)"
printf '\n<svelte:head><title>x</title></svelte:head>\n' >>"$dir/$draft"
expect_failure "rascunho com svelte:head" "06-rascunho/article.svx usa <svelte:head>" \
  CONTENT_SOURCE="$dir" SHOW_DRAFTS=false

# O mdsvex também não compila um bloco escrito numa linha só.
dir="$(fixtures)"
line=$(($(wc -l <"$dir/$post") + 2))
printf '\n{#if true}x{/if}\n' >>"$dir/$post"
expect_failure "bloco numa linha só" \
  "$post:$line: bloco {#if} sem {/if} (as tags de abertura e de fechamento precisam estar em linhas próprias)" \
  CONTENT_SOURCE="$dir"

# O único {/if} fecha o bloco de dentro; quem ficou aberto é o de fora.
dir="$(fixtures)"
line=$(($(wc -l <"$dir/$post") + 2))
printf '\n{#if true}\n\n{#if true}\n\nx\n\n{/if}\n' >>"$dir/$post"
expect_failure "{#if} aninhado sem o de fora" "$post:$line: bloco {#if} sem {/if}" \
  CONTENT_SOURCE="$dir"

# Aqui é o de dentro que ficou aberto: o erro aponta a linha dele.
dir="$(fixtures)"
line=$(($(wc -l <"$dir/$post") + 4))
printf '\n{#if true}\n\n{#each [1] as n}\n\n{n}\n\n{/if}\n\ntexto\n' >>"$dir/$post"
expect_failure "{#each} aberto dentro de {#if}" \
  "$post:$line: bloco {#each} sem {/each}" CONTENT_SOURCE="$dir"

dir="$(fixtures)"
echo 'throw new Error("falha-plugin");' >"$dir/mdsvex/plugins.js"
expect_failure "plugins.js que lança" \
  "content/mdsvex/plugins.js não pôde ser carregado: falha-plugin" \
  CONTENT_SOURCE="$dir"

dir="$(fixtures)"
echo 'await null; export default [];' >"$dir/mdsvex/plugins.js"
expect_failure "plugins.js com await solto" \
  "content/mdsvex/plugins.js não pôde ser carregado" CONTENT_SOURCE="$dir"

# Só o corpo do post vai para a página: o que fosse para o <head> sumiria.
dir="$(fixtures)"
printf '\n<svelte:head>\n  <title>sumiria</title>\n</svelte:head>\n' >>"$dir/$post"
expect_failure "<svelte:head> num post" "$post usa <svelte:head>" \
  CONTENT_SOURCE="$dir"

# Um plugin que quebra ao ler um post.
dir="$(fixtures)"
sed -i 's/node\.attrs\["data-marca"\] = "conteudo";/throw new Error("falha-no-post");/' \
  "$dir/mdsvex/marca-titulos.js"
expect_failure "plugin que lança num post" "falha-no-post" CONTENT_SOURCE="$dir"

dir="$(fixtures)"
printf '\n:::inexistente\nx\n:::\n' >>"$dir/$post"
expect_failure "bloco ::: que não existe" "inexistente" CONTENT_SOURCE="$dir"

# Em conflito de elemento vale o do conteúdo: o img dele, no lugar do img do
# blog, é o que o build tenta desenhar.
dir="$(fixtures)"
echo '<script>throw new Error("img-do-conteudo");</script>' \
  >"$dir/components/Imagem.svelte"
echo 'export { default as img } from "../components/Imagem.svelte";' \
  >>"$dir/mdsvex/elements.js"
expect_failure "img do conteúdo ganha do img do blog" "img-do-conteudo" \
  CONTENT_SOURCE="$dir"

# Dois casos que têm de construir. Na troca, article.md e article.svx convivem na
# mesma pasta. E um componente com css="injected" põe o <style> no <head>, sem
# que o post use <svelte:head>.
dir="$(fixtures)"
cp "$dir/$post" "$dir/${post%.svx}.md"
printf '%s\n' '<svelte:options css="injected" />' '<p class="x">x</p>' \
  '<style>.x { color: red; }</style>' >"$dir/components/Injetado.svelte"
printf '%s\n' '' '<script>' '  import Injetado from "$components/Injetado.svelte";' \
  '</script>' '' '<Injetado />' >>"$dir/$post"
if CONTENT_SOURCE="$dir" bash build.sh >"$scratch/build.log" 2>&1; then
  echo "ok    article.md ao lado de article.svx e css injetado constroem"
else
  echo "FALHA article.md ao lado de article.svx ou css injetado"
  tail -n 30 "$scratch/build.log"
  failures=$((failures + 1))
fi

exit $((failures > 0))
