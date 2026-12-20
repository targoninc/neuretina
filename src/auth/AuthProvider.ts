import type { AppConfig } from "../config/env.ts";
export interface AuthIdentity {
  subject: string;
  method: string;
  attributes?: Record<string, string>;
}
export interface AuthProvider {
  id: string;
  title: string;
  available(config: AppConfig): boolean;
  authenticate(config: AppConfig, credentials: Record<string, unknown>): AuthIdentity | null;
}
export interface AuthMethodInfo {
  id: string;
  title: string;
}
