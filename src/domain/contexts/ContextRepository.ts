import { NotFoundError } from "../../core/errors.ts";
import { parseJsonObject } from "../../core/json.ts";
import type { SqliteDatabase } from "../../infra/db/SqliteDatabase.ts";
import { all, get, run } from "../../infra/db/sql.ts";
export const DEFAULT_CONTEXT_ID = "default";
export const DEFAULT_CONTEXT_NAME = "Default";
export interface AppContext {
  id: string;
  name: string;
  description?: string;
  settings: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
}
export interface CreateContextInput {
  id?: string;
  name: string;
  description?: string;
  settings?: Record<string, unknown>;
}
export interface ContextStore {
  list(): AppContext[];
  get(id: string): AppContext;
  create(input: CreateContextInput): AppContext;
  ensure(input: CreateContextInput): AppContext;
}
interface ContextRow {
  id: string;
  name: string;
  description: string | null;
  settings: string;
  created_at: number;
  updated_at: number;
}
export class ContextRepository implements ContextStore {
  constructor(private readonly db: SqliteDatabase) {}
  list(): AppContext[] {
    return all<ContextRow>(this.db, "SELECT * FROM contexts ORDER BY created_at ASC").map(toContext);
  }
  get(id: string): AppContext {
    const row = get<ContextRow>(this.db, "SELECT * FROM contexts WHERE id = ?", id);
    if (!row) throw new NotFoundError(`Context ${id} not found`);
    return toContext(row);
  }
  create(input: CreateContextInput): AppContext {
    const now = Date.now();
    const context: AppContext = {
      id: input.id ?? crypto.randomUUID(),
      name: input.name.trim(),
      description: input.description?.trim() || undefined,
      settings: input.settings ?? {},
      createdAt: now,
      updatedAt: now,
    };
    run(
      this.db,
      `INSERT INTO contexts (id, name, description, settings, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      context.id,
      context.name,
      context.description ?? null,
      JSON.stringify(context.settings),
      context.createdAt,
      context.updatedAt,
    );
    return context;
  }
  ensure(input: CreateContextInput): AppContext {
    const id = input.id ?? crypto.randomUUID();
    const existing = get<ContextRow>(this.db, "SELECT * FROM contexts WHERE id = ?", id);
    return existing ? toContext(existing) : this.create({ ...input, id });
  }
}
function toContext(row: ContextRow): AppContext {
  const settings = parseJsonObject(row.settings);
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? undefined,
    settings,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
