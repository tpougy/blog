// Tamanho do título na imagem de compartilhamento: quanto mais comprido, menor,
// para caber na caixa. Cada par é [até quantos caracteres, px].
const SIZES = [
  [30, 88],
  [55, 72],
  [95, 60],
  [140, 52],
  [220, 44],
];

export function ogTitleSize(title: string): number {
  // Por ponto de código: um emoji não conta por dois.
  const { length } = [...title];
  return SIZES.find(([max]) => length <= max)?.[1] ?? 40;
}
