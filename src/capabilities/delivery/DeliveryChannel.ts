export interface DeliverySentMessage {
  eventId: string;
}
export interface DeliveryTextInput {
  text: string;
  html?: string;
}
export interface DeliveryVoiceInput {
  audio: Uint8Array;
  mimeType: string;
  filename: string;
  caption: string;
  text: string;
}
export interface DeliveryChannelSender {
  verify(): Promise<string>;
  sendText(input: DeliveryTextInput): Promise<DeliverySentMessage>;
  sendVoice(input: DeliveryVoiceInput): Promise<DeliverySentMessage>;
}
