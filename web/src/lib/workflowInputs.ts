import type { Component } from "svelte";
import type { Topic, WorkflowInputInfo } from "./api";
import WorkflowInputLanguage from "../components/WorkflowInputLanguage.svelte";
import WorkflowInputStyle from "../components/WorkflowInputStyle.svelte";
import WorkflowInputTopics from "../components/WorkflowInputTopics.svelte";
export interface WorkflowInputEditorProps {
  spec: WorkflowInputInfo;
  topics: Topic[];
  value: unknown;
  disabled?: boolean;
  capped?: boolean;
  onchange: (value: unknown) => void;
}
export const WORKFLOW_INPUT_EDITORS: Record<string, Component<WorkflowInputEditorProps>> = {
  topics: WorkflowInputTopics,
  language: WorkflowInputLanguage,
  style: WorkflowInputStyle,
};
