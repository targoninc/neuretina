import { wordCount } from "../../core/text.ts";
export const GENERIC_SECTION_HEADING =
  /^#{2,6}\s+(?:implications?|context|background|analysis|takeaways?|outlook|what (?:it|this) means|why it matters)\s*$/im;
export function hasGenericSection(markdown: string): boolean {
  return GENERIC_SECTION_HEADING.test(markdown);
}
export function stripGenericSections(markdown: string): string {
  const kept: string[] = [];
  let skipLevel: number | undefined;
  for (const line of markdown.split("\n")) {
    const heading = /^(#{1,6})\s+/.exec(line);
    if (heading) {
      const level = heading[1]!.length;
      if (skipLevel !== undefined && level <= skipLevel) skipLevel = undefined;
      if (GENERIC_SECTION_HEADING.test(line)) {
        skipLevel = level;
        continue;
      }
    }
    if (skipLevel === undefined) kept.push(line);
  }
  return kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
export interface RevisionLimits {
  minWordsRatio?: number;
  maxWordsRatio?: number;
  maxExtraWords?: number;
  maxWords?: number;
}
export function isAcceptableRevision(
  original: string,
  revised: string,
  sourceCount: number,
  limits: RevisionLimits = {},
): boolean {
  const revisedWords = wordCount(revised);
  const originalWords = wordCount(original);
  const minWordsRatio = limits.minWordsRatio ?? 0.5;
  const maxWordsRatio = limits.maxWordsRatio ?? 1.5;
  const maxExtraWords = limits.maxExtraWords ?? 20;
  const maxWords = limits.maxWords ?? Math.ceil(originalWords * maxWordsRatio) + maxExtraWords;
  if (revisedWords < Math.max(5, Math.ceil(originalWords * minWordsRatio))) return false;
  if (revisedWords > maxWords) return false;
  for (const match of revised.matchAll(/\[(\d+)\]/g)) {
    const number = Number(match[1]);
    if (number < 1 || number > sourceCount) return false;
  }
  return true;
}
