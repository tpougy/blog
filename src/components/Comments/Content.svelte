<script>
  import { getContext } from 'svelte';
  import { useTranslations } from "../../i18n/utils.ts";
  import Post from './Post.svelte';

  export let lang;
  export let comment;
  export let showReplyForm = false;
  export let isChild = false;
  
  const t = useTranslations(lang);
  const { showIndicator } = getContext('attrs');

  // Reactive statement to sort replies by creation date (oldest first)
  $: sortedReplies = comment.replies.data.slice().sort((a, b) => {
    return new Date(a.createdAt) - new Date(b.createdAt);
  });

</script>

<div
  class:py-4={!isChild}
  class:mt-3={isChild}
  class:py-1={isChild}
  class:pl-4={isChild}
  class:border-l-2={isChild}
  class:border-strong={isChild}
  class:cusdis-indicator={showIndicator}
>
<div class="flex flex-wrap items-center gap-x-2">
  <div class="min-w-0 font-bold text-strong [overflow-wrap:anywhere]">
    {comment.moderator && comment.moderator.displayName ? comment.moderator.displayName : comment.by_nickname}
  </div>

  {#if comment.moderatorId}
    <div class="bg-accent px-1 text-xs font-bold text-black">
      {t('comments.content.mod_badge')}
    </div>
  {/if}
</div>

<div class="text-soft">
  {comment.parsedCreatedAt}
</div>

<!-- HTML do Cusdis: palavras e linhas enormes têm de quebrar na coluna. -->
<div class="mt-2 overflow-x-auto [overflow-wrap:anywhere] [&_a]:underline [&_a]:decoration-accent [&_a]:decoration-2 [&_p+p]:mt-2 [&_pre]:whitespace-pre-wrap">
  {@html comment.parsedContent}
</div>

{#if sortedReplies.length > 0}
  {#each sortedReplies as child (child.id)}
    <svelte:self isChild={true} comment={child} lang={lang} />
  {/each}
{/if}

{#if !isChild}
  <div>
    <button
      class="box press mt-3 flex w-fit items-center gap-2 px-3 py-1.5 font-bold text-strong"
      type="button"
      on:click={() => (showReplyForm = !showReplyForm)}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        class="size-4 fill-none stroke-current stroke-[2.5]"
        aria-hidden="true"
      >
        <path
          d="M10 7l-3 3l3 3"
        />
        <path
          d="M17 13v-1a2 2 0 0 0-2-2H7"
        />
      </svg>
      <!-- Reply -->
      {t('comments.content.reply_btn')}
    </button>

    {#if showReplyForm}
      <div class="mt-4 border-l-2 border-strong pl-4">
        <Post
          parentId={comment.id}
          onSuccess={() => (showReplyForm = false)}
          lang={lang}
        />
      </div>
    {/if}
  </div>
{/if}

</div>
