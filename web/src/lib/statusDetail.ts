export interface ReportRevision {
  before: string;
  after: string;
}
export interface ToolDetail {
  input?: unknown;
  output?: unknown;
  error?: string;
  reportDiff?: ReportRevision;
}
export function parseToolDetail(detail: string | undefined): ToolDetail | null {
  if (!detail || !detail.trimStart().startsWith("{")) return null;
  try {
    const parsed = JSON.parse(detail) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return null;
    const hasReportDiff = typeof parsed.reportDiff === "object" && parsed.reportDiff !== null;
    if ("input" in parsed || "output" in parsed || "error" in parsed || hasReportDiff) {
      return parsed as ToolDetail;
    }
    return null;
  } catch {
    return null;
  }
}
export function reportRevision(detail: ToolDetail | null): ReportRevision | null {
  const value = detail?.reportDiff;
  if (!value || typeof value !== "object") return null;
  const before = typeof value.before === "string" ? value.before : "";
  const after = typeof value.after === "string" ? value.after : "";
  return before === after ? null : { before, after };
}
export function codeOf(input: unknown): string | null {
  if (!input || typeof input !== "object") return null;
  const code = (input as { code?: unknown }).code;
  return typeof code === "string" ? code : null;
}
export function restOfInput(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object") return {};
  const { code: _code, ...rest } = input as Record<string, unknown>;
  return rest;
}
export function formatStatusValue(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    const text = JSON.stringify(value, null, 2);
    return text === undefined ? String(value) : text;
  } catch {
    return String(value);
  }
}
