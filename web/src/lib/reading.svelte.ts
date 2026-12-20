import { readStorage, writeStorage } from "./storage";
export type ReadingSize = "small" | "medium" | "large";
export const READING_SIZES: ReadingSize[] = ["small", "medium", "large"];
const STORAGE_KEY = "reports.readingSize";
const READING_SIZE_CSS: Record<ReadingSize, string> = {
  small: "var(--font-medium)",
  medium: "calc(var(--font-medium) + 2px)",
  large: "calc(var(--font-medium) + 4px)",
};
function readStoredSize(): ReadingSize {
  const stored = readStorage(STORAGE_KEY);
  return stored === "small" || stored === "medium" || stored === "large" ? stored : "medium";
}
class ReadingPrefs {
  size = $state<ReadingSize>(readStoredSize());
  setSize(size: ReadingSize): void {
    this.size = size;
    writeStorage(STORAGE_KEY, size);
  }
  get css(): string {
    return READING_SIZE_CSS[this.size];
  }
}
export const readingPrefs = new ReadingPrefs();
