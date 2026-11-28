import { defineConfig } from "drizzle-kit";

try {
  process.loadEnvFile(".env.local");
} catch {
  // En CI o Vercel las variables ya vienen del entorno.
}

// Las migraciones van por la conexión de sesión (puerto 5432 del pooler) o la directa.
// La app usa DATABASE_URL (pooler en modo transacción, puerto 6543).
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL_MIGRATIONS ?? "",
  },
  strict: true,
  verbose: true,
});
