import type { SqliteDatabase } from "../../infra/db/SqliteDatabase.ts";
import { all, get, run } from "../../infra/db/sql.ts";
import { NotFoundError, ValidationError } from "../../core/errors.ts";
import { DEFAULT_CONTEXT_ID } from "../contexts/ContextRepository.ts";
export interface Topic {
  id: string;
  name: string;
  description?: string;
  muted: boolean;
  contextId: string;
  createdAt: number;
}
export interface TopicStore {
  list(contextId?: string): Topic[];
  listActive(contextId?: string): Topic[];
  get(id: string): Topic;
  add(input: { name: string; description?: string; contextId?: string }): Topic;
  update(id: string, patch: { name?: string; description?: string; muted?: boolean }): Topic;
  remove(id: string): Topic;
}
interface TopicRow {
  id: string;
  name: string;
  description: string | null;
  muted: number;
  context_id: string;
  created_at: number;
}
export class TopicRepository implements TopicStore {
  constructor(private readonly db: SqliteDatabase) {}
  list(contextId?: string): Topic[] {
    const where = contextId ? " WHERE context_id = ?" : "";
    const params = contextId ? [contextId] : [];
    return all<TopicRow>(
      this.db,
      `SELECT * FROM topics${where} ORDER BY name COLLATE NOCASE ASC`,
      ...params,
    ).map(toTopic);
  }
  listActive(contextId?: string): Topic[] {
    return this.list(contextId).filter((topic) => !topic.muted);
  }
  get(id: string): Topic {
    const row = get<TopicRow>(this.db, "SELECT * FROM topics WHERE id = ?", id);
    if (!row) throw new NotFoundError(`Topic ${id} not found`);
    return toTopic(row);
  }
  add(input: { name: string; description?: string; contextId?: string }): Topic {
    const topic: Topic = {
      id: crypto.randomUUID(),
      name: input.name.trim(),
      description: input.description?.trim() || undefined,
      muted: false,
      contextId: input.contextId ?? DEFAULT_CONTEXT_ID,
      createdAt: Date.now(),
    };
    try {
      run(
        this.db,
        "INSERT INTO topics (id, name, description, muted, context_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        topic.id,
        topic.name,
        topic.description ?? null,
        0,
        topic.contextId,
        topic.createdAt,
      );
    } catch (error) {
      throw coalesceUnique(error, topic.name);
    }
    return topic;
  }
  update(id: string, patch: { name?: string; description?: string; muted?: boolean }): Topic {
    const existing = this.get(id);
    const name = patch.name?.trim() || existing.name;
    const description =
      patch.description !== undefined ? patch.description.trim() || undefined : existing.description;
    const muted = patch.muted ?? existing.muted;
    try {
      run(
        this.db,
        "UPDATE topics SET name = ?, description = ?, muted = ? WHERE id = ?",
        name,
        description ?? null,
        muted ? 1 : 0,
        id,
      );
    } catch (error) {
      throw coalesceUnique(error, name);
    }
    return this.get(id);
  }
  remove(id: string): Topic {
    const topic = this.get(id);
    run(this.db, "DELETE FROM topics WHERE id = ?", id);
    return topic;
  }
}
function coalesceUnique(error: unknown, name: string): unknown {
  return error instanceof Error && error.message.includes("UNIQUE")
    ? new ValidationError(`A topic named "${name}" already exists`)
    : error;
}
function toTopic(row: TopicRow): Topic {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? undefined,
    muted: row.muted === 1,
    contextId: row.context_id,
    createdAt: row.created_at,
  };
}