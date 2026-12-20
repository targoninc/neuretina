export function optionalText(value: string | undefined): string | undefined {
  return value && value.trim() ? value : undefined;
}
export function numberOr(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
export function boolOr(value: string | undefined, fallback: boolean): boolean {
  if (!value) return fallback;
  return !["false", "0", "no", "off"].includes(value.trim().toLowerCase());
}
export function domainList(value: string | undefined, fallback: string[]): string[] {
  if (value === undefined) return [...fallback];
  const trimmed = value.trim().toLowerCase();
  if (["off", "none", "false", "0"].includes(trimmed)) return [];
  return value
    .split(",")
    .map((domain) => domain.trim())
    .filter(Boolean)
    .slice(0, 20);
}