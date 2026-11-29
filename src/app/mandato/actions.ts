"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import type { TemplateId } from "@/domain/engine/rules";
import { TEMPLATES } from "@/domain/engine/templates";
import { withOwnAccount } from "@/server/ui-actions";
import { getServices } from "@/services";

// Only the person changes the mandate (the agent can only propose a mandate_change).
// The account always comes from the session cookie, never from the form.

const TEMPLATE_IDS: TemplateId[] = ["freelancer", "escudo", "boveda"];
const BELOTAG_RE = /^[a-z0-9_-]{2,30}$/;

const fail = (error: string): ActionState => ({ error, done: null, results: [] });
const ok = (done: string): ActionState => ({ error: null, done, results: [] });

function refresh() {
  revalidatePath("/mandato");
  revalidatePath("/simulador");
  revalidatePath("/empezar");
  revalidatePath("/");
}

export async function chooseTemplate(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const template = String(formData.get("template") ?? "") as TemplateId;
  if (!TEMPLATE_IDS.includes(template)) return fail("Ese nivel no existe.");
  return withOwnAccount(async (accountId) => {
    const mandate = await getServices().setTemplate(accountId, template);
    refresh();
    return ok(`Listo: ahora usas «${TEMPLATES[template].name}» (versión ${mandate.version} de tu mandato).`);
  });
}

export async function addRecipient(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const belotag = String(formData.get("belotag") ?? "").trim().replace(/^@/, "").toLowerCase();
  const displayName = String(formData.get("displayName") ?? "").trim();
  if (!BELOTAG_RE.test(belotag)) return fail("El @belotag lleva de 2 a 30 letras, números, guiones o guion bajo.");
  if (displayName.length < 2 || displayName.length > 40) return fail("Ponle un nombre de 2 a 40 caracteres.");
  return withOwnAccount(async (accountId) => {
    await getServices().addRecipient(accountId, { belotag, displayName });
    refresh();
    return ok(`Agregaste a ${displayName}.`);
  });
}

export async function removeRecipient(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const belotag = String(formData.get("belotag") ?? "");
  if (!BELOTAG_RE.test(belotag)) return fail("No entendimos a quién quitar.");
  return withOwnAccount(async (accountId) => {
    await getServices().removeRecipient(accountId, belotag);
    refresh();
    return ok("Quitado.");
  });
}

export async function revokeMandate(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (formData.get("confirm") !== "yes") return fail("Marca la casilla para confirmar que quieres revocarlo.");
  return withOwnAccount(async (accountId) => {
    await getServices().revokeMandate(accountId);
    refresh();
    return ok("Revocado. Tu agente ya no puede mover plata y lo pendiente quedó rechazado.");
  });
}
