import type { SqliteDatabase } from "../../infra/db/SqliteDatabase.ts";
import { all, countRows, get, run, Where } from "../../infra/db/sql.ts";
import { NotFoundError, ValidationError } from "../../core/errors.ts";
import { parseJsonValue } from "../../core/json.ts";
import { stringArray } from "../../core/records.ts";
export interface TimelineEvent {
  id: string;
  date: string;
  entities: string[];
  tags: string[];
  title: string;
  description: string;
  sourceReportId?: string;
  createdAt: number;
  updatedAt: number;
}
export interface EventInput {
  id?: string;
  date: string;
  entities?: string[];
  tags?: string[];
  title: string;
  description?: string;
  sourceReportId?: string;
}
export interface EventFilter {
  ids?: string[];
  from?: string;
  to?: string;
  tags?: string[];
  entities?: string[];
  limit?: number;
}
export interface EventStore {
  list(filter?: EventFilter): TimelineEvent[];
  get(id: string): TimelineEvent;
  upsert(input: EventInput): TimelineEvent;
  remove(id: string): TimelineEvent;
  count(): number;
  tags(): string[];
}
interface EventRow {
  id: string;
  date: string;
  entities: string;
  tags: string;
  title: string;
  description: string;
  source_report_id: string | null;
  created_at: number;
  updated_at: number;
}
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export class EventRepository implements EventStore {
  constructor(private readonly db: SqliteDatabase) {}
  list(filter: EventFilter = {}): TimelineEvent[] {
    const where = new Where().in("id", filter.ids);
    if (filter.from) where.raw("date >= ?", filter.from);
    if (filter.to) where.raw("date <= ?", filter.to);
    const rows = all<EventRow>(
      this.db,
      `SELECT * FROM timeline_events${where.sql} ORDER BY date DESC, created_at ASC, id ASC`,
      ...where.params,
    );
    const wantedTags = filter.tags?.map((tag) => tag.toLowerCase());
    const wantedEntities = filter.entities?.map((entity) => entity.toLowerCase());
    let events = rows.map(toEvent);
    if (wantedTags && wantedTags.length > 0) {
      events = events.filter((event) =>
        event.tags.some((tag) => wantedTags.includes(tag.toLowerCase())),
      );
    }
    if (wantedEntities && wantedEntities.length > 0) {
      events = events.filter((event) =>
        event.entities.some((entity) => wantedEntities.includes(entity.toLowerCase())),
      );
    }
    return filter.limit !== undefined ? events.slice(0, filter.limit) : events;
  }
  get(id: string): TimelineEvent {
    const row = get<EventRow>(this.db, "SELECT * FROM timeline_events WHERE id = ?", id);
    if (!row) throw new NotFoundError(`Event ${id} not found`);
    return toEvent(row);
  }
  upsert(input: EventInput): TimelineEvent {
    const date = input.date.trim();
    if (!DATE_PATTERN.test(date)) {
      throw new ValidationError(`Event date must be YYYY-MM-DD (got "${input.date}")`);
    }
    const title = input.title.trim();
    if (!title) throw new ValidationError("Event title is required");
    const now = Date.now();
    const existing = input.id ? this.get(input.id) : null;
    const event: TimelineEvent = {
      id: existing?.id ?? crypto.randomUUID(),
      date,
      entities:
        input.entities !== undefined ? normalizeList(input.entities) : existing?.entities ?? [],
      tags: input.tags !== undefined ? normalizeList(input.tags) : existing?.tags ?? [],
      title,
      description:
        input.description !== undefined ? input.description.trim() : existing?.description ?? "",
      sourceReportId: input.sourceReportId ?? existing?.sourceReportId,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    run(
      this.db,
      `INSERT INTO timeline_events
         (id, date, entities, tags, title, description, source_report_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         date = excluded.date,
         entities = excluded.entities,
         tags = excluded.tags,
         title = excluded.title,
         description = excluded.description,
         source_report_id = excluded.source_report_id,
         updated_at = excluded.updated_at`,
      event.id,
      event.date,
      JSON.stringify(event.entities),
      JSON.stringify(event.tags),
      event.title,
      event.description,
      event.sourceReportId ?? null,
      event.createdAt,
      event.updatedAt,
    );
    return event;
  }
  remove(id: string): TimelineEvent {
    const event = this.get(id);
    run(this.db, "DELETE FROM timeline_events WHERE id = ?", id);
    return event;
  }
  count(): number {
    return countRows(this.db, "timeline_events");
  }
  tags(): string[] {
    const counts = new Map<string, { label: string; count: number }>();
    for (const event of this.list()) {
      for (const tag of event.tags) {
        const key = tag.toLowerCase();
        const entry = counts.get(key);
        if (entry) entry.count += 1;
        else counts.set(key, { label: tag, count: 1 });
      }
    }
    return [...counts.values()]
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
      .map((entry) => entry.label);
  }
}
function toEvent(row: EventRow): TimelineEvent {
  return {
    id: row.id,
    date: row.date,
    entities: stringArray(parseJsonValue<unknown>(row.entities, [])),
    tags: stringArray(parseJsonValue<unknown>(row.tags, [])),
    title: row.title,
    description: row.description,
    sourceReportId: row.source_report_id ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
function normalizeList(values: string[] | undefined): string[] {
  if (!values) return [];
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(trimmed);
  }
  return unique;
}
