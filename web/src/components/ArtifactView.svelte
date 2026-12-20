<script lang="ts">  import { Button, Dialog, Icon } from "m3-svelte";
  import iconDelete from "@ktibow/iconset-material-symbols/delete";
  import iconHistory from "@ktibow/iconset-material-symbols/history";
  import { commands } from "../lib/commands";
  import type { ArtifactInfo, ReportSource } from "../lib/api";
  import { reportError, reportSuccess, runAction } from "../lib/feedback";
  import { paths, router } from "../lib/router.svelte";
  import { timelineEventIds as eventIdsOf } from "../lib/timeline";
  import ConfirmDeleteDialog from "./ConfirmDeleteDialog.svelte";
  import MarkdownView from "./MarkdownView.svelte";
  import TimelineView from "./TimelineView.svelte";
  interface Props {
    artifact: ArtifactInfo;
    onremove?: () => void;
  }
  let { artifact, onremove }: Props = $props();
  let text = $state<string | null>(null);
  let dataUrl = $state<string | null>(null);
  let loading = $state(true);
  let confirmingDelete = $state(false);
  let deleting = $state(false);
  const isMarkdown = $derived(
    artifact.kind === "report-text" || artifact.contentType === "text/markdown",
  );
  const isAudio = $derived(artifact.contentType.startsWith("audio/"));
  const isImage = $derived(artifact.contentType.startsWith("image/"));
  const isTimeline = $derived(artifact.kind === "timeline" && eventIdsOf(artifact).length > 0);
  const sources = $derived(
    Array.isArray(artifact.metadata.sources) ? (artifact.metadata.sources as ReportSource[]) : [],
  );
  const runPath = $derived(
    artifact.workflow && artifact.correlationId
      ? paths.workflows(artifact.workflow, artifact.correlationId)
      : null,
  );
  $effect(() => {
    const id = artifact.id;
    const hasData = artifact.hasData;
    const hasContent = artifact.hasContent;
    text = null;
    dataUrl = null;
    loading = true;
    // Timeline views load their structured events themselves.
    if (isTimeline) {
      loading = false;
      return;
    }
    void (async () => {
      try {
        if (hasData) {
          const data = await commands.artifacts.data(id);
          dataUrl = data?.dataUrl ?? null;
        } else if (hasContent) {
          const content = await commands.artifacts.content(id);
          text = content.content ?? "";
        }
      } catch (error) {
        reportError(error);
      } finally {
        loading = false;
      }
    })();
  });
  async function remove(): Promise<void> {
    if (deleting) return;
    const removed = await runAction(
      (value) => (deleting = value),
      () => commands.artifacts.remove(artifact.id),
      "Artifact deleted",
    );
    if (!removed) return;
    confirmingDelete = false;
    onremove?.();
  }
</script>

<div class="artifact-actions">
  {#if runPath}
    <Button variant="tonal" iconType="left" onclick={() => router.navigate(runPath)}>
      <Icon icon={iconHistory} /> Open run
    </Button>
  {/if}
  <span class="danger">
    <Button
      variant="text"
      iconType="left"
      onclick={() => (confirmingDelete = true)}
      disabled={deleting}
    >
      <Icon icon={iconDelete} /> Delete
    </Button>
  </span>
</div>

{#if isTimeline}
  <TimelineView {artifact} />
{:else if loading}
  <p class="muted">Loading…</p>
{:else if isAudio && dataUrl}
  <audio controls src={dataUrl}></audio>
{:else if isImage && dataUrl}
  <img src={dataUrl} alt={artifact.name ?? artifact.kind} />
{:else if isMarkdown && text !== null}
  <MarkdownView markdown={text} sources={sources} />
{:else if text !== null}
  <pre>{text}</pre>
{:else if dataUrl}
  <p class="muted">
    Binary artifact ({artifact.contentType},{Math.max(1, Math.round((artifact.byteSize ?? 0) / 1024))} KB).
  </p>
{:else}
  <p class="muted">No content stored for this artifact.</p>
{/if}

{#if !isMarkdown}
  <h3 class="subhead">Metadata</h3>
  <pre>{JSON.stringify(artifact.metadata, null, 2)}</pre>
{/if}

<ConfirmDeleteDialog
  bind:open={confirmingDelete}
  headline="Delete this artifact?"
  message={`"${artifact.name ?? artifact.id.slice(0, 8)}" (${artifact.kind}) will be permanently removed, including anything referencing it (e.g. a report's audio). This cannot be undone.`}
  busy={deleting}
  onconfirm={remove}
  oncancel={() => (confirmingDelete = false)}
/>

<style>
  .artifact-actions { display: flex; align-items: center; gap: var(--space-small); flex-wrap: wrap; margin-bottom: var(--space-medium); }

  audio { width: 100%; }

  img { max-width: 100%; border-radius: var(--m3-shape-small); }

  pre {
    margin: 0;
    padding: var(--space-medium);
    border: 1px solid var(--m3c-outline-variant);
    border-radius: var(--m3-shape-small);
    background-color: var(--m3c-surface-container-lowest);
    font-size: var(--font-medium);
    line-height: 1.5;
    white-space: pre-wrap;
    word-break: break-word;
  }
</style>
