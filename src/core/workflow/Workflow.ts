import type { Logger } from "../logger.ts";
import type { EventBus } from "../events/EventBus.ts";
import type { StatusHub } from "../status/StatusHub.ts";
import type { CostTracker } from "../cost/CostTracker.ts";
import type { TriggerKind, WorkflowRun } from "../../domain/runs/WorkflowRunRepository.ts";
import { NotFoundError } from "../errors.ts";
import { describeWorkflow, type WorkflowDefinition, type WorkflowInfo } from "./definition.ts";
import { portType } from "./ports.ts";
export interface WorkflowContext {
  correlationId: string;
  bus: EventBus;
  logger: Logger;
  statuses: StatusHub;
  cost?: CostTracker;
  signal?: AbortSignal;
  checkpoint?: (data: unknown) => void;
  resume?: unknown;
}
export interface TriggerInfo {
  kind: TriggerKind;
  detail: Record<string, unknown>;
}
export interface WorkflowRunContext extends WorkflowContext {
  contextId?: string;
  run?: WorkflowRun;
  trigger?: TriggerInfo;
}
export interface Workflow<TInput = unknown, TOutput = unknown> {
  readonly definition: WorkflowDefinition;
  run(input: TInput, context: WorkflowRunContext): Promise<TOutput>;
}
export class WorkflowRegistry {
  private readonly workflows = new Map<string, Workflow>();
  constructor(
    private readonly deps: { bus: EventBus; logger: Logger; statuses: StatusHub },
  ) {}
  register<TInput, TOutput>(workflow: Workflow<TInput, TOutput>): void {
    this.workflows.set(workflow.definition.id, workflow as Workflow);
    this.warnDefinitionProblems(workflow.definition);
  }
  private warnDefinitionProblems(definition: WorkflowDefinition): void {
    const position = new Map(definition.steps.map((step, index) => [step.id, index]));
    for (const [index, step] of definition.steps.entries()) {
      for (const port of [...step.inputs, ...step.outputs]) {
        if (portType(port.kind)) continue;
        this.deps.logger.warn("unknown port type", {
          workflow: definition.id,
          step: step.id,
          kind: port.kind,
        });
      }
      for (const id of step.after ?? []) {
        const at = position.get(id);
        if (at !== undefined && at < index) continue;
        this.deps.logger.warn("step dependency is unknown or not earlier", {
          workflow: definition.id,
          step: step.id,
          after: id,
        });
      }
    }
  }
  unregister(id: string): void {
    this.workflows.delete(id);
  }
  get(id: string): Workflow {
    const workflow = this.workflows.get(id);
    if (!workflow) throw new NotFoundError(`Workflow "${id}" is not registered`);
    return workflow;
  }
  definitions(): Array<{ workflow: Workflow; triggers: TriggerKind[] }> {
    return [...this.workflows.values()].map((workflow) => ({
      workflow,
      triggers: workflow.definition.triggers.map((binding) => binding.kind),
    }));
  }
  list(): WorkflowInfo[] {
    return [...this.workflows.values()].map((workflow) => describeWorkflow(workflow.definition));
  }
}