// Applies drizzle/0003 directly (both statements are IF NOT EXISTS, safe to repeat) and prints the
// migrations the database has recorded. Written when db:migrate was failing in production because
// 0002 tried to create a column that already existed; with 0002 repeatable, db:migrate is enough.
// Usage: npm run db:ensure  (reads DATABASE_URL_MIGRATIONS from the environment or .env.local)
import { readFileSync } from "node:fs";
import postgres from "postgres";

try {
  process.loadEnvFile(".env.local");
} catch {
  // Without .env.local the variable comes from the environment.
}
const url = process.env.DATABASE_URL_MIGRATIONS;
if (!url || url.includes("[YOUR-PASSWORD]")) {
  console.error("Falta DATABASE_URL_MIGRATIONS (pooler de Supabase, puerto 5432) con la contraseña real.");
  process.exit(1);
}

const sql = postgres(url, { max: 1, prepare: false });
try {
  const rows = await sql`select id, created_at from drizzle.__drizzle_migrations order by id`;
  for (const r of rows) console.log(`Migración registrada ${r.id}: ${new Date(Number(r.created_at)).toISOString()}`);

  const statements = readFileSync("drizzle/0003_ensure_fixed_expenses_seq.sql", "utf8")
    .split("--> statement-breakpoint")
    .map((s) => s.replace(/^\s*--.*$/gm, "").trim())
    .filter(Boolean);
  for (const statement of statements) {
    await sql.unsafe(statement);
    console.log(`OK: ${statement.slice(0, 90)}`);
  }

  const [{ n }] = await sql`
    select count(*)::int as n from information_schema.columns
    where table_schema = 'public' and table_name = 'operations' and column_name = 'seq'`;
  console.log(n ? "Listo: operations.seq existe." : "operations.seq sigue sin existir.");
  if (!n) process.exitCode = 1;
} finally {
  await sql.end();
}
