import { NotFoundError } from "../../core/errors.ts";
import { parseJsonObject } from "../../core/json.ts";
import type { SqliteDatabase } from "../../infra/db/SqliteDatabase.ts";
import { all, get, run, Where } from "../../infra/db/sql.ts";
export type TriggerKind = "schedule" | "matrix" | "manual";
export type WorkflowRunStatus = "running" | "succeeded" | "failed" | "skipped" | "cancelled";
export interface WorkflowRun {
  id: string;
  workflow: string;
  contextId: string;
  trigger: TriggerKind;
  triggerDetail: Record<string, unknown>;
  status: WorkflowRunStatus;
  input: Record<string, unknown>;
  output?: unknown;
  error?: string;
  cost?: unknown;
  checkpoint?: unknown;
  startedAt: number;
  finishedAt?: number;
}
export interface CreateWorkflowRunInput {
  id?: string;
  workflow: string;
  contextId: string;
  trigger: TriggerKind;
  triggerDetail?: Record<string, unknown>;
  input?: Record<string, unknown>;
}
export interface ListWorkflowRunsOptions {
  contextId?: string;
  workflow?: string;
  limit?: number;
}
export interface WorkflowRunStore {
  create(input: CreateWorkflowRunInput): WorkflowRun;
  get(id: string): WorkflowRun;
  list(options?: ListWorkflowRunsOptions): WorkflowRun[];
  latest(contextId?: string): WorkflowRun | null;
  finish(
    id: string,
    patch: { status: WorkflowRunStatus; output?: unknown; error?: string; cost?: unknown },
  ): WorkflowRun;
  saveCheckpoint(id: string, checkpoint: unknown): void;
  failRunning(error: string): number;
  remove(id: string): WorkflowRun;
}
interface RunRow {
  id: string;
  workflow: string;
  context_id: string;
  trigger: string;
  trigger_detail: string;
  status: string;
  input: string;
  output: string | null;
  error: string | null;
  cost: string | null;
  checkpoint: string | null;
  started_at: number;
  finished_at: number | null;
}
export class WorkflowRunRepository implements WorkflowRunStore {
  constructor(private readonly db: SqliteDatabase) {}
  create(input: CreateWorkflowRunInput): WorkflowRun {
    const record: WorkflowRun = {
      id: input.id ?? crypto.randomUUID(),
      workflow: input.workflow,
      contextId: input.contextId,
      trigger: input.trigger,
      triggerDetail: input.triggerDetail ?? {},
      status: "running",
      input: input.input ?? {},
      startedAt: Date.now(),
    };
    run(
      this.db,
      `INSERT INTO workflow_runs
         (id, workflow, context_id, trigger, trigger_detail, status, input, started_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      record.id,
      record.workflow,
      record.contextId,
      record.trigger,
      JSON.stringify(record.triggerDetail),
      record.status,
      JSON.stringify(record.input),
      record.startedAt,
    );
    return record;
  }
  get(id: string): WorkflowRun {
    const row = get<RunRow>(this.db, "SELECT * FROM workflow_runs WHERE id = ?", id);
    if (!row) throw new NotFoundError(`Workflow run ${id} not found`);
    return toRun(row);
  }
  list(options: ListWorkflowRunsOptions = {}): WorkflowRun[] {
    const where = new Where().eq("context_id", options.contextId).eq("workflow", options.workflow);
    const limit = Math.min(Math.max(Math.floor(options.limit ?? 50), 1), 500);
    return all<RunRow>(
      this.db,
      `SELECT * FROM workflow_runs${where.sql} ORDER BY started_at DESC, rowid DESC LIMIT ?`,
      ...where.params,
      limit,
    ).map(toRun);
  }
  latest(contextId?: string): WorkflowRun | null {
    return this.list({ contextId, limit: 1 })[0] ?? null;
  }
  finish(
    id: string,
    patch: { status: WorkflowRunStatus; output?: unknown; error?: string; cost?: unknown },
  ): WorkflowRun {
    const result = run(
      this.db,
      `UPDATE workflow_runs
       SET status = ?, output = ?, error = ?, cost = ?, finished_at = ?
       WHERE id = ?`,
      patch.status,
      patch.output === undefined ? null : JSON.stringify(patch.output ?? null),
      patch.error ?? null,
      patch.cost === undefined ? null : JSON.stringify(patch.cost ?? null),
      Date.now(),
      id,
    );
    if (result.changes === 0) throw new NotFoundError(`Workflow run ${id} not found`);
    return this.get(id);
  }
  saveCheckpoint(id: string, checkpoint: unknown): void {
    const result = run(
      this.db,
      "UPDATE workflow_runs SET checkpoint = ? WHERE id = ?",
      JSON.stringify(checkpoint ?? null),
      id,
    );
    if (result.changes === 0) throw new NotFoundError(`Workflow run ${id} not found`);
  }
  failRunning(error: string): number {
    return run(
      this.db,
      "UPDATE workflow_runs SET status = 'failed', error = ?, finished_at = ? WHERE status = 'running'",
      error,
      Date.now(),
    ).changes;
  }
  remove(id: string): WorkflowRun {
    const record = this.get(id);
    run(this.db, "DELETE FROM workflow_runs WHERE id = ?", id);
    return record;
  }
}
function toRun(row: RunRow): WorkflowRun {
  return {
    id: row.id,
    workflow: row.workflow,
    contextId: row.context_id,
    trigger: row.trigger as TriggerKind,
    triggerDetail: parseJsonObject(row.trigger_detail),
    status: row.status as WorkflowRunStatus,
    input: parseJsonObject(row.input),
    output: row.output === null ? undefined : parseJsonObject(row.output),
    error: row.error ?? undefined,
    cost: row.cost === null ? undefined : parseJsonObject(row.cost),
    checkpoint: row.checkpoint === null ? undefined : parseJsonObject(row.checkpoint),
    startedAt: row.started_at,
    finishedAt: row.finished_at ?? undefined,
  };
}
