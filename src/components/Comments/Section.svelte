<script>
  import { onMount, setContext } from 'svelte';
  import axios from 'redaxios';
  import Content from './Content.svelte';
  import Post from './Post.svelte';
  import { useTranslations } from '../../i18n/utils.ts';

  export let attrs;
  export let commentsResult = { data: [], pageCount: 0 };

  const t = useTranslations(attrs.lang);

  let page = 1;
  let loadingComments = true;
  let message = '';
  let error;

  const api = axios.create({
    baseURL: attrs.host || 'https://cusdis.com',
  });

  function setMessage(msg) {
    message = msg;
  }

  setContext('api', api);
  setContext('attrs', attrs);
  setContext('refresh', getComments);
  setContext('setMessage', setMessage);

  async function getComments(p = 1) {
    loadingComments = true;
    try {
      const res = await api.get(`/api/open/comments`, {
        headers: {
          'x-timezone-offset': -new Date().getTimezoneOffset(),
        },
        params: {
          page: p,
          appId: attrs.appId,
          pageId: attrs.pageId,
        },
      });
      commentsResult = res.data.data;
    } catch (e) {
      error = e;
    } finally {
      loadingComments = false;
    }
  }

  function onClickPage(p) {
    page = p;
    getComments(p);
  }

  onMount(() => {
    getComments();
  });

</script>

{#if !error}

<div>
  <!-- A região existe antes do texto, para o leitor de tela anunciá-lo. Sem
       aviso ela não ocupa lugar nem tem caixa. -->
  <div
    role="status"
    class={message ? "mb-5 border-2 border-strong bg-box p-3" : ""}
  >{message}</div>

  <Post lang={attrs.lang} />

  <div class="mt-8">
    {#if loadingComments}
      <div class="text-soft">
        {t('comments.section.loading')}...
      </div>
    {:else}
      <div class="divide-y divide-soft">
        {#each commentsResult.data as comment (comment.id)}
          <Content {comment} lang={attrs.lang} />
        {/each}
      </div>
      {#if commentsResult.pageCount > 1}
        <div class="flex flex-wrap gap-1">
          {#each Array(commentsResult.pageCount) as _, index}
            <button
              class="min-w-8 px-2 py-1 decoration-accent decoration-2 underline-offset-4 hover:bg-accent hover:text-black"
              class:underline={page === index + 1}
              on:click={() => onClickPage(index + 1)}>{index + 1}</button>
          {/each}
        </div>
      {/if}
    {/if}
  </div>

  <div class="mt-4 text-xs text-soft">
    <a class="underline" href="https://cusdis.com">{t('comments.section.powered_by')}</a>
  </div>
</div>
{/if}
