import { connection } from "next/server";
import { getServices } from "@/services";

// GET /api/health: which services mode this deploy runs and whether it can read the demo account.
// No secrets: the mode name, the commit and a yes/no. It exists so "is production on Postgres?" is a
// fact to read, not something to infer from timings.
export async function GET() {
  await connection();
  const services = process.env.SERVICES ?? "fake";
  let demoAccount: "ok" | "error" = "ok";
  try {
    await getServices().getAccountOverview("demo");
  } catch {
    demoAccount = "error";
  }
  return Response.json(
    { services, demoAccount, commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null },
    { headers: { "cache-control": "no-store" }, status: demoAccount === "ok" ? 200 : 503 },
  );
}
