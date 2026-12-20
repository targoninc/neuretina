import type { TimelineEvent } from "./api";
export interface TimelineGroup {
  key: string;
  position: number;
  events: TimelineEvent[];
}
export interface TimelineGroupingOptions {
  length?: number;
  minGap?: number;
}
export const MIN_MARKER_GAP_PX = 96;
const FALLBACK_LENGTH_PX = 900;
export function eventTime(event: TimelineEvent): number {
  const parsed = Date.parse(`${event.date}T00:00:00`);
  return Number.isNaN(parsed) ? 0 : parsed;
}
export function formatEventWhen(event: TimelineEvent): string {
  const date = new Date(`${event.date}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? event.date
    : date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}
export const MAX_STACKED_LABELS = 2;
export interface TimelineLabelEntry {
  key: string;
  label: string;
  events: TimelineEvent[];
  more?: boolean;
}
export function timelineLabelEntries(group: {
  key: string;
  events: TimelineEvent[];
}): TimelineLabelEntry[] {
  const entries: TimelineLabelEntry[] = group.events
    .slice(0, MAX_STACKED_LABELS)
    .map((event) => ({ key: event.id, label: event.title, events: [event] }));
  const rest = group.events.slice(MAX_STACKED_LABELS);
  if (rest.length > 0) {
    entries.push({
      key: `${group.key}:more`,
      label: `+${rest.length} more…`,
      events: rest,
      more: true,
    });
  }
  return entries;
}
export function timelineLabelLines(group: { events: TimelineEvent[] }): number {
  return Math.min(group.events.length, MAX_STACKED_LABELS + 1);
}
export function sortTimelineEvents(events: TimelineEvent[]): TimelineEvent[] {
  return [...events].sort(
    (a, b) => eventTime(a) - eventTime(b) || a.id.localeCompare(b.id),
  );
}
export function groupTimelineEvents(
  events: TimelineEvent[],
  options: TimelineGroupingOptions = {},
): TimelineGroup[] {
  if (events.length === 0) return [];
  const sorted = sortTimelineEvents(events);
  const domain = timelineDomain(sorted);
  const length = options.length && options.length > 0 ? options.length : FALLBACK_LENGTH_PX;
  const gap = (options.minGap ?? MIN_MARKER_GAP_PX) / length;
  const clusters: Array<{ position: number; count: number; events: TimelineEvent[] }> = [];
  for (const event of sorted) {
    const position = domainPosition(startOfDay(eventTime(event)), domain);
    const current = clusters[clusters.length - 1];
    if (current && position - current.position < gap) {
      current.count += 1;
      current.position += (position - current.position) / current.count;
      current.events.push(event);
    } else {
      clusters.push({ position, count: 1, events: [event] });
    }
  }
  return clusters.map((cluster) => ({
    key: cluster.events.map((event) => event.id).join(":"),
    position: cluster.position,
    events: cluster.events,
  }));
}
export const HORIZONTAL_SLOT_PX = 340;
export const HORIZONTAL_LABEL_PX = 300;
export const HORIZONTAL_EDGE_PX = 40;
const HORIZONTAL_EDGE_END_PX = HORIZONTAL_LABEL_PX + 12;
export function horizontalAxisLength(contentWidth: number): number {
  return Math.max(0, contentWidth - HORIZONTAL_EDGE_PX - HORIZONTAL_EDGE_END_PX);
}
export function horizontalTimelineWidth(markCount: number, viewportWidth: number): number {
  const marks = Math.max(1, markCount);
  return Math.max(
    viewportWidth,
    HORIZONTAL_EDGE_PX +
      HORIZONTAL_EDGE_END_PX +
      (marks - 1) * HORIZONTAL_SLOT_PX,
  );
}
export function horizontalPosition(position: number, contentWidth: number): number {
  const axis = horizontalAxisLength(contentWidth);
  if (contentWidth <= 0 || axis <= 0) return position;
  return (HORIZONTAL_EDGE_PX + position * axis) / contentWidth;
}
export interface TimelineDay {
  key: string;
  events: TimelineEvent[];
}
export function groupTimelineDays(events: TimelineEvent[]): TimelineDay[] {
  const days: TimelineDay[] = [];
  for (const event of sortTimelineEvents(events)) {
    const current = days.at(-1);
    if (current && current.key === event.date) current.events.push(event);
    else days.push({ key: event.date, events: [event] });
  }
  return days;
}
export function formatEventDay(event: TimelineEvent): string {
  return formatDay(eventTime(event));
}
const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_SCALE_MARKS = 12;
export type TimelineScaleUnit = "date" | "week" | "month" | "year";
export interface TimelineScaleMark {
  key: string;
  position: number;
  label: string;
}
export interface TimelineScale {
  unit: TimelineScaleUnit;
  marks: TimelineScaleMark[];
}
interface RawMark {
  time: number;
  label: string;
}
interface TimelineDomain {
  start: number;
  end: number;
}
export function timelineScale(events: TimelineEvent[]): TimelineScale {
  if (events.length === 0) return { unit: "date", marks: [] };
  const domain = timelineDomain(events);
  const candidates: Array<{ unit: TimelineScaleUnit; marks: RawMark[] }> = [
    { unit: "date", marks: dateMarks(domain) },
    { unit: "week", marks: weekMarks(domain) },
    { unit: "month", marks: monthMarks(domain) },
    { unit: "year", marks: yearMarks(domain) },
  ];
  const chosen =
    candidates.find(
      (candidate) => candidate.marks.length > 0 && candidate.marks.length <= MAX_SCALE_MARKS,
    ) ??
    candidates.filter((candidate) => candidate.marks.length > 0).at(-1) ??
    candidates[0]!;
  return {
    unit: chosen.unit,
    marks: chosen.marks.map((mark) => ({
      key: `${chosen.unit}:${mark.time}`,
      position: domainPosition(mark.time, domain),
      label: mark.label,
    })),
  };
}
export function timelineDomain(events: TimelineEvent[]): TimelineDomain {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const event of events) {
    const time = eventTime(event);
    if (time < min) min = time;
    if (time > max) max = time;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { start: 0, end: 0 };
  return { start: startOfDay(min), end: startOfDay(max) };
}
function domainPosition(time: number, domain: TimelineDomain): number {
  const span = domain.end - domain.start;
  if (span <= 0) return 0.5;
  return Math.min(1, Math.max(0, (time - domain.start) / span));
}
function dateMarks(domain: TimelineDomain): RawMark[] {
  const marks: RawMark[] = [];
  const cursor = new Date(domain.start);
  while (cursor.getTime() <= domain.end) {
    marks.push({ time: cursor.getTime(), label: formatDay(cursor.getTime()) });
    cursor.setDate(cursor.getDate() + 1);
  }
  return marks;
}
function weekMarks(domain: TimelineDomain): RawMark[] {
  const marks: RawMark[] = [];
  const cursor = new Date(domain.start);
  cursor.setDate(cursor.getDate() - ((cursor.getDay() + 6) % 7));
  while (cursor.getTime() <= domain.end) {
    if (cursor.getTime() >= domain.start) {
      marks.push({ time: cursor.getTime(), label: `W${isoWeek(cursor)}` });
    }
    cursor.setDate(cursor.getDate() + 7);
  }
  return marks;
}
function monthMarks(domain: TimelineDomain): RawMark[] {
  const marks: RawMark[] = [];
  const withYear = new Date(domain.start).getFullYear() !== new Date(domain.end).getFullYear();
  const cursor = new Date(domain.start);
  cursor.setDate(1);
  while (cursor.getTime() <= domain.end) {
    if (cursor.getTime() >= domain.start) {
      marks.push({ time: cursor.getTime(), label: formatMonth(cursor.getTime(), withYear) });
    }
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return marks;
}
function yearMarks(domain: TimelineDomain): RawMark[] {
  const marks: RawMark[] = [];
  const cursor = new Date(domain.start);
  cursor.setMonth(0, 1);
  while (cursor.getTime() <= domain.end) {
    if (cursor.getTime() >= domain.start) {
      marks.push({ time: cursor.getTime(), label: String(cursor.getFullYear()) });
    }
    cursor.setFullYear(cursor.getFullYear() + 1);
  }
  return marks;
}
export function timelineEventIds(artifact: { metadata: Record<string, unknown> }): string[] {
  const ids = artifact.metadata.eventIds;
  return Array.isArray(ids)
    ? ids.filter((id): id is string => typeof id === "string" && id.length > 0)
    : [];
}
function startOfDay(time: number): number {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}
function formatDay(time: number): string {
  return new Date(time).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
function formatMonth(time: number, withYear: boolean): string {
  const date = new Date(time);
  const label = date.toLocaleDateString(undefined, { month: "short" });
  if (!withYear) return label;
  return `${label} '${String(date.getFullYear() % 100).padStart(2, "0")}`;
}
function isoWeek(date: Date): number {
  const thursday = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  thursday.setDate(thursday.getDate() - ((thursday.getDay() + 6) % 7) + 3);
  const firstThursday = new Date(thursday.getFullYear(), 0, 4);
  firstThursday.setDate(firstThursday.getDate() - ((firstThursday.getDay() + 6) % 7) + 3);
  return 1 + Math.round((thursday.getTime() - firstThursday.getTime()) / (7 * DAY_MS));
}
