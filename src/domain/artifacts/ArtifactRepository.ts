import { NotFoundError } from "../../core/errors.ts";
import { parseJsonObject, parseJsonValue } from "../../core/json.ts";
import { stringArray } from "../../core/records.ts";
import type { SqliteDatabase } from "../../infra/db/SqliteDatabase.ts";
import { all, get, placeholders, run, Where } from "../../infra/db/sql.ts";
import type { ArtifactFileStore } from "../../infra/files.ts";
import { DEFAULT_CONTEXT_ID } from "../contexts/ContextRepository.ts";
import { ARTIFACT_KINDS, type ArtifactKind } from "./ArtifactKinds.ts";
export interface Artifact {
  id: string;
  kind: string;
  name?: string;
  contentType: string;
  content?: string;
  data?: Uint8Array;
  metadata: Record<string, unknown>;
  parentId?: string;
  workflow?: string;
  correlationId?: string;
  contextId: string;
  createdAt: number;
  hasContent: boolean;
  hasData: boolean;
  byteSize?: number;
}
export interface CreateArtifactInput {
  kind: string;
  name?: string;
  contentType: string;
  content?: string;
  data?: Uint8Array;
  metadata?: Record<string, unknown>;
  parentId?: string;
  workflow?: string;
  correlationId?: string;
  contextId?: string;
}
export interface ListArtifactsOptions {
  kind?: string;
  workflow?: string;
  parentId?: string;
  correlationId?: string;
  contextId?: string;
  limit?: number;
}
interface ArtifactRow {
  id: string;
  kind: string;
  name: string | null;
  content_type: string;
  byte_size: number | null;
  metadata: string;
  parent_id: string | null;
  workflow: string | null;
  correlation_id: string | null;
  context_id: string;
  created_at: number;
  text_content: string | null;
  artifact_ids: string;
  event_ids: string;
}
const SELECT = `
  SELECT
    a.id, a.kind, a.name, a.content_type, a.byte_size, a.metadata, a.parent_id,
    a.workflow, a.correlation_id, a.context_id, a.created_at,
    t.content AS text_content,
    (SELECT json_group_array(target_id) FROM (
      SELECT target_id FROM artifact_links AS l
      WHERE l.artifact_id = a.id AND l.target_kind = 'artifact'
      ORDER BY l.position
    )) AS artifact_ids,
    (SELECT json_group_array(target_id) FROM (
      SELECT target_id FROM artifact_links AS l
      WHERE l.artifact_id = a.id AND l.target_kind = 'event'
      ORDER BY l.position
    )) AS event_ids
  FROM artifacts AS a
  LEFT JOIN artifact_texts AS t ON t.artifact_id = a.id
`;
export interface ArtifactStore {
  create(input: CreateArtifactInput): Artifact;
  get(id: string, options?: { includeData?: boolean }): Artifact;
  list(options?: ListArtifactsOptions): Artifact[];
  search(
    query: string | undefined,
    options?: { kind?: string; contextId?: string; limit?: number },
  ): Artifact[];
  updateMetadata(id: string, patch: Record<string, unknown>): Artifact;
  replaceData(id: string, data: Uint8Array, contentType?: string): Artifact;
  remove(id: string): Artifact;
}
export class ArtifactRepository implements ArtifactStore {
  private readonly kinds: Map<string, ArtifactKind>;
  constructor(
    private readonly db: SqliteDatabase,
    private readonly files: ArtifactFileStore = db.artifactFiles,
    kinds: readonly ArtifactKind[] = ARTIFACT_KINDS,
  ) {
    this.kinds = new Map(kinds.map((kind) => [kind.kind, kind]));
  }
  create(input: CreateArtifactInput): Artifact {
    const id = crypto.randomUUID();
    const createdAt = Date.now();
    const kind = this.kinds.get(input.kind);
    const source = { ...(input.metadata ?? {}) };
    const artifactIds = stringArray(source.artifactIds);
    const eventIds = stringArray(source.eventIds);
    delete source.artifactIds;
    delete source.eventIds;
    for (const field of kind?.fields ?? []) delete source[field];
    const byteSize = input.data === undefined ? null : input.data.byteLength;
    this.db.transaction(() => {
      run(
        this.db,
        `INSERT INTO artifacts
           (id, kind, name, content_type, byte_size, metadata, parent_id,
            workflow, correlation_id, context_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        input.kind,
        input.name ?? null,
        input.contentType,
        byteSize,
        JSON.stringify(source),
        input.parentId ?? null,
        input.workflow ?? null,
        input.correlationId ?? null,
        input.contextId ?? DEFAULT_CONTEXT_ID,
        createdAt,
      );
      if (input.content !== undefined) {
        run(this.db, "INSERT INTO artifact_texts (artifact_id, content) VALUES (?, ?)", id, input.content);
      }
      if (input.data !== undefined) {
        this.files.write(id, input.data);
      }
      if (artifactIds.length > 0) this.writeLinks(id, "artifact", artifactIds);
      if (eventIds.length > 0) this.writeLinks(id, "event", eventIds);
      kind?.persist(this.db, id, input.metadata ?? {});
    });
    return this.get(id);
  }
  get(id: string, options: { includeData?: boolean } = {}): Artifact {
    const row = get<ArtifactRow>(this.db, `${SELECT} WHERE a.id = ?`, id);
    if (!row) throw new NotFoundError(`Artifact ${id} not found`);
    const artifact = this.resolve([row])[0]!;
    if (options.includeData && row.byte_size !== null) {
      const data = this.files.read(id);
      if (data) artifact.data = data;
    }
    return artifact;
  }
  list(options: ListArtifactsOptions = {}): Artifact[] {
    const filter = new Where()
      .eq("a.kind", options.kind)
      .eq("a.workflow", options.workflow)
      .eq("a.parent_id", options.parentId)
      .eq("a.correlation_id", options.correlationId)
      .eq("a.context_id", options.contextId);
    const limit = Math.min(Math.max(Math.floor(options.limit ?? 50), 1), 500);
    return this.resolve(
      all<ArtifactRow>(
        this.db,
        `${SELECT}${filter.sql} ORDER BY a.created_at DESC, a.rowid DESC LIMIT ?`,
        ...filter.params,
        limit,
      ),
    );
  }
  search(
    query: string | undefined,
    options: { kind?: string; contextId?: string; limit?: number } = {},
  ): Artifact[] {
    const trimmed = query?.trim();
    const limit = Math.min(Math.max(Math.floor(options.limit ?? 3), 1), 100);
    if (!trimmed) return this.list({ kind: options.kind, contextId: options.contextId, limit });
    const like = `%${trimmed}%`;
    const filter = new Where()
      .raw("(t.content LIKE ? OR a.name LIKE ? OR a.metadata LIKE ?)", like, like, like)
      .eq("a.kind", options.kind)
      .eq("a.context_id", options.contextId);
    return this.resolve(
      all<ArtifactRow>(
        this.db,
        `${SELECT}${filter.sql} ORDER BY a.created_at DESC, a.rowid DESC LIMIT ?`,
        ...filter.params,
        limit,
      ),
    );
  }
  updateMetadata(id: string, patch: Record<string, unknown>): Artifact {
    const artifact = this.get(id);
    const generic = { ...artifact.metadata };
    delete generic.artifactIds;
    delete generic.eventIds;
    const kind = this.kinds.get(artifact.kind);
    for (const field of kind?.fields ?? []) delete generic[field];
    const rest = { ...patch };
    if ("artifactIds" in rest) {
      this.writeLinks(id, "artifact", stringArray(rest.artifactIds));
      delete rest.artifactIds;
    }
    if ("eventIds" in rest) {
      this.writeLinks(id, "event", stringArray(rest.eventIds));
      delete rest.eventIds;
    }
    const kindFields: Record<string, unknown> = {};
    for (const field of kind?.fields ?? []) {
      if (!(field in rest)) continue;
      kindFields[field] = rest[field];
      delete rest[field];
    }
    if (Object.keys(kindFields).length > 0) kind!.persist(this.db, id, kindFields);
    if (Object.keys(rest).length > 0) {
      run(this.db, "UPDATE artifacts SET metadata = ? WHERE id = ?", JSON.stringify({ ...generic, ...rest }), id);
    }
    return this.get(id);
  }
  replaceData(id: string, data: Uint8Array, contentType?: string): Artifact {
    const artifact = this.get(id);
    this.files.write(id, data);
    run(
      this.db,
      "UPDATE artifacts SET byte_size = ?, content_type = COALESCE(?, content_type) WHERE id = ?",
      data.byteLength,
      contentType ?? null,
      id,
    );
    return {
      ...artifact,
      contentType: contentType ?? artifact.contentType,
      hasData: true,
      byteSize: data.byteLength,
    };
  }
  remove(id: string): Artifact {
    const artifact = this.get(id);
    const children = all<{ id: string }>(this.db, "SELECT id FROM artifacts WHERE parent_id = ?", id);
    const removed = [id, ...children.map((child) => child.id)];
    const marks = placeholders(removed.length);
    this.db.transaction(() => {
      run(this.db, "DELETE FROM artifacts WHERE parent_id = ?", id);
      run(this.db, "DELETE FROM artifacts WHERE id = ?", id);
      run(
        this.db,
        `DELETE FROM artifact_links WHERE artifact_id IN (${marks}) OR target_id IN (${marks})`,
        ...removed,
        ...removed,
      );
    });
    for (const target of removed) this.files.remove(target);
    return artifact;
  }
  private writeLinks(id: string, targetKind: string, targets: string[]): void {
    run(this.db, "DELETE FROM artifact_links WHERE artifact_id = ? AND target_kind = ?", id, targetKind);
    targets.forEach((target, position) =>
      run(
        this.db,
        "INSERT INTO artifact_links (artifact_id, position, target_kind, target_id) VALUES (?, ?, ?, ?)",
        id,
        position,
        targetKind,
        target,
      ),
    );
  }
  private resolve(rows: ArtifactRow[]): Artifact[] {
    const fields = new Map<string, Record<string, unknown>>();
    for (const kind of this.kinds.values()) {
      const ids = rows.filter((row) => row.kind === kind.kind).map((row) => row.id);
      if (ids.length === 0) continue;
      for (const [id, values] of kind.resolve(this.db, ids)) fields.set(id, values);
    }
    return rows.map((row) => {
      const metadata = parseJsonObject(row.metadata);
      const artifactIds = parseJsonValue<unknown>(row.artifact_ids, []);
      const eventIds = parseJsonValue<unknown>(row.event_ids, []);
      if (Array.isArray(artifactIds) && artifactIds.length > 0) {
        metadata.artifactIds = artifactIds;
      }
      if (Array.isArray(eventIds) && eventIds.length > 0) {
        metadata.eventIds = eventIds;
      }
      const extra = fields.get(row.id);
      if (extra) Object.assign(metadata, extra);
      return {
        id: row.id,
        kind: row.kind,
        name: row.name ?? undefined,
        contentType: row.content_type,
        content: row.text_content ?? undefined,
        metadata,
        parentId: row.parent_id ?? undefined,
        workflow: row.workflow ?? undefined,
        correlationId: row.correlation_id ?? undefined,
        contextId: row.context_id,
        createdAt: row.created_at,
        hasContent: row.text_content !== null,
        hasData: row.byte_size !== null,
        byteSize: row.byte_size ?? undefined,
      };
    });
  }
}