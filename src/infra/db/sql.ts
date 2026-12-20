import type { SQLQueryBindings } from "bun:sqlite";
import type { SqliteDatabase } from "./SqliteDatabase.ts";
export function all<T>(db: SqliteDatabase, sql: string, ...params: SQLQueryBindings[]): T[] {
  return db.raw.query<T, SQLQueryBindings[]>(sql).all(...params);
}
export function get<T>(db: SqliteDatabase, sql: string, ...params: SQLQueryBindings[]): T | null {
  return db.raw.query<T, SQLQueryBindings[]>(sql).get(...params) ?? null;
}
export function run(
  db: SqliteDatabase,
  sql: string,
  ...params: SQLQueryBindings[]
): { changes: number; lastInsertRowid: number | bigint } {
  return db.raw.query<unknown, SQLQueryBindings[]>(sql).run(...params);
}
export function countRows(db: SqliteDatabase, table: string): number {
  return get<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${table}`)?.n ?? 0;
}
export function placeholders(count: number): string {
  return Array.from({ length: count }, () => "?").join(", ");
}
export class Where {
  private readonly conditions: string[] = [];
  readonly params: SQLQueryBindings[] = [];
  eq(column: string, value: SQLQueryBindings | undefined): this {
    if (value === undefined || value === null || value === "") return this;
    this.conditions.push(`${column} = ?`);
    this.params.push(value);
    return this;
  }
  in(column: string, values: SQLQueryBindings[] | undefined): this {
    if (!values || values.length === 0) return this;
    this.conditions.push(`${column} IN (${placeholders(values.length)})`);
    this.params.push(...values);
    return this;
  }
  raw(condition: string, ...params: SQLQueryBindings[]): this {
    this.conditions.push(condition);
    this.params.push(...params);
    return this;
  }
  get sql(): string {
    return this.conditions.length > 0 ? ` WHERE ${this.conditions.join(" AND ")}` : "";
  }
}