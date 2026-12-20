import type { DomainEvent } from "./api";
export function matchesPatterns(patterns: string[], topic: string): boolean {
  return patterns.some((pattern) =>
    pattern.endsWith(".") ? topic.startsWith(pattern) : topic === pattern,
  );
}
export interface EventScan {
  seenSeq: number;
  matched: boolean;
}
export function scanNewEvents(
  events: DomainEvent[],
  patterns: string[],
  sinceSeq: number,
): EventScan {
  let seenSeq = sinceSeq;
  let matched = false;
  for (const event of events) {
    if (event.seq <= seenSeq) continue;
    seenSeq = event.seq;
    if (!matched && matchesPatterns(patterns, event.topic)) matched = true;
  }
  return { seenSeq, matched };
}
