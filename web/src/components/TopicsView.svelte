<script lang="ts">  import {
    Button,
    Dialog,
    Icon,
    ListItem,
    Switch,
    TextFieldOutlined,
    TextFieldOutlinedMultiline,
  } from "m3-svelte";
  import iconAdd from "@ktibow/iconset-material-symbols/add";
  import iconLabel from "@ktibow/iconset-material-symbols/label";
  import iconVisibility from "@ktibow/iconset-material-symbols/visibility";
  import iconVisibilityOff from "@ktibow/iconset-material-symbols/visibility-off";
  import { commands } from "../lib/commands";
  import type { Topic } from "../lib/api";
  import { reportError, reportSuccess, runAction } from "../lib/feedback";
  import { useRefresh } from "../lib/refresh.svelte";
  import { paths, router } from "../lib/router.svelte";
  import ConfirmDeleteDialog from "./ConfirmDeleteDialog.svelte";
  import DataList from "./DataList.svelte";
  import DeleteIconButton from "./DeleteIconButton.svelte";
  import Pane from "./Pane.svelte";
  let topics = $state<Topic[]>([]);
  let name = $state("");
  let description = $state("");
  let busy = $state(false);
  let editName = $state("");
  let editDescription = $state("");
  let saving = $state(false);
  let togglingId = $state<string | null>(null);
  let confirmingDelete = $state(false);
  let deleting = $state(false);
  const route = $derived(router.current);
  const topicId = $derived(route.segments[0] ?? null);
  const selected = $derived(topics.find((topic) => topic.id === topicId) ?? null);
  const editDirty = $derived(
    selected !== null &&
      (editName.trim() !== selected.name ||
        editDescription.trim() !== (selected.description ?? "")),
  );
  // Seed the edit fields when a different topic is opened; a background
  // refresh of the list must not clobber unsaved edits.
  let editedTopicId: string | null = null;
  $effect(() => {
    if (!selected) {
      editedTopicId = null;
      return;
    }
    if (editedTopicId === selected.id) return;
    editedTopicId = selected.id;
    editName = selected.name;
    editDescription = selected.description ?? "";
  });
  async function refresh(): Promise<void> {
    try {
      topics = await commands.topics.list();
      if (topicId && !topics.some((topic) => topic.id === topicId)) {
        router.navigate(paths.topics(), { replace: true });
      }
    } catch (error) {
      reportError(error);
    }
  }
  useRefresh(["topic."], refresh);
  async function add(): Promise<void> {
    if (!name.trim() || busy) return;
    const created = await runAction(
      (value) => (busy = value),
      () =>
        commands.topics.create({
          name: name.trim(),
          description: description.trim() || undefined,
        }),
    );
    if (!created) return;
    name = "";
    description = "";
  }
  async function save(): Promise<void> {
    if (!selected || !editName.trim() || saving) return;
    await runAction(
      (value) => (saving = value),
      () =>
        commands.topics.update(selected.id, {
          name: editName.trim(),
          description: editDescription.trim(),
        }),
      "Topic updated",
    );
  }
  async function toggleMute(topic: Topic): Promise<void> {
    if (togglingId) return;
    togglingId = topic.id;
    try {
      const updated = await commands.topics.update(topic.id, { muted: !topic.muted });
      reportSuccess(
        updated.muted
          ? `"${updated.name}" excluded from briefings`
          : `"${updated.name}" included in briefings`,
      );
    } catch (error) {
      reportError(error);
    } finally {
      togglingId = null;
    }
  }
  async function remove(): Promise<void> {
    if (!selected || deleting) return;
    const target = selected;
    deleting = true;
    router.navigate(paths.topics());
    const removed = await runAction(
      (value) => (deleting = value),
      () => commands.topics.remove(target.id),
    );
    if (removed) confirmingDelete = false;
  }
</script>

<Pane variant="list" title="Topics">
  <div class="add-form">
    <TextFieldOutlined label="New topic" bind:value={name} enter={add} />
    <TextFieldOutlinedMultiline label="Context (optional)" rows={2} bind:value={description} />
    <Button variant="filled" iconType="left" onclick={add} disabled={busy || !name.trim()}>
      <Icon icon={iconAdd} /> Add topic
    </Button>
  </div>

  <DataList items={topics} empty="No topics yet. Add the things you want to keep an eye on.">
    {#snippet children(topic)}
      <div class="entry" class:selected={topicId === topic.id} class:muted={topic.muted}>
        <ListItem
          onclick={() => router.navigate(paths.topics(topic.id))}
          headline={topic.name}
          supporting={`${topic.description ?? "no context"}${topic.muted ? " · muted" : ""}`}
        >
          {#snippet leading()}
            <Icon icon={topic.muted ? iconVisibilityOff : iconLabel} />
          {/snippet}
          {#snippet trailing()}
            {@render visibilitySwitch(topic)}
          {/snippet}
        </ListItem>
      </div>
    {/snippet}
  </DataList>
</Pane>

<Pane variant="detail" title={selected?.name ?? "Topic details"}>
  {#snippet actions()}
    {#if selected}
      {@render visibilitySwitch(selected, true)}
      <DeleteIconButton
        onclick={() => (confirmingDelete = true)}
        disabled={deleting}
      />
    {/if}
  {/snippet}

  {#if selected}
    <div class="detail-form">
      <TextFieldOutlined label="Topic" bind:value={editName} enter={save} />
      <TextFieldOutlinedMultiline label="Context (optional)" rows={4} bind:value={editDescription} />
      <div class="actions">
        <Button variant="filled" onclick={save} disabled={saving || !editName.trim() || !editDirty}>
          Save changes
        </Button>
      </div>
    </div>
  {:else}
    <p class="muted">Select a topic to edit it, or add a new one on the left.</p>
  {/if}
</Pane>

<ConfirmDeleteDialog
  bind:open={confirmingDelete}
  headline="Delete this topic?"
  message={`"${selected?.name}" will be permanently removed. Existing reports are kept. This cannot be undone.`}
  busy={deleting}
  onconfirm={remove}
  oncancel={() => (confirmingDelete = false)}
/>

{#snippet visibilitySwitch(topic: Topic, withLabel = false)}
  <label
    class="inline-toggle"
    title={topic.muted
      ? "Excluded from briefings — turn on to include"
      : "Included in briefings — turn off to exclude"}
    onclick={(event) => event.stopPropagation()}
  >
    <Switch
      checked={!topic.muted}
      icons="both"
      checkedIcon={iconVisibility}
      uncheckedIcon={iconVisibilityOff}
      onchange={() => toggleMute(topic)}
      disabled={togglingId === topic.id}
    />
    {#if withLabel}
      <span class="toggle-label">{topic.muted ? "Excluded" : "Included"}</span>
    {/if}
  </label>
{/snippet}
