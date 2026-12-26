# Para usar com `source`, a partir da raiz do projeto. Tira o content/ atual do
# caminho (pasta ou link, sem nunca escrever através dele) e o devolve na saída,
# mesmo com erro ou Ctrl+C. $scratch é uma pasta temporária apagada no fim.
backup="content.e2e-backup"
backup_left="$backup já existe (execução interrompida?): devolva-o para content antes"
# Uma execução de cada vez: o mkdir é atômico, e sem ele duas iniciadas juntas
# passariam pela conferência do backup e uma apagaria o content/ da outra.
lock="content.e2e-lock"
if ! mkdir "$lock" 2>/dev/null; then
  echo "$lock já existe: outra execução está em andamento. Se nenhuma estiver (foi morta com KILL), rode: rmdir $lock" >&2
  if [[ -e $backup || -L $backup ]]; then echo "Depois disso: $backup_left" >&2; fi
  exit 1
fi
trap 'rmdir "$lock"' EXIT
if [[ -e $backup || -L $backup ]]; then
  echo "$backup_left" >&2
  exit 1
fi
scratch="$(mktemp -d)"
installed=()
had_content=0
if [[ -e content || -L content ]]; then had_content=1; fi

# content/ só é apagado quando não é o original: ou o original está no backup, ou
# não havia nenhum. Se o mv falhar ou for interrompido, ele fica onde está.
restore_content() {
  if [[ -e $backup || -L $backup ]]; then
    rm -rf content
    mv "$backup" content
  elif ((!had_content)); then
    rm -rf content
  fi
  if ((${#installed[@]})); then rm -f "${installed[@]}"; fi
  rm -rf "$scratch"
  rmdir "$lock"
}
trap restore_content EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if ((had_content)); then mv content "$backup"; fi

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
