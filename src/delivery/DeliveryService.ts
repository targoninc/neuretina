import { isoDate } from "../core/dates.ts";
import { errorMessage, ValidationError } from "../core/errors.ts";
import type { EventBus } from "../core/events/EventBus.ts";
import type { Logger } from "../core/logger.ts";
import { audioExtension } from "../core/media.ts";
import { slugify } from "../core/text.ts";
import type { DeliveryChannelSender } from "../capabilities/delivery/DeliveryChannel.ts";
import { createDeliverySender } from "../providers/delivery/DeliverySenders.ts";
import type {
  DeliveryAttachment,
  DeliveryChannel,
  DeliveryKind,
  DeliveryRecord,
  DeliveryStatus,
  DeliveryStore,
  DeliveryTarget,
} from "../domain/delivery/DeliveryRepository.ts";
export interface DeliveryMessage {
  reference?: string;
  kinds?: DeliveryKind[];
  title?: string;
  summary: string;
  html?: string;
  narration?: string;
  audio?: Uint8Array;
  audioMime?: string;
}
export interface DeliverInput {
  reportId: string;
  runId?: string;
  target?: DeliveryTarget;
  workflow?: string;
  channels?: string[];
  title?: string;
  kinds?: DeliveryKind[];
  summary: string;
  html?: string;
  narration?: string;
  audio?: Uint8Array;
  audioMime?: string;
}
export interface DeliveryAttempt {
  channelId: string;
  status: "sent" | "failed";
  eventId?: string;
  error?: string;
}
export interface DeliveryServiceDeps {
  store: DeliveryStore;
  bus: EventBus;
  logger: Logger;
  createSender?: (channel: DeliveryChannel) => DeliveryChannelSender;
}
export interface DeliveryRouter {
  deliver(input: DeliverInput): Promise<DeliveryAttempt[]>;
  channelsFor(target: DeliveryTarget): string[];
  workflowChannels(workflow: string): string[];
}
interface PassResult {
  status: "sent" | "failed";
  eventId?: string;
  error?: string;
}
export class DeliveryService implements DeliveryRouter {
  private readonly buildSender: (channel: DeliveryChannel) => DeliveryChannelSender;
  constructor(private readonly deps: DeliveryServiceDeps) {
    this.buildSender =
      deps.createSender ?? ((channel) => createDeliverySender(channel.type, channel.config));
  }
  async deliver(input: DeliverInput): Promise<DeliveryAttempt[]> {
    const channels = this.resolveChannels(input);
    const kinds = input.kinds ?? (["text", "voice"] as DeliveryKind[]);
    const audio = input.audio && input.audio.byteLength > 0 ? input.audio : undefined;
    const results: DeliveryAttempt[] = [];
    for (const channel of channels) {
      results.push(await this.deliverTo(channel, input, kinds, Boolean(audio)));
    }
    return results;
  }
  channelsFor(target: DeliveryTarget): string[] {
    return this.assignedChannels(
      (attachment) =>
        attachment.workflow === target.workflow &&
        attachment.step === target.step &&
        attachment.output === target.output,
    );
  }
  workflowChannels(workflow: string): string[] {
    return this.assignedChannels((attachment) => attachment.workflow === workflow);
  }
  private assignedChannels(match: (attachment: DeliveryAttachment) => boolean): string[] {
    const ids = this.deps.store
      .attachments()
      .filter(match)
      .map((attachment) => attachment.channelId);
    const enabled = new Set(
      this.deps.store
        .channels()
        .filter((channel) => channel.enabled)
        .map((channel) => channel.id),
    );
    return [...new Set(ids)].filter((id) => enabled.has(id));
  }
  private resolveChannels(input: DeliverInput): DeliveryChannel[] {
    if (input.channels) {
      const ids = [...new Set(input.channels)];
      return ids.map((id) => {
        const channel = this.deps.store.channel(id);
        if (!channel.enabled) {
          throw new ValidationError(
            `Delivery channel "${channel.name}" (${channel.id}) is disabled`,
          );
        }
        return channel;
      });
    }
    const ids = input.target
      ? this.channelsFor(input.target)
      : input.workflow
        ? this.workflowChannels(input.workflow)
        : [];
    const byId = new Map(this.deps.store.channels().map((channel) => [channel.id, channel]));
    return ids
      .map((id) => byId.get(id))
      .filter((channel): channel is DeliveryChannel => channel !== undefined);
  }
  private async deliverTo(
    channel: DeliveryChannel,
    input: DeliverInput,
    kinds: DeliveryKind[],
    hasAudio: boolean,
  ): Promise<DeliveryAttempt> {
    let passes: PassResult[];
    try {
      const sender = this.buildSender(channel);
      const passesOut: PassResult[] = [];
      if (kinds.includes("text")) {
        passesOut.push(
          await this.pass(channel, input, "text", () =>
            sender.sendText({ text: input.summary, html: input.html }),
          ),
        );
      }
      if (hasAudio && kinds.includes("voice")) {
        const mime = input.audioMime ?? "audio/ogg";
        passesOut.push(
          await this.pass(channel, input, "voice", () =>
            sender.sendVoice({
              audio: input.audio!,
              mimeType: mime,
              filename: `${slugify(input.title ?? "report")}-${isoDate()}.${audioExtension(mime)}`,
              caption: `${input.title ?? "Report"} – ${isoDate()}`,
              text: input.narration ?? input.summary,
            }),
          ),
        );
      }
      passes = passesOut;
    } catch (error) {
      // The sender could not even be built (bad channel config): fail every
      // requested pass for this channel so the UI shows why.
      const message = errorMessage(error);
      passes = [];
      for (const kind of kinds.filter((entry) => entry === "text" || (hasAudio && entry === "voice"))) {
        passes.push(await this.failPass(channel, input, kind, message));
      }
    }
    const failed = passes.find((pass) => pass.status === "failed");
    const lastSent = [...passes].reverse().find((pass) => pass.status === "sent");
    return {
      channelId: channel.id,
      status: failed ? "failed" : "sent",
      ...(lastSent?.eventId ? { eventId: lastSent.eventId } : {}),
      ...(failed?.error ? { error: failed.error } : {}),
    };
  }
  private async pass(
    channel: DeliveryChannel,
    input: DeliverInput,
    kind: DeliveryKind,
    send: () => Promise<{ eventId: string }>,
  ): Promise<PassResult> {
    const row = this.deps.store.record({
      reportId: input.reportId,
      runId: input.runId,
      channelId: channel.id,
      kind,
    });
    this.publish(row, input);
    try {
      const sent = await send();
      const completed = this.deps.store.complete(row.id, {
        status: "sent",
        eventId: sent.eventId,
      });
      this.publish(completed, input);
      this.deps.logger.info("delivery sent", {
        channelId: channel.id,
        channelType: channel.type,
        kind,
        eventId: completed.eventId,
      });
      return { status: "sent", eventId: completed.eventId };
    } catch (error) {
      return this.completeFailed(row, input, errorMessage(error));
    }
  }
  private async failPass(
    channel: DeliveryChannel,
    input: DeliverInput,
    kind: DeliveryKind,
    message: string,
  ): Promise<PassResult> {
    const row = this.deps.store.record({
      reportId: input.reportId,
      runId: input.runId,
      channelId: channel.id,
      kind,
    });
    this.publish(row, input);
    return this.completeFailed(row, input, message);
  }
  private async completeFailed(
    row: DeliveryRecord,
    input: DeliverInput,
    message: string,
  ): Promise<PassResult> {
    const completed = this.deps.store.complete(row.id, { status: "failed", error: message });
    this.publish(completed, input);
    this.deps.logger.warn("delivery failed", {
      channelId: row.channelId,
      kind: row.kind,
      error: message,
    });
    return { status: "failed", error: message };
  }
  private publish(record: DeliveryRecord, input: DeliverInput): void {
    const payload: {
      reportId: string;
      runId?: string;
      channelId: string;
      kind: DeliveryKind;
      status: DeliveryStatus;
      eventId?: string;
      error?: string;
    } = {
      reportId: record.reportId,
      channelId: record.channelId,
      kind: record.kind,
      status: record.status,
    };
    if (record.runId) payload.runId = record.runId;
    if (record.eventId) payload.eventId = record.eventId;
    if (record.error) payload.error = record.error;
    this.deps.bus.publish("delivery.status", payload, {
      source: "delivery",
      correlationId: input.runId,
    });
  }
}
