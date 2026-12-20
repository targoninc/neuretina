import { ConfigurationError } from "../../core/errors.ts";
import type {
  MessagingProvider,
  OutboundMessage,
  OutboundVoiceMessage,
  SentMessage,
} from "../../capabilities/messaging/MessagingProvider.ts";
import { MatrixClient, type MatrixClientOptions } from "./MatrixClient.ts";
export interface MatrixMessagingOptions extends MatrixClientOptions {
  roomId?: string;
  client?: MatrixClient;
}
export class MatrixMessagingProvider implements MessagingProvider {
  readonly name = "matrix";
  readonly defaultChannel?: string;
  private readonly client: MatrixClient;
  constructor(private readonly options: MatrixMessagingOptions) {
    this.defaultChannel = options.roomId;
    this.client = options.client ?? new MatrixClient(options);
  }
  get configured(): boolean {
    return this.client.configured && Boolean(this.options.roomId);
  }
  async send(message: OutboundMessage): Promise<SentMessage> {
    const roomId = message.channel ?? this.options.roomId;
    this.assertConfigured(roomId);
    if (message.kind === "text") {
      const eventId = await this.client.sendText(roomId!, message.text, message.html);
      return { id: eventId, channel: roomId!, kind: "text" };
    }
    const contentUri = await this.client.uploadMedia(message);
    const content = buildVoiceContent(message, contentUri);
    const eventId = await this.client.sendMessage(roomId!, "m.room.message", content);
    return { id: eventId, channel: roomId!, kind: "voice" };
  }
  async verify(): Promise<string> {
    const roomId = this.options.roomId;
    this.assertConfigured(roomId);
    return this.client.verify(roomId!);
  }
  private assertConfigured(roomId?: string): void {
    if (!this.options.roomId && !roomId) {
      throw new ConfigurationError("Matrix room is not configured. Add the room ID to the delivery channel.");
    }
    this.client.assertConfigured(roomId);
  }
}
export function buildVoiceContent(
  message: OutboundVoiceMessage,
  contentUri: string,
): Record<string, unknown> {
  const info: Record<string, unknown> = {
    mimetype: message.mimeType,
    size: message.audio.byteLength,
  };
  if (message.durationMs !== undefined) info.duration = message.durationMs;
  const content: Record<string, unknown> = {
    msgtype: "m.audio",
    body: message.caption ?? message.filename,
    filename: message.filename,
    url: contentUri,
    info,
    "org.matrix.msc3245.voice": {},
  };
  if (message.durationMs !== undefined) {
    content["org.matrix.msc1767.audio"] = { duration: message.durationMs };
  }
  return content;
}
