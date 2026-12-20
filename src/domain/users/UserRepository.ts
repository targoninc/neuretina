import type { SqliteDatabase } from "../../infra/db/SqliteDatabase.ts";
import { all, countRows, get, run } from "../../infra/db/sql.ts";
import { ValidationError } from "../../core/errors.ts";
export interface User {
  id: string;
  displayName?: string;
  createdAt: number;
}
export interface UserStore {
  list(): User[];
  get(id: string): User | undefined;
  ensure(id: string, displayName?: string): User;
  remove(id: string): void;
  count(): number;
}
export const USER_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
export function normalizeUserId(value: string): string {
  const id = value.trim();
  if (!USER_ID_PATTERN.test(id)) {
    throw new ValidationError(
      `User id must be 1-64 characters of letters, digits, ".", "_" or "-" (got "${value}")`,
    );
  }
  return id;
}
interface UserRow {
  id: string;
  display_name: string | null;
  created_at: number;
}
export class UserRepository implements UserStore {
  constructor(private readonly db: SqliteDatabase) {}
  list(): User[] {
    return all<UserRow>(this.db, "SELECT * FROM users ORDER BY created_at ASC, id ASC").map(toUser);
  }
  get(id: string): User | undefined {
    const row = get<UserRow>(this.db, "SELECT * FROM users WHERE id = ?", id);
    return row ? toUser(row) : undefined;
  }
  ensure(id: string, displayName?: string): User {
    const userId = normalizeUserId(id);
    const existing = this.get(userId);
    if (existing) return existing;
    const createdAt = Date.now();
    run(this.db, "INSERT INTO users (id, display_name, created_at) VALUES (?, ?, ?)", userId, displayName ?? null, createdAt);
    return { id: userId, displayName, createdAt };
  }
  remove(id: string): void {
    run(this.db, "DELETE FROM users WHERE id = ?", id);
  }
  count(): number {
    return countRows(this.db, "users");
  }
}
function toUser(row: UserRow): User {
  return {
    id: row.id,
    displayName: row.display_name ?? undefined,
    createdAt: row.created_at,
  };
}
