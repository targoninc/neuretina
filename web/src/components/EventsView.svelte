<script lang="ts">  import { formatRelativeTime, formatTime } from "../lib/format";
  import { clock } from "../lib/clock.svelte";
  import { Button, TextFieldOutlined } from "m3-svelte";
  import { eventStream } from "../lib/events.svelte";
  import type { DomainEvent } from "../lib/api";
  import { paths, router } from "../lib/router.svelte";
  import Pane from "./Pane.svelte";
  const route = $derived(router.current);
  const selectedId = $derived(route.segments[0] ?? null);
  // The topic filter lives in `?topic=`; typing rewrites the current history
  // entry so back/forward are not flooded with filter states.
  let filter = $state(route.query.topic ?? "");
  $effect(() => {
    const query = route.query.topic ?? "";
    if (query !== filter) filter = query;
  });
  function setFilter(value: string): void {
    filter = value;
    router.navigate(paths.events(selectedId, value.trim() || undefined), { replace: true });
  }
  function clear(): void {
    eventStream.clear();
    router.navigate(paths.events(undefined, filter.trim() || undefined), { replace: true });
  }
  // Newest first, de-duplicated by seq (the feed is append-only but a batch
  // must never be able to break the keyed list).
  const filtered = $derived.by(() => {
    const needle = filter.toLowerCase();
    const seen = new Set<number>();
    const out: DomainEvent[] = [];
    for (let index = eventStream.events.length - 1; index >= 0; index--) {
      const event = eventStream.events[index]!;
      if (seen.has(event.seq)) continue;
      seen.add(event.seq);
      if (event.topic.toLowerCase().includes(needle)) out.push(event);
    }
    return out;
  });
  const selected = $derived(
    eventStream.events.find((event) => event.id === selectedId) ?? null,
  );
</script>

<Pane variant="list" title="Live events">
  {#snippet actions()}
    <span class="danger">
      <Button variant="text" onclick={clear}>Clear</Button>
    </span>
  {/snippet}

  <div class="filter">
    <TextFieldOutlined
      label="Filter by topic"
      value={filter}
      oninput={(event) => setFilter(event.currentTarget.value)}
    />
  </div>

  {#if filtered.length === 0}
    <p class="muted">No events yet.</p>
  {:else}
    <div class="event-list">
      {#each filtered as event (event.seq)}
        <button
          type="button"
          class="event"
          class:selected={selectedId === event.id}
          onclick={() => router.navigate(paths.events(event.id, filter.trim() || undefined))}
        >
          <span class="time" title={formatTime(event.ts)}>
            {formatRelativeTime(event.ts, clock.now)}
          </span>
          <span class="topic">{event.topic}</span>
        </button>
      {/each}
    </div>
  {/if}
</Pane>

<Pane
  variant="detail"
  title={selected?.topic ?? "Event details"}
  subtitle={selected ? `${formatTime(selected.ts)} · ${selected.source}` : undefined}
>
  {#if selected}
    <div class="facts">
      <div class="fact">
        <span class="label">Seq</span>
        <span>{selected.seq}</span>
      </div>
      <div class="fact">
        <span class="label">Source</span>
        <span>{selected.source}</span>
      </div>
      <div class="fact">
        <span class="label">Correlation</span>
        <span>{selected.correlationId ?? "–"}</span>
      </div>
    </div>
    <h3 class="subhead">Payload</h3>
    <pre>{JSON.stringify(selected.payload, null, 2)}</pre>
  {:else}
    <p class="muted">Select an event to inspect its payload.</p>
  {/if}
</Pane>

<style>
  .filter { padding: var(--space-large) var(--space-large) var(--space-small); }

  .event-list { display: flex; flex-direction: column; gap: 1px; }

  .event {
    display: flex;
    gap: var(--space-medium);
    align-items: baseline;
    width: 100%;
    box-sizing: border-box;
    padding: var(--space-small) var(--space-small);
    border: none;
    border-radius: var(--m3-shape-small);
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
  }

  .event:hover { background-color: var(--m3c-surface-container-high); }

  .event.selected { background-color: var(--m3c-secondary-container); color: var(--m3c-on-secondary-container); }

  .time { color: var(--m3c-on-surface-variant); font-size: var(--font-small); white-space: nowrap; }

  .event.selected .time { color: inherit; opacity: 0.8; }

  .topic { font-size: var(--font-medium); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .facts { display: flex; flex-direction: column; gap: var(--space-small); max-width: 48rem; }

  .fact { display: flex; align-items: baseline; gap: var(--space-medium); font-size: var(--font-medium); }

  .fact .label { min-width: 6.5rem; color: var(--m3c-on-surface-variant); font-size: var(--font-medium); }

  pre {
    margin: 0;
    padding: var(--space-medium);
    border: 1px solid var(--m3c-outline-variant);
    border-radius: var(--m3-shape-small);
    background-color: var(--m3c-surface-container-low);
    font-size: var(--font-medium);
    line-height: 1.5;
    white-space: pre-wrap;
    word-break: break-word;
    max-width: 48rem;
  }
</style>
