import { ConfigurationError } from "../../core/errors.ts";
import type {
  DeliveryChannelSender,
  DeliverySentMessage,
  DeliveryTextInput,
  DeliveryVoiceInput,
} from "../../capabilities/delivery/DeliveryChannel.ts";
import { MatrixClient, normalizeMatrixUserId } from "../messaging/MatrixClient.ts";
import { buildVoiceContent } from "../messaging/MatrixMessagingProvider.ts";
export interface MatrixChannelConfig {
  homeserverUrl?: string;
  roomId?: string;
  dmUserId?: string;
  accessToken?: string;
  username?: string;
  password?: string;
  allowedSenders?: string[];
}
export function matrixChannelConfig(
  config: Record<string, unknown> | undefined,
): MatrixChannelConfig | undefined {
  if (!config) return undefined;
  const str = (key: string): string | undefined =>
    typeof config[key] === "string" && (config[key] as string).trim()
      ? (config[key] as string).trim()
      : undefined;
  const homeserverUrl = str("homeserverUrl");
  if (!homeserverUrl) return undefined;
  let allowedSenders: string[] | undefined;
  if (typeof config.allowedSenders === "string") {
    allowedSenders = config.allowedSenders
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
  } else if (Array.isArray(config.allowedSenders)) {
    allowedSenders = (config.allowedSenders as unknown[]).filter(
      (entry): entry is string => typeof entry === "string" && entry.trim().length > 0,
    );
  }
  return {
    homeserverUrl,
    roomId: str("roomId"),
    dmUserId: str("dmUserId"),
    accessToken: str("accessToken"),
    username: str("username"),
    password: str("password"),
    ...(allowedSenders?.length ? { allowedSenders } : {}),
  };
}
export class MatrixDeliveryChannel implements DeliveryChannelSender {
  readonly name = "matrix";
  private readonly client: MatrixClient;
  private readonly roomId?: string;
  private readonly dmUserId?: string;
  private resolvedRoomId?: string;
  constructor(config: MatrixChannelConfig) {
    this.roomId = config.roomId;
    this.dmUserId = config.dmUserId ? normalizeMatrixUserId(config.dmUserId) : undefined;
    this.client = new MatrixClient({
      homeserverUrl: config.homeserverUrl,
      accessToken: config.accessToken,
      username: config.username,
      password: config.password,
    });
    this.client.assertConfigured(this.roomId);
    if (!this.roomId && !this.dmUserId) {
      throw new ConfigurationError("Matrix channel needs a roomId or a DM user to deliver to");
    }
  }
  async verify(): Promise<string> {
    const detail = await this.client.verify(await this.ensureRoom());
    return this.dmUserId ? `${detail} (DM with ${this.dmUserId})` : detail;
  }
  async sendText(input: DeliveryTextInput): Promise<DeliverySentMessage> {
    const roomId = await this.ensureRoom();
    const eventId = await this.client.sendText(roomId, input.text, input.html);
    return { eventId };
  }
  async sendVoice(input: DeliveryVoiceInput): Promise<DeliverySentMessage> {
    const roomId = await this.ensureRoom();
    const contentUri = await this.client.uploadMedia(input);
    const eventId = await this.client.sendMessage(
      roomId,
      "m.room.message",
      buildVoiceContent(
        {
          kind: "voice",
          audio: input.audio,
          mimeType: input.mimeType,
          filename: input.filename,
          caption: input.caption,
        },
        contentUri,
      ),
    );
    return { eventId };
  }
  private async ensureRoom(): Promise<string> {
    if (this.resolvedRoomId) return this.resolvedRoomId;
    const roomId =
      this.roomId ??
      (this.dmUserId ? await this.client.ensureDirectRoom(this.dmUserId) : undefined);
    if (!roomId) {
      throw new ConfigurationError("Matrix channel needs a roomId or a DM user to deliver to");
    }
    this.resolvedRoomId = roomId;
    return roomId;
  }
}
