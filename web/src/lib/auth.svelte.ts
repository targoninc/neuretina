import { onUnauthorized } from "./authGate";
export interface AuthMethodInfo {
  id: string;
  title: string;
}
export interface AuthStatusInfo {
  required: boolean;
  authenticated: boolean;
  subject?: string;
  method?: string;
  methods: AuthMethodInfo[];
}
class AuthState {
  status = $state<AuthStatusInfo | null>(null);
  loading = $state(true);
  error = $state<string | null>(null);
  get locked(): boolean {
    return this.status?.required === true && !this.status.authenticated;
  }
  get enabled(): boolean {
    return this.status?.required === true;
  }
  async load(): Promise<void> {
    this.loading = true;
    try {
      const response = await fetch("/api/auth/status");
      this.status = (await response.json()) as AuthStatusInfo;
      this.error = null;
    } catch {
      // Backend unreachable: render the app, its health pill shows offline.
      this.status = { required: false, authenticated: true, methods: [] };
    } finally {
      this.loading = false;
    }
  }
  async login(method: string, password: string): Promise<boolean> {
    this.error = null;
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method, password }),
      });
      if (!response.ok) {
        this.error =
          response.status === 429
            ? "Too many attempts. Wait a moment and try again."
            : "Wrong password.";
        return false;
      }
      const body = (await response.json().catch(() => ({}))) as { subject?: string };
      const status = this.status;
      this.status = status
        ? { ...status, authenticated: true, method, subject: body.subject }
        : { required: true, authenticated: true, method, subject: body.subject, methods: [] };
      return true;
    } catch {
      this.error = "Could not reach the server.";
      return false;
    }
  }
  async logout(): Promise<void> {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Even a failed call should return to the login screen.
    }
    await this.load();
  }
  markLocked(): void {
    this.status = {
      required: true,
      authenticated: false,
      methods: this.status?.methods ?? [],
    };
  }
}
export const authState = new AuthState();
onUnauthorized(() => authState.markLocked());
