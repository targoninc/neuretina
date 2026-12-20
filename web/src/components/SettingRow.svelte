<script lang="ts">  import type { Snippet } from "svelte";
  import { Icon } from "m3-svelte";
  import iconWarning from "@ktibow/iconset-material-symbols/warning";
  interface Props {
    label: string;
    description?: string;
    source?: string;
    overridden?: boolean;
    overrideTitle?: string;
    children: Snippet;
  }
  let { label, description, source, overridden = false, overrideTitle, children }: Props = $props();
</script>

<article class="setting-row">
  <div class="info">
    <div class="name">
      <span>{label}</span>
      {#if overridden}
        <span class="override" title={overrideTitle}>
          <Icon icon={iconWarning} size={16} />
        </span>
      {/if}
    </div>
    {#if description}
      <p class="desc muted">{description}</p>
    {/if}
    {#if source}
      <span class="source">{source}</span>
    {/if}
  </div>
  <div class="control">{@render children()}</div>
</article>

<style>
  .override { display: inline-flex; color: var(--m3c-warning); cursor: help; }

  .source { @apply --m3-label-medium; color: var(--m3c-on-surface-variant); }
</style>
