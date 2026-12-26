// A consulta no endereço e a posição na lista, uma por entrada do histórico. Só
// no navegador.

/**
 * A consulta fica depois do `#`: assim não vai para o servidor nem para o
 * serviço de estatísticas, que manda o que vem depois do `?`.
 */
export const queryIn = (hash: string) =>
  new URLSearchParams(hash.replace(/^#/, "")).get("q") ?? "";

export const hashFor = (query: string) =>
  query ? `#${new URLSearchParams({ q: query })}` : "";

/**
 * Identifica a entrada atual do histórico, também depois de recarregar. Vazio se
 * ainda não dá para saber.
 */
export function entryKey(): string {
  // O TypeScript do projeto ainda não conhece a Navigation API.
  const { navigation } = window as unknown as {
    navigation?: { currentEntry?: { key: string } };
  };
  if (navigation?.currentEntry) return navigation.currentEntry.key;
  // Sem ela, os números que o roteador do Astro dá às entradas.
  const state = history.state as { sequence?: string; index?: number } | null;
  return state ? `${state.sequence}:${state.index}` : "";
}

const storageKey = (entry: string) => `search:scroll:${entry}`;

export function savePosition(entry: string, top: number) {
  try {
    sessionStorage.setItem(storageKey(entry), String(top));
  } catch {
    // Sem armazenamento, a busca segue sem recuperar a posição.
  }
}

export function savedPosition(entry: string): number | null {
  try {
    const top = sessionStorage.getItem(storageKey(entry));
    return top === null ? null : Number(top);
  } catch {
    return null;
  }
}
