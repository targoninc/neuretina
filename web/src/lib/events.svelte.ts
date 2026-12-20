import { connection, type ConnectionFrame } from "./connection.svelte";
import type { DomainEvent } from "./api";
const MAX_EVENTS = 400;
const PULL_LIMIT = 200;
export class EventStream {
  events = $state<DomainEvent[]>([]);
  lastSeq = $state(0);
  private readonly feed = connection.feed((frame) => this.handleFrame(frame));
  get connected(): boolean {
    return connection.connected;
  }
  start(): void {
    if (this.feed.active) return;
    this.feed.start();
    void this.sync();
  }
  stop(): void {
    this.feed.stop();
  }
  clear(): void {
    this.events = [];
  }
  private handleFrame(frame: ConnectionFrame): void {
    if (frame.type === "event") {
      this.append([frame.event]);
      return;
    }
    // Re-sync on every (re)connect: events published while the socket was
    // down were never pushed.
    if (frame.type === "open") void this.sync();
  }
  private async sync(): Promise<void> {
    if (!this.feed.active) return;
    try {
      // The pull endpoint pages; keep going until it returns a short page.
      for (;;) {
        const batch = await connection.request<DomainEvent[]>("event.pull", {
          since: this.lastSeq,
        });
        if (!this.feed.active) return;
        this.append(batch);
        if (batch.length < PULL_LIMIT) return;
      }
    } catch {
      // The next (re)connect syncs again.
    }
  }
  private append(batch: DomainEvent[]): void {
    // Never append an event we already have (seq is unique and contiguous).
    const fresh = batch.filter((event) => event.seq > this.lastSeq);
    if (fresh.length === 0) return;
    fresh.sort((a, b) => a.seq - b.seq);
    this.events = [...this.events, ...fresh].slice(-MAX_EVENTS);
    this.lastSeq = fresh[fresh.length - 1]!.seq;
  }
}
export const eventStream = new EventStream();
