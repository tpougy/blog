// Cercas de código (inclusive em listas e citações); sem fechamento, a cerca vai
// até o fim do texto.
const FENCE =
  /^[ \t>]*(`{3,}|~{3,}).*(?:\n(?![ \t>]*\1[`~]*[ \t]*$).*)*(?:\n.*)?/gm;
// Código em linha, que não atravessa uma linha em branco.
const INLINE_CODE = /(`+)(?:(?!\1|\n[ \t]*\n)[\s\S])+\1/g;
const COMMENT = /<!--[\s\S]*?-->/g;

// Um post é interativo, e por isso hidratado no navegador, quando o corpo do
// .svx tem um <script> de instância. O <script module> roda só uma vez e não dá
// estado ao post.
export function isLive(source: string): boolean {
  const text = source
    .replace(FENCE, "")
    .replace(INLINE_CODE, "")
    .replace(COMMENT, "");
  return /<script(?![^>]*\bmodule\b)[\s>]/.test(text);
}
