import { commands } from "./commands";
import type { AppConfigInfo } from "./api";
export class ConfigStore {
  value = $state<AppConfigInfo | null>(null);
  async load(): Promise<void> {
    try {
      this.value = await commands.config();
    } catch {
      this.value = null;
    }
  }
}
export const configState = new ConfigStore();
