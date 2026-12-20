import type { Tool, ToolContext } from "../Tool.ts";
export interface CodeModeJob {
  code: string;
  tools: Map<string, Tool>;
  context: ToolContext;
  maxToolCalls: number;
}
export interface CodeModeToolCall {
  tool: string;
  args: Record<string, unknown>;
  result?: unknown;
  error?: string;
  durationMs: number;
}
export interface CodeModeOutcome {
  result: unknown;
  logs: string[];
  toolCalls: CodeModeToolCall[];
}
export interface CodeModeExecutor {
  run(job: CodeModeJob): Promise<CodeModeOutcome>;
}