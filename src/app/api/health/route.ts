import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { getServices } from "@/services";

// GET /api/health: which services mode this deploy runs and whether it can read the demo account.
// In db mode it also says which Supabase project DATABASE_URL points to (the project ref, never the
// password), how many migrations that database has, whether the latest column exists, and the
// Postgres message behind a failure. So "is production on the right database?" is read, not guessed.
// Those diagnostic details (project ref and Postgres messages) are only returned to a caller that sends
// `Authorization: Bearer <CRON_SECRET>`; the public answer keeps the mode, commit and status.

/** The project ref from the pooler user ("postgres.<ref>") or the direct host ("db.<ref>.supabase.co"). */
function projectRef(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const fromUser = decodeURIComponent(u.username).match(/^postgres\.([a-z0-9]+)$/)?.[1];
    const fromHost = u.hostname.match(/^db\.([a-z0-9]+)\.supabase\.co$/)?.[1];
    return fromUser ?? fromHost ?? `(${u.hostname})`;
  } catch {
    return "(DATABASE_URL no es una URL válida)";
  }
}

/** The innermost message (Drizzle wraps the Postgres error in `cause`), without connection strings. */
function messageOf(error: unknown): string {
  let e: unknown = error;
  while (e instanceof Error && e.cause) e = e.cause;
  const text = e instanceof Error ? e.message : String(e);
  return text.replace(/postgres(ql)?:\/\/[^\s]+/g, "postgresql://…").slice(0, 300);
}

/** True when the caller proves it knows CRON_SECRET (same header Vercel Cron sends). */
function isOperator(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  return Boolean(secret) && request.headers.get("authorization") === `Bearer ${secret}`;
}

export async function GET(request: Request) {
  await connection();
  const detailed = isOperator(request);
  const services = process.env.SERVICES ?? "fake";
  const body: Record<string, unknown> = { services, commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null };

  try {
    await getServices().getAccountOverview("demo");
    body.demoAccount = "ok";
  } catch (error) {
    body.demoAccount = "error";
    if (detailed) body.error = messageOf(error);
  }

  if (services === "db") {
    if (detailed) body.dbProject = projectRef(process.env.DATABASE_URL);
    try {
      const db = getDb();
      const migrations = await db.execute(sql`select count(*)::int as n from drizzle.__drizzle_migrations`);
      const seq = await db.execute(
        sql`select count(*)::int as n from information_schema.columns where table_schema = 'public' and table_name = 'operations' and column_name = 'seq'`,
      );
      body.migrations = (migrations as unknown as { n: number }[])[0]?.n ?? null;
      body.operationsSeq = ((seq as unknown as { n: number }[])[0]?.n ?? 0) > 0;
    } catch (error) {
      body.dbCheck = detailed ? messageOf(error) : "error";
    }
  }

  return Response.json(body, { headers: { "cache-control": "no-store" }, status: body.demoAccount === "ok" ? 200 : 503 });
}
