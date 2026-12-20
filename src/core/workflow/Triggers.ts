import type { Logger } from "../logger.ts";
import type { TriggerKind, WorkflowRun } from "../../domain/runs/WorkflowRunRepository.ts";
import { errorMessage } from "../errors.ts";
import type { WorkflowRegistry } from "./Workflow.ts";
import type { WorkflowRunner } from "./WorkflowRunner.ts";
export interface DispatchOptions {
  contextId?: string;
  input?: Record<string, unknown>;
  detail: Record<string, unknown>;
  runId?: string;
}
export class TriggerDispatcher {
  constructor(
    private readonly deps: {
      workflows: WorkflowRegistry;
      runner: WorkflowRunner;
      logger: Logger;
    },
  ) {}
  bindings(kind: TriggerKind, detail: Record<string, unknown>): string[] {
    return this.deps.workflows
      .definitions()
      .filter(({ workflow }) =>
        workflow.definition.triggers.some(
          (binding) => binding.kind === kind && (!binding.when || binding.when(detail)),
        ),
      )
      .map(({ workflow }) => workflow.definition.id);
  }
  async dispatch(kind: TriggerKind, options: DispatchOptions): Promise<WorkflowRun[]> {
    const runs: WorkflowRun[] = [];
    for (const workflowId of this.bindings(kind, options.detail)) {
      try {
        runs.push(
          await this.deps.runner.start({
            workflow: workflowId,
            contextId: options.contextId,
            trigger: kind,
            input: options.input,
            detail: options.detail,
            runId: options.runId,
          }),
        );
      } catch (error) {
        this.deps.logger.warn("triggered workflow failed", {
          workflow: workflowId,
          trigger: kind,
          error: errorMessage(error),
        });
      }
    }
    return runs;
  }
}