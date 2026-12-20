import type {
  StatusEntry,
  StatusKind,
  StatusState,
  StatusStore,
} from "../../core/status/StatusHub.ts";
import type { SqliteDatabase } from "../../infra/db/SqliteDatabase.ts";
import { all, run } from "../../infra/db/sql.ts";
interface StatusRow {
  id: string;
  activity_id: string;
  correlation_id: string | null;
  parent_id: string | null;
  text: string;
  detail: string | null;
  kind: string | null;
  state: string;
  cost_usd: number | null;
  started_at: number;
  updated_at: number;
}
const PRUNE_KEEP = 1000;
const PRUNE_EVERY = 100;
export class StatusRepository implements StatusStore {
  private writes = 0;
  constructor(private readonly db: SqliteDatabase) {}
  save(entry: StatusEntry): void {
    run(
      this.db,
      `INSERT INTO status_entries
         (id, activity_id, correlation_id, parent_id, text, detail, kind, state, cost_usd, started_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         text = excluded.text,
         detail = excluded.detail,
         kind = excluded.kind,
         state = excluded.state,
         cost_usd = excluded.cost_usd,
         updated_at = excluded.updated_at`,
      entry.id,
      entry.activityId,
      entry.correlationId ?? null,
      entry.parentId ?? null,
      entry.text,
      entry.detail ?? null,
      entry.kind ?? null,
      entry.state,
      entry.costUsd ?? null,
      entry.startedAt,
      entry.updatedAt,
    );
    this.writes += 1;
    if (this.writes % PRUNE_EVERY === 0) this.prune();
  }
  load(limit = 200): StatusEntry[] {
    return all<StatusRow>(
      this.db,
      "SELECT * FROM status_entries ORDER BY started_at DESC, rowid DESC LIMIT ?",
      limit,
    )
      .reverse()
      .map(toEntry);
  }
  removeByCorrelation(correlationId: string): void {
    run(this.db, "DELETE FROM status_entries WHERE correlation_id = ?", correlationId);
  }
  private prune(): void {
    run(
      this.db,
      `DELETE FROM status_entries WHERE id NOT IN (
         SELECT id FROM status_entries ORDER BY updated_at DESC, rowid DESC LIMIT ?
       )`,
      PRUNE_KEEP,
    );
  }
}
function toEntry(row: StatusRow): StatusEntry {
  return {
    id: row.id,
    activityId: row.activity_id,
    ...(row.correlation_id ? { correlationId: row.correlation_id } : {}),
    ...(row.parent_id ? { parentId: row.parent_id } : {}),
    text: row.text,
    ...(row.detail !== null ? { detail: row.detail } : {}),
    ...(row.kind !== null ? { kind: row.kind as StatusKind } : {}),
    state: row.state as StatusState,
    ...(row.cost_usd !== null ? { costUsd: row.cost_usd } : {}),
    startedAt: row.started_at,
    updatedAt: row.updated_at,
  };
}
