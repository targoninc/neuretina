import hljs from "highlight.js/lib/core";
import typescript from "highlight.js/lib/languages/typescript";
// Code mode is TypeScript-flavoured JavaScript, and its grammar covers both.
hljs.registerLanguage("typescript", typescript);
export function highlightCode(code: string): string {
  return hljs.highlight(code, { language: "typescript", ignoreIllegals: true }).value;
}