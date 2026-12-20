import type { StatusEntry } from "./statusTypes";
export interface OrderedStatusEntry extends StatusEntry {
  depth: number;
  children: OrderedStatusEntry[];
}
export function orderStatusEntries(entries: StatusEntry[]): OrderedStatusEntry[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const childMap = new Map<string, StatusEntry[]>();
  const roots: StatusEntry[] = [];
  for (const entry of entries) {
    const parent = entry.parentId ? byId.get(entry.parentId) : undefined;
    if (!parent || parent.id === entry.id) {
      roots.push(entry);
      continue;
    }
    const siblings = childMap.get(parent.id) ?? [];
    siblings.push(entry);
    childMap.set(parent.id, siblings);
  }
  const build = (entry: StatusEntry, depth: number): OrderedStatusEntry => ({
    ...entry,
    depth,
    children: chronological(childMap.get(entry.id) ?? []).map((child) => build(child, depth + 1)),
  });
  return chronological(roots).map((root) => build(root, 0));
}
export function flattenStatusEntries(entries: OrderedStatusEntry[]): OrderedStatusEntry[] {
  return entries.flatMap((entry) => [entry, ...flattenStatusEntries(entry.children)]);
}
function chronological(entries: StatusEntry[]): StatusEntry[] {
  return [...entries].sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id));
}
