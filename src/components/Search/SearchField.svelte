<script lang="ts">
  import { onMount, tick } from "svelte";
  import SearchResult from "./SearchResult.svelte";
  import { useTranslations } from "../../i18n/utils.ts";
  import type { languages } from "../../i18n/ui.ts";
  import { createEngine, type SearchEngine } from "../../search/engine.ts";

  let { lang }: { lang: keyof typeof languages } = $props();
  // O idioma é o da página, e não muda.
  const t = $derived(useTranslations(lang));

  // Quanto esperar a digitação parar, para avisar e para escrever o endereço.
  const PAUSE = 300;
  // Carregar por mais que isto é avisado.
  const SLOW = 1000;

  const path = location.pathname;
  let query = $state(new URLSearchParams(location.search).get("q") ?? "");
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
    try {
      const answer = await fetch(`/search/${lang}.json`);
      if (!answer.ok) throw new Error(`${answer.status} em ${answer.url}`);
      engine = createEngine(await answer.json());
    } catch (error) {
      console.error("Falha ao carregar a busca:", error);
      failed = true;
    } finally {
      clearTimeout(timer);
      slow = false;
    }
  }

  async function retry() {
    load();
    // O botão sai da tela: o foco volta ao campo.
    await tick();
    input.focus();
  }

  // A consulta vai no endereço, para voltar a ela e compartilhar. O estado do
  // histórico é o do roteador do Astro, e fica como está.
  function writeAddress() {
    // Já em outra página: o endereço não é mais o da busca.
    if (location.pathname !== path) return;
    const url = new URL(location.href);
    if (query) url.searchParams.set("q", query);
    else url.searchParams.delete("q");
    if (url.href === location.href) return;
    try {
      history.replaceState(history.state, "", url);
    } catch {
      // O Safari limita as chamadas: a busca segue sem o endereço.
    }
  }

  let timer: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    const asked = query;
    timer = setTimeout(() => {
      pausedAt = asked;
      writeAddress();
    }, PAUSE);
    return () => clearTimeout(timer);
  });

  onMount(() => {
    load();
    // Antes de sair por um link, o endereço leva o que está no campo. No voltar
    // e no avançar o histórico já mudou: nada se escreve.
    const leaving = (event: Event) => {
      const { navigationType } = event as Event & { navigationType?: string };
      if (navigationType !== "traverse") writeAddress();
    };
    const moved = () => clearTimeout(timer);
    document.addEventListener("astro:before-preparation", leaving);
    window.addEventListener("pagehide", writeAddress);
    window.addEventListener("popstate", moved);
    return () => {
      document.removeEventListener("astro:before-preparation", leaving);
      window.removeEventListener("pagehide", writeAddress);
      window.removeEventListener("popstate", moved);
    };
  });
</script>

<div class="search-container space-y-5">
  <input
    type="text"
    bind:this={input}
    bind:value={query}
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
