"use server";

import { revalidatePath } from "next/cache";
import { currentAccount } from "@/server/current-account";
import { getServices, ServiceError } from "@/services";

// Only the person acts here (the agent never reaches these): approve, reject, unfreeze.
// The account always comes from the session cookie, never from the form, and every action checks
// here that this browser may decide: hiding the buttons is a courtesy, this is the rule.

export type DecisionState = { error: string | null };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function decideOperation(_prev: DecisionState, formData: FormData): Promise<DecisionState> {
  const operationId = String(formData.get("operationId") ?? "");
  const decision = formData.get("decision");
  if (!UUID_RE.test(operationId) || (decision !== "approve" && decision !== "reject")) {
    return { error: "No entendimos qué decidiste. Vuelve a intentarlo." };
  }
  const { accountId, canDecide } = await currentAccount();
  if (!canDecide) return { error: "En la cuenta compartida solo decide su dueño." };
  const services = getServices();
  try {
    if (decision === "approve") await services.approveOperation(accountId, operationId);
    else await services.rejectOperation(accountId, operationId);
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
  revalidatePath("/");
  revalidatePath(`/aprobar/${operationId}`);
  return { error: null };
}

export async function unfreezeCard(): Promise<void> {
  const { accountId, canDecide } = await currentAccount();
  if (!canDecide) return;
  await getServices().unfreezeCard(accountId);
  revalidatePath("/");
}
