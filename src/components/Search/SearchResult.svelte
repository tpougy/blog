<script lang="ts">
  import type { SearchHit, Segment } from "../../search/engine.ts";

  let { hit }: { hit: SearchHit } = $props();
</script>

<!-- Sem espaços entre os pedaços: um termo pode estar no meio de uma palavra. -->
{#snippet marked(segments: Segment[])}
  {#each segments as { text, match }}{#if match}<mark>{text}</mark
      >{:else}{text}{/if}{/each}
{/snippet}

<!-- Mesmo visual do ArrowCard. -->
<a
  href={hit.url}
  class="box press flex items-center gap-4 px-4 py-3.5 text-ink [&_mark]:bg-accent [&_mark]:text-black"
>
  <span class="min-w-0 flex-1 break-words">
    <b class="block text-[15px] text-strong">{@render marked(hit.title)}</b>
    <span>{@render marked(hit.excerpt)}</span>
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
