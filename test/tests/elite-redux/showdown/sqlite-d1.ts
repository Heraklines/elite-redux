// The slice of D1 the workers use, over node:sqlite, so tests run the real SQL.
import { DatabaseSync } from "node:sqlite";

export class SqliteD1 {
  readonly db = new DatabaseSync(":memory:");
  /** Test seam: awaited before each statement runs; throw to fail it. */
  before: (sql: string) => Promise<void> | void = () => {};

  prepare(sql: string): SqliteD1Statement {
    return new SqliteD1Statement(this, sql, []);
  }

  async batch(statements: SqliteD1Statement[]) {
    // Run the seam first: the transaction itself must not yield to another request.
    for (const statement of statements) {
      await this.before(statement.sql);
    }
    this.db.exec("BEGIN");
    try {
      const results = statements.map(statement => statement.exec());
      this.db.exec("COMMIT");
      return results;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }
}

class SqliteD1Statement {
  private readonly d1: SqliteD1;
  readonly sql: string;
  private readonly args: unknown[];

  constructor(d1: SqliteD1, sql: string, args: unknown[]) {
    this.d1 = d1;
    this.sql = sql;
    this.args = args;
  }

  bind(...args: unknown[]): SqliteD1Statement {
    return new SqliteD1Statement(this.d1, this.sql, args);
  }

  /** `?1`-numbered SQL takes its values by name in node:sqlite. */
  private params(): any[] {
    if (!/\?\d/.test(this.sql)) {
      return this.args as any[];
    }
    const used = new Set(this.sql.match(/\?\d+/g));
    return [Object.fromEntries([...used].map(key => [key, this.args[Number(key.slice(1)) - 1] ?? null]))];
  }

  exec() {
    const result = this.d1.db.prepare(this.sql).run(...this.params());
    return { meta: { changes: Number(result.changes) } };
  }

  async run() {
    await this.d1.before(this.sql);
    return this.exec();
  }

  async first<T>(): Promise<T | null> {
    await this.d1.before(this.sql);
    return (this.d1.db.prepare(this.sql).get(...this.params()) as T) ?? null;
  }

  async all<T>(): Promise<{ results: T[] }> {
    await this.d1.before(this.sql);
    return { results: this.d1.db.prepare(this.sql).all(...this.params()) as T[] };
  }
}
