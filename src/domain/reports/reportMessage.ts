import { hostnameOf } from "../../providers/search/searchSupport.ts";
import { trimTrailingSlash } from "../../core/text.ts";
import type { Report, ReportSource, ReportStore } from "./ReportRepository.ts";
export interface ReportMessageOptions {
  maxSources?: number;
  appUrl?: string;
  reportId?: string;
  shareToken?: string;
}
export function buildReportMessage(
  markdown: string,
  sources: ReportSource[],
  options: ReportMessageOptions = {},
): string {
  const body = linkCitations(markdown, sources);
  const highlights = selectHighlightSources(sources, options.maxSources ?? 6);
  const lines: string[] = [];
  if (highlights.length > 0) {
    lines.push(
      "",
      "**Sources**",
      ...highlights.map(
        (source, index) => `${index + 1}. [${sanitizeTitle(source.title)}](${source.url})`,
      ),
    );
  }
  const link = reportLink(options);
  if (link) lines.push("", link);
  if (lines.length === 0) return body;
  return `${body.trimEnd()}\n${lines.join("\n")}`;
}
export function storedReportMessage(
  reports: ReportStore,
  appUrl: string | undefined,
  report: Report,
): string {
  return buildReportMessage(report.markdown, report.sources, {
    appUrl,
    reportId: report.id,
    shareToken: reports.shareToken(report.id),
  });
}
function reportLink(options: ReportMessageOptions): string | undefined {
  if (!options.appUrl || !options.reportId || !options.shareToken) return undefined;
  const base = trimTrailingSlash(options.appUrl);
  const url = `${base}/reports/${encodeURIComponent(options.reportId)}?token=${encodeURIComponent(
    options.shareToken,
  )}`;
  return `[View this Report on Neuretina](${url})`;
}
function linkCitations(markdown: string, sources: ReportSource[]): string {
  return markdown.replace(/\[(\d+)\]/g, (match, digits: string) => {
    const source = sources[Number(digits) - 1];
    if (!source) return match;
    return `[${digits}](${source.url})`;
  });
}
export function selectHighlightSources(sources: ReportSource[], max: number): ReportSource[] {
  const seenHosts = new Set<string>();
  const picked: ReportSource[] = [];
  for (const source of sources) {
    const host = hostnameOf(source.url);
    if (seenHosts.has(host)) continue;
    seenHosts.add(host);
    picked.push(source);
    if (picked.length >= max) break;
  }
  return picked;
}
function sanitizeTitle(title: string): string {
  return title.replace(/\[/g, "(").replace(/\]/g, ")");
}
