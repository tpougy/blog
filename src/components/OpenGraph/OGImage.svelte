<script>
  // O Satori só lê estilos inline, e só parte do CSS. Sem data e sem nome (a
  // imagem padrão do site), o título fica sozinho no meio da caixa.
  let {
    size,
    lines,
    date = "",
    author = "",
    bg,
    box,
    ink,
    strong,
    soft,
    accent,
    grid,
  } = $props();

  let alone = $derived(!date && !author);
  // O nome do site tem mais tinta embaixo (p, g, y) que em cima, e a linha da
  // Cooper* reserva mais espaço no alto: sozinho, ele sobe para as letras
  // ficarem no meio da caixa.
  let lift = $derived(alone ? Math.round(size * 0.375) : 0);
</script>

<div
  style="
    display: flex;
    width: 100%;
    height: 100%;
    padding: 48px 64px 64px 48px;
    background-color: {bg};
    background-image: linear-gradient(to right, {grid} 2px, transparent 2px), linear-gradient(to bottom, {grid} 2px, transparent 2px);
    background-size: 52px 52px;
    font-family: 'Commit Mono';
  "
>
  <!-- A folga à direita do título é para as reticências do line-clamp, que o
       Satori desenha para fora da largura numa palavra sem fim. -->
  <div
    style="
      display: flex;
      flex-direction: column;
      justify-content: {alone ? 'center' : 'space-between'};
      align-items: {alone ? 'center' : 'stretch'};
      width: 100%;
      height: 100%;
      padding: 56px;
      background-color: {box};
      border: 6px solid {strong};
      box-shadow: 16px 16px 0 {accent};
    "
  >
    <div
      style="
        display: block;
        margin-bottom: {lift}px;
        padding-right: {alone ? 0 : 48}px;
        line-clamp: {lines};
        word-break: break-word;
        font-family: 'Cooper';
        font-weight: 900;
        font-size: {size}px;
        line-height: 1.1;
        color: {strong};
      "
    >
      __titulo__
    </div>
    <div
      style="
        display: {alone ? 'none' : 'flex'};
        justify-content: space-between;
        font-size: 30px;
        line-height: 40px;
      "
    >
      <div style="display: flex; color: {soft};">{date}</div>
      <div style="display: flex; font-weight: 700; color: {ink};">{author}</div>
    </div>
  </div>
</div>
