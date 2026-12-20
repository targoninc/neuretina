import { connection, type ConnectionFrame } from "./connection.svelte";
import type { StatusEntry, StatusState } from "./statusTypes";
export type { StatusEntry, StatusState };
const MAX_ENTRIES = 500;
export class StatusFeed {
  entries = $state<StatusEntry[]>([]);
  private readonly feed = connection.feed((frame) => this.handleFrame(frame));
  start(): void {
    this.feed.start();
  }
  stop(): void {
    this.feed.stop();
  }
  private handleFrame(frame: ConnectionFrame): void {
    if (frame.type === "snapshot") {
      this.entries = frame.entries.slice(-MAX_ENTRIES);
    } else if (frame.type === "entry") {
      this.upsert(frame.entry);
    }
  }
  private upsert(entry: StatusEntry): void {
    const index = this.entries.findIndex((existing) => existing.id === entry.id);
    if (index === -1) {
      this.entries = [...this.entries, entry].slice(-MAX_ENTRIES);
      return;
    }
    const next = [...this.entries];
    next[index] = entry;
    this.entries = next;
  }
}
export const statusFeed = new StatusFeed();
