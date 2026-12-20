import type { SqliteDatabase } from "../../infra/db/SqliteDatabase.ts";
import { get, run } from "../../infra/db/sql.ts";
export interface ReportShareStore {
  tokenFor(reportId: string): string;
  reportIdFor(token: string): string | null;
  remove(reportId: string): void;
}
interface ShareRow {
  token: string;
  report_id: string;
}
export class ReportShareRepository implements ReportShareStore {
  constructor(private readonly db: SqliteDatabase) {}
  tokenFor(reportId: string): string {
    const existing = get<ShareRow>(
      this.db,
      "SELECT token, report_id FROM report_shares WHERE report_id = ?",
      reportId,
    );
    if (existing) return existing.token;
    const token = generateShareToken();
    run(
      this.db,
      "INSERT INTO report_shares (token, report_id, created_at) VALUES (?, ?, ?)",
      token,
      reportId,
      Date.now(),
    );
    return token;
  }
  reportIdFor(token: string): string | null {
    return (
      get<ShareRow>(this.db, "SELECT token, report_id FROM report_shares WHERE token = ?", token)
        ?.report_id ?? null
    );
  }
  remove(reportId: string): void {
    run(this.db, "DELETE FROM report_shares WHERE report_id = ?", reportId);
  }
}
export function generateShareToken(): string {
  return crypto.randomUUID().replace(/-/g, "");
}
