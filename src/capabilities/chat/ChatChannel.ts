export interface ChatCommand {
  channel: string;
  sender: string;
  command: string;
  args: string;
  raw: string;
}
export interface ChatCommandSource {
  readonly name: string;
  start(): Promise<void>;
  stop(): void;
}
