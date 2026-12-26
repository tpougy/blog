<script>
  import { getContext } from 'svelte';
  import { useTranslations } from '../../i18n/utils.ts';

  export let lang;
  export let parentId;
  export let onSuccess;

  let content = '';
  let nickname = '';
  let email = '';
  let loading = false;

  const t = useTranslations(lang);
  // O formulário de resposta fica aberto junto do principal: ids próprios.
  const id = parentId ? `reply-${parentId}` : 'comment';
  const contentLabel = t(
    parentId ? 'comments.post.reply_placeholder' : 'comments.post.content_label',
  );
  const api = getContext('api');
  const setMessage = getContext('setMessage');
  const { appId, pageId, pageUrl, pageTitle } = getContext('attrs');
  const refresh = getContext('refresh');

  async function addComment() {
    if (!content) {
      alert(t('comments.post.content_is_required'));
      return;
    }

    if (!nickname) {
      alert(t('comments.post.nickname_is_required'));
      return;
    }

    try {
      loading = true;
      await api.post('/api/open/comments', {
        appId,
        pageId,
        content,
        nickname,
        email,
        parentId,
        pageUrl,
        pageTitle,
      });
      await refresh();
      teardown();
      setMessage(t('comments.post.comment_has_been_sent'));
    } finally {
      loading = false;
    }
  }

  function teardown() {
    content = '';
    nickname = '';
    email = '';
    onSuccess && onSuccess();
  }

</script>

<div class="box grid grid-cols-1 gap-4 p-4">
  <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
    <div>
      <label class="mb-1 block font-bold text-strong" for="{id}-nickname">{t('comments.post.nickname')}</label>
      <input
        id="{id}-nickname"
        name="nickname"
        class="w-full min-w-0 border-2 border-strong bg-box px-3 py-2 text-base text-ink"
        type="text"
        title={t('comments.post.nickname')}
        bind:value={nickname}
      />
    </div>
    <div>
      <label class="mb-1 block font-bold text-strong" for="{id}-email">{t('comments.post.email')}</label>
      <input
        id="{id}-email"
        name="email"
        class="w-full min-w-0 border-2 border-strong bg-box px-3 py-2 text-base text-ink"
        type="email"
        title={t('comments.post.email')}
        bind:value={email}
      />
    </div>
  </div>

  <div>
    <label class="mb-1 block font-bold text-strong" for="{id}-content">{contentLabel}</label>
    <textarea
      id="{id}-content"
      name="reply_content"
      class="w-full min-w-0 border-2 border-strong bg-box px-3 py-2 text-base text-ink block resize-y"
      rows="4"
      title={contentLabel}
      bind:value={content}
    />
  </div>

  <div>
    <button
      class="box press flex w-fit items-center gap-2 px-3.5 py-2 font-bold text-strong"
      class:cusdis-disabled={loading}
      on:click={addComment}
    >
      <!-- Ícone de Comentário com Checkmark -->
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        class="size-4 flex-none fill-none stroke-current stroke-[2.5]"
        aria-hidden="true"
      >
        <!-- Contorno do Comentário -->
        <path
          d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"
        />
        <!-- Checkmark -->
        <polyline
          points="7 11 10 14 17 8"
        />
      </svg>
      <!-- Texto do Botão -->
      {loading ? t('comments.post.sending') : t('comments.post.post_comment')}
    </button>
  </div>
</div>
