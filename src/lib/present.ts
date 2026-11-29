import { TEMPLATES } from "@/domain/engine/templates";
import type { OperationKind, TemplateId, Verdict } from "@/domain/engine/rules";
import { explain, type Explanation } from "@/domain/explain";
import { formatAmount } from "@/domain/money";
import type { AccountView, OperationRecord, OperationStatus, RecipientView } from "@/services/contracts";

// How a record reads for the person. Every figure comes from the record (CLAUDE.md, rule 5).

// One vocabulary for the three verdicts, everywhere (inicio, simulador, aprobar): "Salió sola" (auto),
// "Te pide permiso" (needs_approval) and "Frenada por tus reglas" (blocked), each with its own colour.
// The simulator's "Qué esperar" uses the same words (EXPECT_LABEL) before the engine decides.

export type StatusTone = "wait" | "done" | "stop" | "quiet";

export const STATUS: Record<OperationStatus, { label: string; tone: StatusTone }> = {
  pending_approval: { label: "Te pide permiso", tone: "wait" },
  executing: { label: "En curso", tone: "wait" },
  executed: { label: "Hecha", tone: "done" },
  blocked: { label: "Frenada por tus reglas", tone: "stop" },
  rejected: { label: "La rechazaste", tone: "quiet" },
  expired: { label: "Venció sin respuesta", tone: "quiet" },
  failed: { label: "No se pudo hacer", tone: "stop" },
};

/** What the simulator expects, in the same words as the result it will get. */
export const EXPECT_LABEL: Record<"done" | "wait" | "stop", string> = {
  done: "Sale sola",
  wait: "Te pide permiso",
  stop: "Frenada por tus reglas",
};

/** What the agent proposes (the engine's verdict applies); events and brakes read "Hecha". */
const PROPOSAL_KINDS: ReadonlySet<string> = new Set(["payment", "conversion", "yield_deposit", "yield_withdraw", "mandate_change"]);

/**
 * The status chip, telling apart what went out alone from what the person approved: both end
 * "executed", but the verdict the engine gave at proposal time stays on the record.
 */
export function statusOf(status: OperationStatus, verdict: Verdict | null, kind?: string): { label: string; tone: StatusTone } {
  if (status === "executed" && (kind === undefined || PROPOSAL_KINDS.has(kind))) {
    if (verdict === "auto") return { label: "Salió sola", tone: "done" };
    if (verdict === "needs_approval") return { label: "La aprobaste", tone: "done" };
  }
  return STATUS[status];
}

const text = (value: unknown) => (typeof value === "string" ? value : String(value ?? ""));

/** A short imperative title: "Pagar $1.800.000 a Casero (arriendo)". */
export function titleOf(op: OperationRecord, recipients: RecipientView[]): string {
  const p = op.params;
  switch (op.kind) {
    case "payment": {
      const to = text(p.to).replace(/^@/, "");
      const name = recipients.find((r) => r.belotag === to.toLowerCase())?.displayName ?? `@${to}`;
      return `Pagar ${formatAmount(text(p.amount), text(p.currency))} a ${name}`;
    }
    case "conversion":
      return `Convertir ${formatAmount(text(p.amount), text(p.from))} a ${text(p.to)}`;
    case "yield_deposit":
      return `Mover ${formatAmount(text(p.amount), text(p.currency))} a rendimientos`;
    case "yield_withdraw":
      return `Sacar ${formatAmount(text(p.amount), text(p.currency))} de rendimientos`;
    case "mandate_change":
      return "Cambiar tu mandato";
    case "card_freeze":
      return "Congelar la tarjeta";
    case "card_unfreeze":
      return "Descongelar la tarjeta";
    case "income":
      return `Llegaron ${formatAmount(text(p.amount), text(p.currency))}`;
    case "card_charge":
      return `Cobro de ${formatAmount(text(p.amount), text(p.currency))} en ${text(p.merchant)}`;
    default:
      return kindLabel(op.kind);
  }
}

function kindLabel(kind: OperationKind): string {
  return kind.replaceAll("_", " ");
}

/** The four blocks (what, why, money, agent's reason) for this record and account. */
export function blocksOf(op: OperationRecord, account: AccountView, template: TemplateId): Explanation {
  return explain({
    kind: op.kind,
    status: op.status === "executing" ? "executed" : op.status,
    params: op.params,
    amountBase: op.amountBase,
    agentReason: op.agentReason,
    verdict: op.verdict,
    verdictCode: op.verdictCode,
    verdictDetail: op.verdictDetail,
    quote: op.quote,
    result: op.result
      ? { amountOut: op.result.amountOut as string | undefined, cost: op.result.cost as string | undefined }
      : null,
    mandateTemplate: template,
    baseCurrency: account.baseCurrency,
    timezone: account.timezone,
  });
}

export function templateName(id: TemplateId): string {
  return TEMPLATES[id].name;
}

export function templateSummary(id: TemplateId): string {
  return TEMPLATES[id].summary;
}

export function timeOf(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: timezone,
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}
