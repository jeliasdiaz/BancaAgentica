import "server-only";
import type { ActionResult, ActionState } from "@/components/action-form";
import { STATUS } from "@/lib/present";
import { currentAccount } from "@/server/current-account";
import { ServiceError, type OperationResult } from "@/services";

// Helpers for the server actions of /mandato and /simulador.

export const SHARED_ACCOUNT_ERROR =
  "La cuenta compartida es de todos y de la demo en vivo: crea tu propia cuenta de demo para cambiarla.";

/**
 * Runs `fn` with the account of this browser, but only if it is the visitor's own demo account.
 * TODO Eliud: decide with the team whether the shared account may be changed from the interface
 * (today only the operator resets it, see src/server/demo-api.ts).
 */
export async function withOwnAccount(fn: (accountId: string) => Promise<ActionState>): Promise<ActionState> {
  const { accountId, shared } = await currentAccount();
  if (shared) return { error: SHARED_ACCOUNT_ERROR, done: null, result: null };
  try {
    return await fn(accountId);
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message, done: null, result: null };
    throw error;
  }
}

export function toResult(r: OperationResult): ActionResult {
  const status = STATUS[r.status];
  return { operationId: r.operationId, status: r.status, label: status.label, tone: status.tone, explanation: r.explanation };
}
