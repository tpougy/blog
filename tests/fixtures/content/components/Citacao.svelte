<script lang="ts">
  let { children } = $props();
</script>

<blockquote class="citacao">{@render children?.()}</blockquote>
