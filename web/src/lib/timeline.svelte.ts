import { readStorage, writeStorage } from "./storage";
export type TimelineOrientation = "horizontal" | "vertical";
const STORAGE_KEY = "reports.timelineOrientation";
function readStoredOrientation(): TimelineOrientation {
  return readStorage(STORAGE_KEY) === "horizontal" ? "horizontal" : "vertical";
}
class TimelinePrefs {
  orientation = $state<TimelineOrientation>(readStoredOrientation());
  setOrientation(orientation: TimelineOrientation): void {
    this.orientation = orientation;
    writeStorage(STORAGE_KEY, orientation);
  }
}
export const timelinePrefs = new TimelinePrefs();
