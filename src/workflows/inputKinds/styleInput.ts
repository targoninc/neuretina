import { BRIEFING_STYLE_MAX_LENGTH } from "../../core/briefingStyle.ts";
import { ValidationError } from "../../core/errors.ts";
import { stringField } from "../../core/records.ts";
import type { WorkflowInputKind } from "../../core/workflow/inputs.ts";
export function createStyleInputKind(): WorkflowInputKind<string | undefined, string | undefined> {
  return {
    id: "style",
    title: "Style",
    context: true,
    parse(value, spec, _deps, { requireFilled }) {
      const style = normalize(value);
      if (style === undefined && requireFilled && spec.required) {
        throw new ValidationError(`"${spec.id}" must describe a style`);
      }
      return style;
    },
    resolve(value) {
      // A run resolves whatever was stored; validation happened on save.
      return stringField({ value }, "value");
    },
  };
}
function normalize(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new ValidationError("A briefing style must be a string");
  const style = stringField({ value }, "value");
  if (!style) return undefined;
  if (style.length > BRIEFING_STYLE_MAX_LENGTH) {
    throw new ValidationError(
      `A briefing style must be at most ${BRIEFING_STYLE_MAX_LENGTH} characters`,
    );
  }
  return style;
}
