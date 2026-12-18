import {
  createClient,
  type Client,
  type InStatement,
  type InValue,
  type ResultSet,
  type Row,
} from "@libsql/client";
import { getTursoConfig } from "./env";
import { MIGRATIONS } from "./schema";

let cachedClient: Client | null = null;
let cachedClientKey = "";
let migrationsPromise: Promise<void> | null = null;

/** Client libSQL unique par instance serverless (Turso en production, file: en local). */
export function getClient(): Client {
  const { url, authToken } = getTursoConfig();
  const key = `${url}|${authToken ?? ""}`;
  if (!cachedClient || cachedClientKey !== key) {
    cachedClient = createClient(authToken ? { url, authToken } : { url });
    cachedClientKey = key;
    migrationsPromise = null;
  }
  return cachedClient;
}

export function rowsToObjects<T>(result: ResultSet): T[] {
  return result.rows.map((row: Row) => {
    const obj: Record<string, unknown> = {};
    result.columns.forEach((column, index) => {
      obj[column] = row[index];
    });
    return obj as T;
  });
}

/**
 * Applique automatiquement les migrations non appliquées.
 * Le suivi est stocké dans la table schema_migrations (idempotent).
 */
export async function ensureSchema(): Promise<void> {
  if (!migrationsPromise) {
    migrationsPromise = runMigrations().catch((error) => {
      migrationsPromise = null;
      throw error;
    });
  }
  return migrationsPromise;
}

async function runMigrations(): Promise<void> {
  const client = getClient();
  await client.execute({
    sql: `CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    )`,
    args: [],
  });
  const applied = await client.execute({ sql: "SELECT id FROM schema_migrations", args: [] });
  const appliedIds = new Set(rowsToObjects<{ id: string }>(applied).map((row) => row.id));

  for (const migration of MIGRATIONS) {
    if (appliedIds.has(migration.id)) continue;
    const statements: InStatement[] = migration.statements.map((sql) => ({ sql }));
    statements.push({
      sql: "INSERT OR IGNORE INTO schema_migrations (id, applied_at) VALUES (?, ?)",
      args: [migration.id, new Date().toISOString()],
    });
    await client.batch(statements, "write");
  }
}

export async function dbAll<T>(sql: string, args: InValue[] = []): Promise<T[]> {
  await ensureSchema();
  const result = await getClient().execute({ sql, args });
  return rowsToObjects<T>(result);
}

export async function dbGet<T>(sql: string, args: InValue[] = []): Promise<T | null> {
  const rows = await dbAll<T>(sql, args);
  return rows[0] ?? null;
}

export async function dbRun(sql: string, args: InValue[] = []): Promise<ResultSet> {
  await ensureSchema();
  return getClient().execute({ sql, args });
}

export async function dbBatch(
  statements: Array<{ sql: string; args?: InValue[] }>,
  mode: "read" | "write" | "deferred" = "write",
): Promise<ResultSet[]> {
  await ensureSchema();
  return getClient().batch(statements, mode);
}
