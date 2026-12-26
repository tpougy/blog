<script lang="ts">
  import { onMount } from 'svelte';

  export let result: any;

  let data: any = {};
  let title = '';
  let excerpt = '';

  onMount(async () => {
    data = await result.data();
    title = data.meta.title || data.url;
    excerpt = data.excerpt;
  });
</script>

<!-- Mesmo visual do ArrowCard. Só aparece com os dados, para não piscar uma
     caixa vazia. -->
{#if data.url}
  <a href={data.url} class="box press flex items-center gap-4 px-4 py-3.5 text-ink">
    <span class="min-w-0 flex-1 break-words">
      <b class="block text-[15px] text-strong">{title}</b>
      <span class="[&_mark]:bg-accent [&_mark]:text-black">{@html excerpt}</span>
    </span>
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      class="w-[22px] flex-none fill-none stroke-current stroke-[2.5]"
      aria-hidden="true"
    >
      <path d="M4 12h16M13 5l7 7-7 7"></path>
    </svg>
  </a>
{/if}
