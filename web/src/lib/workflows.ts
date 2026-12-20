import iconHistory from "@ktibow/iconset-material-symbols/history";
import iconInfo from "@ktibow/iconset-material-symbols/info";
import { briefingStyleName } from "../../../src/core/briefingStyle.ts";
import type { WorkflowInfo, WorkflowRunDetail, WorkflowRunInfo } from "./api";
import { formatDuration, formatUsd } from "./format";
export const WORKFLOW_TABS = [
  { name: "Details", value: "details", icon: iconInfo },
  { name: "Runs", value: "runs", icon: iconHistory },
];
export function isEditableWorkflow(workflow: WorkflowInfo): boolean {
  return workflow.user === true || workflow.id === "briefing";
}
export function isBriefingReset(workflow: WorkflowInfo): boolean {
  return workflow.id === "briefing" && workflow.user === true;
}
export function workflowQuery(contextFilter: string): { context?: string } {
  return { context: contextFilter === "all" ? undefined : contextFilter };
}
export function assignmentKey(step: string, output: string): string {
  return `${step}/${output}`;
}
export function splitAssignmentKey(key: string): [string, string] {
  const [step = "", output = ""] = key.split("/");
  return [step, output];
}
function serializeSorted(entries: Array<[string, unknown]>): string {
  return JSON.stringify(
    Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b))),
  );
}
export function serializeInputs(inputs: Record<string, unknown>): string {
  return serializeSorted(
    Object.entries(inputs).map(([key, value]) => [
      key,
      Array.isArray(value) ? [...(value as unknown[])].sort() : value,
    ]),
  );
}
export function inputFilled(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "string") return value.trim() !== "";
  return value !== undefined && value !== null;
}
export function serializeAssignments(assignments: Record<string, string[]>): string {
  return serializeSorted(
    Object.entries(assignments)
      .filter(([, channelIds]) => channelIds.length > 0)
      .map(([key, channelIds]) => [key, [...channelIds].sort()]),
  );
}
export function workflowOverline(workflow: WorkflowInfo): string {
  return workflow.user ? "user workflow" : workflow.contextId ?? "default context";
}
export function workflowHeadline(workflow: WorkflowInfo): string {
  return workflow.user ? workflow.title : workflow.id;
}
export function workflowSummary(workflow: WorkflowInfo, channelCount: number): string {
  if (!workflow.user) {
    return `${workflow.description} · triggers ${workflow.triggers.join(", ") || "none"}`;
  }
  const topicIds = workflow.inputValues?.topics;
  const topicCount = Array.isArray(topicIds) ? topicIds.length : 0;
  const style = briefingStyleName(workflow.inputValues?.style);
  return `${style ? `${style} style · ` : ""}${topicCount} topic(s) · ${channelCount} channel(s)`;
}
export function triggerLabel(run: WorkflowRunInfo): string {
  const detail = run.triggerDetail ?? {};
  const origin =
    (typeof detail.jobName === "string" && detail.jobName) ||
    (typeof detail.sender === "string" && detail.sender) ||
    (typeof detail.source === "string" && detail.source) ||
    undefined;
  return origin ? `${run.trigger} · ${origin}` : run.trigger;
}
export function durationLabel(run: WorkflowRunInfo): string {
  if (!run.finishedAt) return "running…";
  return formatDuration(run.finishedAt - run.startedAt);
}
export function costLabel(cost: { totalUsd: number; complete: boolean }): string {
  return formatUsd(cost.totalUsd);
}
export function outputPreview(run: WorkflowRunDetail): string {
  if (run.error) return run.error;
  if (run.output === undefined || run.output === null) return "–";
  const output = run.output as Record<string, unknown>;
  if (typeof output.answer === "string") return output.answer;
  if (typeof output.reportId === "string") return `report ${output.reportId}`;
  if (typeof output.markdown === "string") return `${output.markdown.slice(0, 200)}…`;
  return JSON.stringify(run.output).slice(0, 300);
}
