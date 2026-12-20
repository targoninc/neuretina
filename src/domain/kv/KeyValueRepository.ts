import type { SqliteDatabase } from "../../infra/db/SqliteDatabase.ts";
import { get, run } from "../../infra/db/sql.ts";
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  delete(key: string): void;
}
export class KeyValueRepository implements KeyValueStore {
  constructor(private readonly db: SqliteDatabase) {}
  get(key: string): string | null {
    return get<{ value: string }>(this.db, "SELECT value FROM kv WHERE key = ?", key)?.value ?? null;
  }
  set(key: string, value: string): void {
    run(
      this.db,
      `INSERT INTO kv (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      key,
      value,
      Date.now(),
    );
  }
  delete(key: string): void {
    run(this.db, "DELETE FROM kv WHERE key = ?", key);
  }
}
