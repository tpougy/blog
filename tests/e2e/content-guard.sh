# Para usar com `source`, a partir da raiz do projeto. Tira o content/ atual do
# caminho (pasta ou link, sem nunca escrever através dele) e o devolve na saída,
# mesmo com erro ou Ctrl+C. $scratch é uma pasta temporária apagada no fim.
backup="content.e2e-backup"
if [[ -e $backup || -L $backup ]]; then
  echo "$backup já existe (execução interrompida?): devolva-o para content antes" >&2
  exit 1
fi
scratch="$(mktemp -d)"
installed=()

restore_content() {
  rm -rf content
  if [[ -e $backup || -L $backup ]]; then mv "$backup" content; fi
  if ((${#installed[@]})); then rm -f "${installed[@]}"; fi
  rm -rf "$scratch"
}
trap restore_content EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [[ -e content || -L content ]]; then mv content "$backup"; fi

# Copia os arquivos de tests/fixtures/public para public/ só durante o teste.
install_fixture_images() {
  local file target
  for file in tests/fixtures/public/images/*; do
    target="public/images/${file##*/}"
    if [[ -e $target ]]; then
      echo "$target já existe: não vou sobrescrever" >&2
      return 1
    fi
    installed+=("$target")
    cp "$file" "$target"
  done
}
