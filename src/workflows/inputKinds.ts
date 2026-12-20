import { WorkflowInputRegistry } from "../core/workflow/inputs.ts";
import { createLanguageInputKind } from "./inputKinds/languageInput.ts";
import { createStyleInputKind } from "./inputKinds/styleInput.ts";
import { createTopicsInputKind } from "./inputKinds/topicsInput.ts";
export function createWorkflowInputs(): WorkflowInputRegistry {
  const inputs = new WorkflowInputRegistry();
  inputs.register(createTopicsInputKind());
  inputs.register(createLanguageInputKind());
  inputs.register(createStyleInputKind());
  return inputs;
}
