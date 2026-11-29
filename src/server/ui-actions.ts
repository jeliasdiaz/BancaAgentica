import "server-only";
import type { ActionResult, ActionState } from "@/components/action-form";
import { statusOf } from "@/lib/present";
import { currentAccount } from "@/server/current-account";
import { ServiceError, type OperationResult } from "@/services";

// Helpers for the server actions of /mandato and /simulador.

export const READ_ONLY_ERROR = "En la cuenta compartida solo decide su dueño. Crea tu propia cuenta de demo para probar.";

/**
 * Runs `fn` with the account of this browser, only if this browser may decide on it: its own demo
 * account, or the shared one with the owner cookie (same rule as src/app/actions.ts, PR #75).
 */
export async function withOwnAccount(fn: (accountId: string) => Promise<ActionState>): Promise<ActionState> {
  const { accountId, canDecide } = await currentAccount();
  if (!canDecide) return { error: READ_ONLY_ERROR, done: null, results: [] };
  try {
    return await fn(accountId);
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message, done: null, results: [] };
    throw error;
  }
}

/** `kind`: what was proposed, so "Salió sola" only reads on the agent's own proposals. */
export function toResult(r: OperationResult, kind?: string): ActionResult {
  const status = statusOf(r.status, r.verdict, kind ?? "event");
  return { operationId: r.operationId, status: r.status, label: status.label, tone: status.tone, explanation: r.explanation };
}
