import { snackbar } from "m3-svelte";
export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
export function reportError(error: unknown): void {
  snackbar(errorText(error), undefined, true);
}
export function reportSuccess(message: string): void {
  snackbar(message, undefined, true);
}
export async function runAction<T>(
  setBusy: (busy: boolean) => void,
  action: () => Promise<T>,
  success?: string | ((result: T) => string),
): Promise<T | undefined> {
  setBusy(true);
  try {
    const result = await action();
    if (success) {
      reportSuccess(typeof success === "function" ? success(result) : success);
    }
    return result;
  } catch (error) {
    reportError(error);
    return undefined;
  } finally {
    setBusy(false);
  }
}
export function runSafe<T>(
  action: () => Promise<T>,
  success?: string | ((result: T) => string),
): Promise<T | undefined> {
  return runAction(() => {}, action, success);
}
