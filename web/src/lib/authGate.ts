type UnauthorizedHandler = () => void;
let handler: UnauthorizedHandler | null = null;
export function onUnauthorized(callback: UnauthorizedHandler): void {
  handler = callback;
}
export function notifyUnauthorized(): void {
  handler?.();
}
