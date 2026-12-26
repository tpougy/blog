<script lang="ts">
  import { onMount } from "svelte";
  import { debounce } from "lodash-es";
  import SearchResult from "./SearchResult.svelte";
  import { useTranslations } from '../../i18n/utils.ts';
  import {languages} from '../../i18n/ui.ts';

  export let lang: keyof typeof languages;
  const t = useTranslations(lang);

  let query = "";
  let results: any[] = [];
  // A consulta cuja busca terminou sem nada, para o aviso.
  let emptyFor: string | null = null;
  let pagefind: any;

  

  // Inicializa o Pagefind quando o componente é montado
  onMount(async () => {
    try {
      pagefind = await import("/pagefind/pagefind.js?url");
      await pagefind.init();
    } catch (error) {
      console.error("Falha ao carregar o Pagefind:", error);
    }
  });

  // Conta as buscas: só a resposta da última pode mudar a lista.
  let lastSearch = 0;

  // Executa a busca com debounce
  const performSearch = debounce(async () => {
    const search = ++lastSearch;
    const asked = query;
    if (query.trim().length > 0 && pagefind) {
      const searchResponse = await pagefind.debouncedSearch(query, {}, 100);
      // null: o Pagefind descartou a busca por haver outra mais nova.
      if (search !== lastSearch || searchResponse === null) return;
      results = searchResponse.results;
      if (results.length === 0) emptyFor = asked;
    } else {
      results = [];
    }
  }, 100);

  // Observa as mudanças na consulta
  $: if (query !== undefined) {
    emptyFor = null;
    performSearch();
  }

</script>

<div class="search-container space-y-5">
  <input
    type="text"
    bind:value={query}
    aria-label={t("search.title")}
    placeholder={t("search.placeholder")}
    class="box w-full px-4 py-3 text-base text-ink placeholder:text-soft"
  />

  <!-- Só aparece com a busca da consulta atual já terminada, e vazia. -->
  <p role="status" class="break-words">
    {emptyFor === query && query.trim()
      ? t("search.no_results").replace("{query}", () => query.trim())
      : ""}
  </p>

  <div class="flex flex-col gap-[18px]">
    {#if results.length > 0}
      {#each results as result (result.id)}
        <SearchResult {result} />
      {/each}
    {/if}
  </div>
</div>
