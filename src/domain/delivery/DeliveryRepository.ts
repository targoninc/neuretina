import type { SqliteDatabase } from "../../infra/db/SqliteDatabase.ts";
import { all, countRows, get, run, Where } from "../../infra/db/sql.ts";
import { NotFoundError, ValidationError } from "../../core/errors.ts";
import { parseJsonObject } from "../../core/json.ts";
export type DeliveryChannelType = "matrix" | "discord" | "email";
export const DELIVERY_CHANNEL_TYPES: readonly DeliveryChannelType[] = ["matrix", "discord", "email"];
export interface DeliveryChannel {
  id: string;
  type: DeliveryChannelType;
  name: string;
  config: Record<string, unknown>;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}
export interface CreateChannelInput {
  type: DeliveryChannelType;
  name: string;
  config?: Record<string, unknown>;
  enabled?: boolean;
}
export interface UpdateChannelInput {
  name?: string;
  config?: Record<string, unknown>;
  enabled?: boolean;
}
export interface DeliveryTarget {
  workflow: string;
  step: string;
  output: string;
}
export interface DeliveryAttachment extends DeliveryTarget {
  channelId: string;
}
export interface DeliveryWorkflow {
  workflow: string;
  channelIds: string[];
}
export type DeliveryKind = "text" | "voice";
export type DeliveryStatus = "pending" | "sent" | "failed";
export interface DeliveryRecord {
  id: string;
  reportId: string;
  runId?: string;
  channelId: string;
  kind: DeliveryKind;
  status: DeliveryStatus;
  eventId?: string;
  error?: string;
  createdAt: number;
  updatedAt: number;
}
export interface RecordDeliveryInput {
  reportId: string;
  runId?: string;
  channelId: string;
  kind: DeliveryKind;
}
export interface CompleteDeliveryInput {
  status: Exclude<DeliveryStatus, "pending">;
  eventId?: string;
  error?: string;
}
export interface DeliveryListFilter {
  reportId?: string;
  runId?: string;
}
export interface DeliveryStore {
  channels(): DeliveryChannel[];
  channel(id: string): DeliveryChannel;
  createChannel(input: CreateChannelInput): DeliveryChannel;
  updateChannel(id: string, patch: UpdateChannelInput): DeliveryChannel;
  removeChannel(id: string): DeliveryChannel;
  countChannels(): number;
  workflows(): DeliveryWorkflow[];
  attachments(): DeliveryAttachment[];
  attach(target: DeliveryTarget, channelId: string): void;
  detach(target: DeliveryTarget, channelId: string): void;
  detachWorkflow(workflow: string): void;
  deliveries(filter?: DeliveryListFilter): DeliveryRecord[];
  record(input: RecordDeliveryInput): DeliveryRecord;
  complete(id: string, result: CompleteDeliveryInput): DeliveryRecord;
}
interface ChannelRow {
  id: string;
  type: string;
  name: string;
  config: string;
  enabled: number;
  created_at: number;
  updated_at: number;
}
interface DeliveryRow {
  id: string;
  report_id: string;
  run_id: string | null;
  channel_id: string;
  kind: string;
  status: string;
  event_id: string | null;
  error: string | null;
  created_at: number;
  updated_at: number;
}
interface AttachmentRow {
  workflow: string;
  step: string;
  output: string;
  channel_id: string;
}
export class DeliveryRepository implements DeliveryStore {
  constructor(private readonly db: SqliteDatabase) {}
  channels(): DeliveryChannel[] {
    return all<ChannelRow>(this.db, "SELECT * FROM delivery_channels ORDER BY rowid ASC").map(
      toChannel,
    );
  }
  channel(id: string): DeliveryChannel {
    const row = get<ChannelRow>(this.db, "SELECT * FROM delivery_channels WHERE id = ?", id);
    if (!row) throw new NotFoundError(`Delivery channel ${id} not found`);
    return toChannel(row);
  }
  createChannel(input: CreateChannelInput): DeliveryChannel {
    assertChannelType(input.type);
    if (!input.name?.trim()) throw new ValidationError("Channel name is required");
    const now = Date.now();
    const channel: DeliveryChannel = {
      id: crypto.randomUUID(),
      type: input.type,
      name: input.name.trim(),
      config: input.config ?? {},
      enabled: input.enabled ?? true,
      createdAt: now,
      updatedAt: now,
    };
    run(
      this.db,
      `INSERT INTO delivery_channels (id, type, name, config, enabled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      channel.id,
      channel.type,
      channel.name,
      JSON.stringify(channel.config),
      channel.enabled ? 1 : 0,
      channel.createdAt,
      channel.updatedAt,
    );
    return channel;
  }
  updateChannel(id: string, patch: UpdateChannelInput): DeliveryChannel {
    const existing = this.channel(id);
    const updated: DeliveryChannel = {
      ...existing,
      name: patch.name?.trim() ?? existing.name,
      config: patch.config ?? existing.config,
      enabled: patch.enabled ?? existing.enabled,
      updatedAt: Date.now(),
    };
    run(
      this.db,
      `UPDATE delivery_channels SET name = ?, config = ?, enabled = ?, updated_at = ? WHERE id = ?`,
      updated.name,
      JSON.stringify(updated.config),
      updated.enabled ? 1 : 0,
      updated.updatedAt,
      id,
    );
    return updated;
  }
  removeChannel(id: string): DeliveryChannel {
    const channel = this.channel(id);
    // Attachments cascade (workflow_delivery_channels.channel_id ON DELETE CASCADE).
    run(this.db, "DELETE FROM delivery_channels WHERE id = ?", id);
    return channel;
  }
  countChannels(): number {
    return countRows(this.db, "delivery_channels");
  }
  workflows(): DeliveryWorkflow[] {
    const byWorkflow = new Map<string, DeliveryWorkflow>();
    for (const attachment of this.attachments()) {
      let entry = byWorkflow.get(attachment.workflow);
      if (!entry) {
        entry = { workflow: attachment.workflow, channelIds: [] };
        byWorkflow.set(attachment.workflow, entry);
      }
      if (!entry.channelIds.includes(attachment.channelId)) entry.channelIds.push(attachment.channelId);
    }
    return [...byWorkflow.values()];
  }
  attachments(): DeliveryAttachment[] {
    return all<AttachmentRow>(
      this.db,
      "SELECT workflow, step, output, channel_id FROM workflow_delivery_channels ORDER BY rowid ASC",
    ).map((row) => ({
      workflow: row.workflow,
      step: row.step,
      output: row.output,
      channelId: row.channel_id,
    }));
  }
  attach(target: DeliveryTarget, channelId: string): void {
    this.channel(channelId); // NotFoundError when unknown
    run(
      this.db,
      `INSERT OR IGNORE INTO workflow_delivery_channels (workflow, step, output, channel_id)
       VALUES (?, ?, ?, ?)`,
      target.workflow,
      target.step,
      target.output,
      channelId,
    );
  }
  detach(target: DeliveryTarget, channelId: string): void {
    run(
      this.db,
      `DELETE FROM workflow_delivery_channels
       WHERE workflow = ? AND step = ? AND output = ? AND channel_id = ?`,
      target.workflow,
      target.step,
      target.output,
      channelId,
    );
  }
  detachWorkflow(workflow: string): void {
    run(this.db, "DELETE FROM workflow_delivery_channels WHERE workflow = ?", workflow);
  }
  deliveries(filter: DeliveryListFilter = {}): DeliveryRecord[] {
    const where = new Where().eq("report_id", filter.reportId).eq("run_id", filter.runId);
    return all<DeliveryRow>(
      this.db,
      `SELECT * FROM deliveries${where.sql} ORDER BY rowid ASC`,
      ...where.params,
    ).map(toDelivery);
  }
  record(input: RecordDeliveryInput): DeliveryRecord {
    const now = Date.now();
    const delivery: DeliveryRecord = {
      id: crypto.randomUUID(),
      reportId: input.reportId,
      runId: input.runId,
      channelId: input.channelId,
      kind: input.kind,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };
    run(
      this.db,
      `INSERT INTO deliveries (id, report_id, run_id, channel_id, kind, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`,
      delivery.id,
      delivery.reportId,
      delivery.runId ?? null,
      delivery.channelId,
      delivery.kind,
      delivery.createdAt,
      delivery.updatedAt,
    );
    return delivery;
  }
  complete(id: string, result: CompleteDeliveryInput): DeliveryRecord {
    const existing = this.getDelivery(id);
    const updated: DeliveryRecord = {
      ...existing,
      status: result.status,
      eventId: result.eventId ?? existing.eventId,
      error: result.error ?? existing.error,
      updatedAt: Date.now(),
    };
    run(
      this.db,
      `UPDATE deliveries SET status = ?, event_id = ?, error = ?, updated_at = ? WHERE id = ?`,
      updated.status,
      updated.eventId ?? null,
      updated.error ?? null,
      updated.updatedAt,
      id,
    );
    return updated;
  }
  private getDelivery(id: string): DeliveryRecord {
    const row = get<DeliveryRow>(this.db, "SELECT * FROM deliveries WHERE id = ?", id);
    if (!row) throw new NotFoundError(`Delivery ${id} not found`);
    return toDelivery(row);
  }
}
export function assertChannelType(type: unknown): asserts type is DeliveryChannelType {
  if (typeof type !== "string" || !DELIVERY_CHANNEL_TYPES.includes(type as DeliveryChannelType)) {
    throw new ValidationError(
      `"type" must be one of: ${DELIVERY_CHANNEL_TYPES.join(", ")}`,
    );
  }
}
function toChannel(row: ChannelRow): DeliveryChannel {
  return {
    id: row.id,
    type: row.type as DeliveryChannelType,
    name: row.name,
    config: parseJsonObject(row.config),
    enabled: row.enabled === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
function toDelivery(row: DeliveryRow): DeliveryRecord {
  return {
    id: row.id,
    reportId: row.report_id,
    runId: row.run_id ?? undefined,
    channelId: row.channel_id,
    kind: row.kind as DeliveryKind,
    status: row.status as DeliveryStatus,
    eventId: row.event_id ?? undefined,
    error: row.error ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}