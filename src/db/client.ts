import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

// Supabase pooler en modo transacción (puerto 6543): no admite sentencias preparadas.
// La conexión se crea al primer uso: con SERVICES=fake (o en el build) no hace falta DATABASE_URL.
function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL (pooler de Supabase en modo transacción, puerto 6543).");
  return postgres(url, { prepare: false, max: 5 });
}

function createDb() {
  return drizzle(createClient(), { schema });
}

export type Db = ReturnType<typeof createDb>;

// Una sola conexión por proceso (sobrevive a las recargas en desarrollo).
const globalForDb = globalThis as unknown as { bancaDb?: Db };

export function getDb(): Db {
  globalForDb.bancaDb ??= createDb();
  return globalForDb.bancaDb;
}
