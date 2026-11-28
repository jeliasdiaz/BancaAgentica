import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

// Supabase pooler en modo transacción (puerto 6543): no admite sentencias preparadas.
function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL (pooler de Supabase en modo transacción, puerto 6543).");
  return postgres(url, { prepare: false, max: 5 });
}

const globalForDb = globalThis as unknown as { sql?: ReturnType<typeof postgres> };
const client = globalForDb.sql ?? createClient();
if (process.env.NODE_ENV !== "production") globalForDb.sql = client;

export const db = drizzle(client, { schema });
export type Db = typeof db;
