import type { AgentRunResult } from "../agents/Agent.ts";
import { queriesFromTool, searchResultsFromTool } from "../agents/toolResults.ts";
import type { ReportSource } from "../domain/reports/ReportRepository.ts";
export function collectSources(result: AgentRunResult): ReportSource[] {
  const sources: ReportSource[] = [];
  for (const step of result.steps) {
    for (const invocation of step.invocations) {
      for (const item of searchResultsFromTool(invocation.result, invocation.tool)) {
        sources.push({
          title: item.title,
          url: item.url,
          provider: item.provider,
          ...(item.snippet ? { snippet: item.snippet } : {}),
          ...(item.media ? { media: item.media } : {}),
        });
      }
    }
  }
  return sources;
}
export function collectQueries(result: AgentRunResult): string[] {
  const queries: string[] = [];
  for (const step of result.steps) {
    for (const invocation of step.invocations) {
      queries.push(...queriesFromTool(invocation.args, invocation.result));
    }
  }
  return queries;
}
