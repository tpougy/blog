<script lang="ts">
  import { onMount, tick } from "svelte";
  import SearchResult from "./SearchResult.svelte";
  import { useTranslations } from "../../i18n/utils.ts";
  import type { languages } from "../../i18n/ui.ts";
  import {
    entryKey,
    hashFor,
    queryIn,
    savedPosition,
    savePosition,
  } from "../../search/address.ts";
  import { createEngine, type SearchEngine } from "../../search/engine.ts";

  let { lang }: { lang: keyof typeof languages } = $props();
  // O idioma é o da página, e não muda.
  const t = $derived(useTranslations(lang));

  // Quanto esperar a digitação parar, para avisar e para escrever o endereço.
  const PAUSE = 300;
  // Carregar por mais que isto é avisado.
  const SLOW = 1000;
  // Um pedido sem resposta em tanto tempo falhou.
  const TIMEOUT = 15_000;

  const path = location.pathname;
  let query = $state(queryIn(location.hash));
  let engine = $state.raw<SearchEngine>();
  let failed = $state(false);
  let slow = $state(false);
  // A última consulta em que a digitação parou.
  let pausedAt = $state<string>();
  let input: HTMLInputElement;

  const response = $derived(
    engine && query.trim() ? engine.search(query) : undefined,
  );

  function summary() {
    if (!response) return "";
    const { total, approximate } = response;
    const asked = query.trim();
    if (!total) return t("search.no_results").replace("{query}", () => asked);
    if (approximate) {
      return t("search.approximate").replace("{query}", () => asked);
    }
    if (total === 1) return t("search.count.one");
    return t("search.count.other").replace("{n}", String(total));
  }

  // O aviso só fala da consulta que está no campo, e depois de uma pausa: assim
  // não é anunciado a cada tecla.
  const status = $derived.by(() => {
    if (failed) return t("search.error");
    if (!engine) return slow ? t("search.loading") : "";
    return pausedAt === query ? summary() : "";
  });

  async function load() {
    failed = false;
    const timer = setTimeout(() => (slow = true), SLOW);
    const request = new AbortController();
    const limit = setTimeout(() => request.abort(), TIMEOUT);
    try {
      const answer = await fetch(`/search/${lang}.json`, {
        signal: request.signal,
      });
      if (!answer.ok) throw new Error(`${answer.status} em ${answer.url}`);
      engine = createEngine(await answer.json());
    } catch (error) {
      console.error("Falha ao carregar a busca:", error);
      failed = true;
    } finally {
      clearTimeout(timer);
      clearTimeout(limit);
      slow = false;
    }
  }

  async function retry() {
    load();
    // O botão sai da tela: o foco volta ao campo.
    await tick();
    input.focus();
  }

  // A entrada do histórico que esta tela mostra, e o # dela. No voltar, o
  // endereço muda antes da tela: até lá, o que está no campo não é dele.
  let entry = entryKey();
  let hash = location.hash;
  // O estado que o roteador do Astro deu à entrada; ele precisa ficar como está.
  let routerState: unknown = history.state;

  // A consulta vai no endereço, para voltar a ela e compartilhar.
  function writeAddress() {
    entry ||= entryKey();
    if (location.pathname !== path || entryKey() !== entry) return;
    routerState = history.state ?? routerState;
    if (queryIn(location.hash) === query) return;
    const url = new URL(location.href);
    url.hash = hashFor(query);
    try {
      history.replaceState(history.state, "", url);
      hash = location.hash;
    } catch {
      // O Safari limita as chamadas: a busca segue sem o endereço.
    }
  }

  // A posição na lista a recuperar quando os primeiros resultados aparecerem: o
  // roteador e o navegador tentam antes, com a página ainda curta.
  const wanted = () => (query.trim() ? savedPosition(entry) : null);
  let pending = wanted();
  let top = 0;

  function restorePosition() {
    if (pending === null || !response) return;
    const to = pending;
    pending = null;
    scrollTo({ top: to, behavior: "instant" });
  }

  function keepPosition(at: number) {
    // Se a anterior nem chegou a voltar, é ela que continua valendo.
    if (pending === null && entry) savePosition(entry, at);
  }

  // Depois de os cartões estarem na página.
  $effect(() => {
    if (response) restorePosition();
  });

  let timer: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    const asked = query;
    timer = setTimeout(() => {
      pausedAt = asked;
      writeAddress();
    }, PAUSE);
    return () => clearTimeout(timer);
  });

  type Preparation = Event & { navigationType: string; signal: AbortSignal };

  onMount(() => {
    load();
    top = scrollY;

    // O voltar ou avançar em que o roteador vai trocar a página inteira.
    let traverse: Preparation | undefined;
    const preparing = (event: Event) => {
      const preparation = event as Preparation;
      if (preparation.navigationType === "traverse") traverse = preparation;
      // Antes de sair por um link, o endereço leva o que está no campo.
      else writeAddress();
    };

    // O endereço mudou sem a página ser trocada: um # escrito à mão, ou o voltar
    // e o avançar entre duas buscas.
    let arrival: ReturnType<typeof setTimeout> | undefined;
    const arrived = async () => {
      arrival = undefined;
      if (location.pathname !== path) return;
      const swapping =
        traverse && !traverse.signal.aborted && !traverse.defaultPrevented;
      if (swapping) return;
      if (!history.state) {
        // Um # escrito à mão cria uma entrada sem o estado do roteador, e ele
        // não saberia voltar a ela.
        try {
          history.replaceState(routerState, "");
        } catch {
          // O Safari limita as chamadas: a busca segue sem isso.
        }
      }
      if (entryKey() === entry && location.hash === hash) return;
      entry = entryKey();
      hash = location.hash;
      routerState = history.state;
      query = queryIn(hash);
      pending = wanted();
      top = scrollY;
      await tick();
      restorePosition();
    };
    const moved = () => {
      // O roteador já pode ter rolado a página: vale a última posição vista.
      if (arrival === undefined && entryKey() !== entry) keepPosition(top);
      clearTimeout(arrival);
      // Depois de o roteador decidir o que faz.
      arrival = setTimeout(arrived);
    };

    const scrolled = () => {
      // Sem a lista, o roteador e o navegador só chegam até o fim da página
      // curta. Em qualquer outro lugar, quem rolou foi o leitor.
      if (pending !== null) {
        const { scrollHeight, clientHeight } = document.documentElement;
        const reach = Math.min(pending, scrollHeight - clientHeight);
        const same = (at: number) => Math.abs(scrollY - at) <= 2;
        if (!same(top) && !same(reach)) pending = null;
      }
      top = scrollY;
    };
    const swapped = () => keepPosition(scrollY);
    const hidden = () => {
      writeAddress();
      keepPosition(scrollY);
    };

    document.addEventListener("astro:before-preparation", preparing);
    document.addEventListener("astro:before-swap", swapped);
    window.addEventListener("pagehide", hidden);
    window.addEventListener("popstate", moved);
    window.addEventListener("hashchange", moved);
    window.addEventListener("scroll", scrolled, { passive: true });
    return () => {
      clearTimeout(arrival);
      document.removeEventListener("astro:before-preparation", preparing);
      document.removeEventListener("astro:before-swap", swapped);
      window.removeEventListener("pagehide", hidden);
      window.removeEventListener("popstate", moved);
      window.removeEventListener("hashchange", moved);
      window.removeEventListener("scroll", scrolled);
    };
  });
</script>

<div class="search-container space-y-5">
  <input
    type="text"
    bind:this={input}
    bind:value={query}
    oninput={() => (pending = null)}
    aria-label={t("search.title")}
    placeholder={t("search.placeholder")}
    class="box w-full px-4 py-3 text-base text-ink placeholder:text-soft"
  />

  <!-- A linha tem altura mesmo vazia, para os cartões não pularem. -->
  <p role="status" class="min-h-[1lh] break-words">{status}</p>

  {#if failed}
    <button type="button" class="box press px-4 py-2 text-ink" onclick={retry}>
      {t("search.retry")}
    </button>
  {/if}

  <div class="flex flex-col gap-[18px]">
    {#each response?.hits ?? [] as hit (hit.url)}
      <SearchResult {hit} />
    {/each}
  </div>
</div>
