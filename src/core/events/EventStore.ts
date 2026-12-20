import type { SqliteDatabase } from "../../infra/db/SqliteDatabase.ts";
import { all, countRows, run } from "../../infra/db/sql.ts";
import type { DomainEvent, EventInput } from "./types.ts";
interface EventRow {
  seq: number;
  id: string;
  topic: string;
  ts: number;
  source: string;
  correlation_id: string | null;
  payload: string;
}
export interface EventLog {
  append(input: EventInput): DomainEvent;
  readAfter(seq: number, limit?: number): DomainEvent[];
  latest(limit?: number): DomainEvent[];
  count(): number;
}
export class EventStore implements EventLog {
  constructor(private readonly db: SqliteDatabase) {}
  append(input: EventInput): DomainEvent {
    const event: DomainEvent = {
      seq: 0,
      id: input.id ?? crypto.randomUUID(),
      topic: input.topic,
      ts: input.ts ?? Date.now(),
      source: input.source,
      correlationId: input.correlationId,
      payload: input.payload,
    };
    const result = run(
      this.db,
      `INSERT INTO events (id, topic, ts, source, correlation_id, payload)
       VALUES (?, ?, ?, ?, ?, ?)`,
      event.id,
      event.topic,
      event.ts,
      event.source,
      event.correlationId ?? null,
      JSON.stringify(event.payload ?? null),
    );
    event.seq = Number(result.lastInsertRowid);
    return event;
  }
  readAfter(seq: number, limit = 1000): DomainEvent[] {
    return all<EventRow>(this.db, "SELECT * FROM events WHERE seq > ? ORDER BY seq ASC LIMIT ?", seq, limit).map(
      toDomainEvent,
    );
  }
  latest(limit = 100): DomainEvent[] {
    return all<EventRow>(
      this.db,
      "SELECT * FROM (SELECT * FROM events ORDER BY seq DESC LIMIT ?) ORDER BY seq ASC",
      limit,
    ).map(toDomainEvent);
  }
  count(): number {
    return countRows(this.db, "events");
  }
}
function toDomainEvent(row: EventRow): DomainEvent {
  return {
    seq: row.seq,
    id: row.id,
    topic: row.topic,
    ts: row.ts,
    source: row.source,
    correlationId: row.correlation_id ?? undefined,
    payload: JSON.parse(row.payload),
  };
}
