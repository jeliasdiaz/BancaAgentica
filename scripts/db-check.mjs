// Verifica la base: tablas, RLS, políticas y migraciones aplicadas.
// Uso: npm run db:check  (lee DATABASE_URL_MIGRATIONS de .env.local)
import postgres from "postgres";

try {
  process.loadEnvFile(".env.local");
} catch {
  // En CI o Vercel las variables ya vienen del entorno.
}

const url = process.env.DATABASE_URL_MIGRATIONS;
if (!url || url.includes("[YOUR-PASSWORD]")) {
  console.error("Falta la contraseña en DATABASE_URL_MIGRATIONS (.env.local).");
  process.exit(1);
}

const sql = postgres(url, { max: 1, prepare: false });
try {
  const tables = await sql`
    select c.relname as table, c.relrowsecurity as rls,
           (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname)::int as policies,
           has_table_privilege('anon', c.oid, 'select') as anon_select
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
    order by c.relname`;
  console.table(tables);

  const migrations = await sql`select id, hash, created_at from drizzle.__drizzle_migrations order by id`.catch(
    () => [],
  );
  console.log(`Migraciones aplicadas: ${migrations.length}`);

  const problems = tables.filter((t) => !t.rls || t.policies > 0);
  if (problems.length) {
    console.error("Tablas sin RLS o con políticas:", problems.map((t) => t.table).join(", "));
    process.exitCode = 1;
  } else {
    console.log(`OK: ${tables.length} tablas, todas con RLS y sin políticas.`);
  }
} finally {
  await sql.end();
}
