import "server-only";
import { cookies } from "next/headers";
import { getServices } from "@/services";
import { resolveAccount, SESSION_COOKIE, sessionSecret, type ResolvedAccount } from "./session";

/**
 * For pages and server actions: the account this browser sees (its own demo account, or the shared
 * one). `cookies()` is request-time data: with Cache Components, call it inside a <Suspense> boundary.
 */
export async function currentAccount(): Promise<ResolvedAccount> {
  const store = await cookies();
  return resolveAccount(getServices(), store.get(SESSION_COOKIE)?.value, sessionSecret());
}
