export function audioExtension(mimeType: string): string {
  if (mimeType.includes("ogg") || mimeType.includes("opus")) return "ogg";
  if (mimeType.includes("mpeg") || mimeType.includes("mp3")) return "mp3";
  if (mimeType.includes("wav")) return "wav";
  return "bin";
}
export function speechReadyDetail(bytes: number, durationMs?: number): string {
  return `Speech ready (${Math.round(bytes / 1024)} KB${
    durationMs ? `, ${Math.round(durationMs / 1000)}s` : ""
  })`;
}