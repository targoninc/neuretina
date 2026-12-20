<script lang="ts">  import { Button, Dialog } from "m3-svelte";
  interface Props {
    open: boolean;
    headline: string;
    message: string;
    confirmLabel?: string;
    secondaryLabel?: string;
    busy?: boolean;
    onconfirm: () => void;
    onsecondary?: () => void;
    oncancel: () => void;
  }
  let {
    open = $bindable(),
    headline,
    message,
    confirmLabel = "Delete",
    secondaryLabel,
    busy = false,
    onconfirm,
    onsecondary,
    oncancel,
  }: Props = $props();
</script>

<Dialog {headline} bind:open>
  <p>{message}</p>
  {#snippet buttons()}
    <Button variant="text" onclick={oncancel} disabled={busy}>Cancel</Button>
    {#if secondaryLabel && onsecondary}
      <span class="danger">
        <Button variant="text" onclick={onsecondary} disabled={busy}>{secondaryLabel}</Button>
      </span>
    {/if}
    <span class="danger">
      <Button variant="filled" onclick={onconfirm} disabled={busy}>{confirmLabel}</Button>
    </span>
  {/snippet}
</Dialog>
