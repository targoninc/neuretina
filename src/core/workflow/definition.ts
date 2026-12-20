import type { TriggerKind } from "../../domain/runs/WorkflowRunRepository.ts";
import type { DeliveryMessage } from "../../delivery/DeliveryService.ts";
import { derivesFrom } from "./ports.ts";
import type { WorkflowRunContext } from "./Workflow.ts";
export interface WorkflowTriggerBinding {
  kind: TriggerKind;
  when?: (detail: Record<string, unknown>) => boolean;
}
export interface WorkflowInputSpec {
  id: string;
  kind: string;
  title: string;
  required: boolean;
  multiple: boolean;
}
export interface StepInputSpec {
  kind: string;
  title: string;
  description?: string;
  required: boolean;
}
export type OutputRenderer = (value: unknown) => DeliveryMessage | undefined;
export interface StepOutputSpec {
  kind: string;
  title: string;
  description?: string;
  guaranteed: boolean;
  deliver?: OutputRenderer;
}
export interface StepResult {
  outputs?: Record<string, unknown>;
  halt?: unknown;
  fallback?: DeliveryMessage;
}
export interface StepContext {
  inputs: Record<string, unknown>;
  options: Record<string, unknown>;
  outputs: ReadonlyMap<string, Record<string, unknown>>;
  run: WorkflowRunContext;
}
export type StepHandler = (context: StepContext) => Promise<StepResult | void>;
export interface StepDefinition {
  id: string;
  type: string;
  title: string;
  description?: string;
  after?: string[];
  inputs: StepInputSpec[];
  outputs: StepOutputSpec[];
  run: StepHandler;
}
export interface WorkflowDefinition {
  id: string;
  title: string;
  description: string;
  contextId?: string;
  triggers: WorkflowTriggerBinding[];
  inputs: WorkflowInputSpec[];
  steps: StepDefinition[];
}
export interface StepOutputInfo {
  kind: string;
  title: string;
  description?: string;
  guaranteed: boolean;
  deliverable: boolean;
}
export interface WorkflowStepInfo {
  id: string;
  type: string;
  title: string;
  description?: string;
  inputs: StepInputSpec[];
  outputs: StepOutputInfo[];
}
export interface WorkflowInfo {
  id: string;
  title: string;
  description: string;
  contextId?: string;
  triggers: TriggerKind[];
  inputs: WorkflowInputSpec[];
  steps: WorkflowStepInfo[];
}
export interface DeliveryTargetSpec {
  step: string;
  output: string;
  title: string;
}
export function describeWorkflow(definition: WorkflowDefinition): WorkflowInfo {
  return {
    id: definition.id,
    title: definition.title,
    description: definition.description,
    ...(definition.contextId ? { contextId: definition.contextId } : {}),
    triggers: definition.triggers.map((binding) => binding.kind),
    inputs: definition.inputs,
    steps: definition.steps.map(describeStep),
  };
}
export function describeStep(step: StepDefinition): WorkflowStepInfo {
  return {
    id: step.id,
    type: step.type,
    title: step.title,
    ...(step.description ? { description: step.description } : {}),
    inputs: step.inputs,
    outputs: step.outputs.map((output) => ({
      kind: output.kind,
      title: output.title,
      ...(output.description ? { description: output.description } : {}),
      guaranteed: output.guaranteed,
      deliverable: output.deliver !== undefined,
    })),
  };
}
export function findStep(
  definition: WorkflowDefinition,
  stepId: string,
): StepDefinition | undefined {
  return definition.steps.find((step) => step.id === stepId);
}
export function findStepOutput(
  definition: WorkflowDefinition,
  stepId: string,
  kind: string,
): StepOutputSpec | undefined {
  return findStep(definition, stepId)?.outputs.find((output) => output.kind === kind);
}
export function isDeliveryTarget(
  definition: WorkflowDefinition,
  stepId: string,
  kind: string,
): boolean {
  return findStepOutput(definition, stepId, kind)?.deliver !== undefined;
}
export function deliveryTargets(definition: WorkflowDefinition): DeliveryTargetSpec[] {
  const targets: DeliveryTargetSpec[] = [];
  for (const step of definition.steps) {
    for (const output of step.outputs) {
      if (output.deliver === undefined) continue;
      targets.push({ step: step.id, output: output.kind, title: output.title });
    }
  }
  return targets;
}
export function latestOutput(
  outputs: ReadonlyMap<string, Record<string, unknown>>,
  primitive: string,
): { step: string; kind: string; value: unknown } | undefined {
  let found: { step: string; kind: string; value: unknown } | undefined;
  for (const [step, stepOutputs] of outputs) {
    for (const [kind, value] of Object.entries(stepOutputs)) {
      if (derivesFrom(kind, primitive)) found = { step, kind, value };
    }
  }
  return found;
}
export function deliveryTargetForKind(
  definition: WorkflowDefinition | undefined,
  kind: string,
): DeliveryTargetSpec | undefined {
  if (!definition) return undefined;
  return deliveryTargets(definition).find((target) => target.output === kind);
}
