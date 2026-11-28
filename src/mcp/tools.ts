import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { dec, formatAmount, formatPercent } from "@/domain/money";
import type { Quote } from "@/domain/quote";
import {
  ServiceError,
  type OperationRecord,
  type OperationResult,
  type OperationStatus,
  type ProposalInput,
  type Services,
} from "@/services/contracts";

// MCP tools: the agent's door to the mandate engine (docs/arquitectura.md §7).
// Reading tools are free; proposals go through the engine; freezing the card is the only action that
// skips it, because it is a brake. Nothing here moves money directly.

export type Caller = { accountId: string; connectionId: string | null };

const amount = z
  .string()
  .regex(/^\d+(\.\d+)?$/, 'Monto en texto decimal, por ejemplo "1800000".')
  .describe('Monto en texto decimal, sin separadores. Ejemplo: "1800000".');

const reason = z
  .string()
  .min(3)
  .describe("Por qué lo propones, en palabras de la persona. Se le muestra como motivo tuyo.");

const currency = (example: string) =>
  z.string().min(1).describe(`Código de la moneda tal como lo usa Belo. Ejemplo: "${example}".`);

const idempotencyKey = z
  .string()
  .optional()
  .describe("Opcional. Si reintentas la misma propuesta, usa la misma clave y no se ejecuta dos veces.");

const STATUSES = [
  "pending_approval",
  "executing",
  "executed",
  "blocked",
  "rejected",
  "expired",
  "failed",
] as const satisfies readonly OperationStatus[];

const STATUS_LABELS: Record<OperationStatus, string> = {
  pending_approval: "pendiente de aprobación",
  executing: "ejecutándose",
  executed: "hecha",
  blocked: "bloqueada",
  rejected: "rechazada",
  expired: "vencida",
  failed: "falló",
};

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

function reply(text: string, data: unknown, isError = false): ToolResult {
  return { content: [{ type: "text", text: `${text}\n\n${JSON.stringify(data, null, 2)}` }], isError };
}

function operationReply(result: OperationResult): ToolResult {
  const lines = [result.explanation, result.nextStep].filter(Boolean).join("\n");
  return reply(lines, result, result.status === "blocked");
}

function failure(error: unknown): ToolResult {
  if (error instanceof ServiceError) return reply(error.message, { error: error.code }, true);
  throw error;
}

/** "1 USDT = $3.650", or the other way round when the rate is below 1 (so it never reads "0,00"). */
function rateText(from: string, to: string, rate: string): string {
  const r = dec(rate);
  return r.gte(1) ? `1 ${from} = ${formatAmount(r, to)}` : `1 ${to} = ${formatAmount(dec(1).div(r), from)}`;
}

function quoteText(q: Quote): string {
  const source = q.source === "live" ? "precio en vivo de Belo" : "foto de precios de Belo";
  return [
    `Cotización: ${formatAmount(q.amountIn, q.from)} → ${formatAmount(q.amountOut, q.to)}.`,
    `Tasa: ${rateText(q.from, q.to, q.rate)} (precio medio: ${rateText(q.from, q.to, q.midRate)}).`,
    `Spread: ${formatPercent(q.spread)}; costo frente al precio medio: ${formatAmount(q.cost, q.to)}.`,
    `Fuente: ${source}, ${q.fetchedAt}. Es solo una cotización: no mueve plata.`,
  ].join(" ");
}

/** The record without the heavy parts, so a list stays readable for the agent. */
function operationSummary(op: OperationRecord) {
  return {
    operationId: op.id,
    kind: op.kind,
    status: op.status,
    verdict: op.verdict,
    code: op.verdictCode,
    amountBase: op.amountBase,
    agentReason: op.agentReason,
    createdAt: op.createdAt,
    explanation: op.explanation,
  };
}

export function registerTools(
  server: McpServer,
  services: Services,
  callerOf: (authExtra: Record<string, unknown> | undefined) => Caller,
) {
  /** Every proposal goes through the engine the same way; the agent never picks the verdict. */
  async function propose(
    authExtra: Record<string, unknown> | undefined,
    proposal: ProposalInput,
    reason: string,
    key?: string,
  ): Promise<ToolResult> {
    try {
      const { accountId, connectionId } = callerOf(authExtra);
      const result = await services.proposeOperation(accountId, {
        proposal,
        reason,
        initiator: "agent",
        agentConnectionId: connectionId ?? undefined,
        idempotencyKey: key,
      });
      return operationReply(result);
    } catch (error) {
      return failure(error);
    }
  }

  server.registerTool(
    "get_mandate",
    {
      title: "Ver mi mandato",
      description:
        "Lee el mandato vigente: qué operaciones puedes proponer, límites automáticos y duros, obligaciones (gastos fijos), reserva, spread máximo, vencimiento y destinatarios permitidos. Llámala antes de proponer cualquier operación.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    async (_args, ctx) => {
      try {
        const { accountId } = callerOf(ctx.http?.authInfo?.extra);
        const mandate = await services.getMandate(accountId);
        const recipients = mandate.recipients.map((r) => `@${r.belotag}`).join(", ") || "ninguno";
        const text = `Mandato ${mandate.template} (versión ${mandate.version}, ${mandate.status}). Vence: ${mandate.expiresAt ?? "nunca"}. Puedes proponer: ${mandate.rules.scope.join(", ")}. Destinatarios permitidos: ${recipients}.`;
        return reply(text, mandate);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "get_balances",
    {
      title: "Ver saldos",
      description: "Lee los saldos de la cuenta por moneda (disponible y en rendimientos) y el estado de la tarjeta.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    async (_args, ctx) => {
      try {
        const { accountId } = callerOf(ctx.http?.authInfo?.extra);
        const overview = await services.getAccountOverview(accountId);
        const lines = overview.balances.map(
          (b) => `${formatAmount(b.amount, b.currency)} (${b.bucket === "available" ? "disponible" : "en rendimientos"})`,
        );
        const text = `Saldos: ${lines.join("; ")}. Tarjeta: ${overview.card.status === "active" ? "activa" : "congelada"}.`;
        return reply(text, { balances: overview.balances, card: overview.card, baseCurrency: overview.account.baseCurrency });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "propose_payment",
    {
      title: "Proponer un pago",
      description:
        "Propone pagar a un belotag. El motor de mandatos decide: lo ejecuta (status 'executed'), lo deja pendiente de que la persona lo apruebe en la app (status 'pending_approval') o lo bloquea (status 'blocked'), y explica por qué. Nunca digas que un pago se hizo si el status no es 'executed'. Si queda pendiente, dile a la persona que lo apruebe en la app.",
      inputSchema: z.object({
        to: z.string().min(1).describe('Belotag del destinatario, con o sin @. Ejemplo: "casero".'),
        amount,
        currency: z.string().default("COLt").describe('Moneda del pago. Por defecto "COLt" (pesos colombianos).'),
        concept: z.string().optional().describe("Concepto del pago, por ejemplo \"Arriendo de diciembre\"."),
        reason,
        idempotency_key: idempotencyKey,
      }),
    },
    (args, ctx) =>
      propose(
        ctx.http?.authInfo?.extra,
        { kind: "payment", to: args.to, amount: args.amount, currency: args.currency, concept: args.concept },
        args.reason,
        args.idempotency_key,
      ),
  );

  server.registerTool(
    "propose_conversion",
    {
      title: "Proponer una conversión",
      description:
        "Propone convertir entre monedas de la cuenta (por ejemplo USDT a COLt). Usa get_quote antes para ver tasa y spread. El motor decide igual que con los pagos: 'executed', 'pending_approval' o 'blocked' (por ejemplo, si el spread pasa el máximo del mandato o no alcanza el saldo). Nunca digas que se hizo si el status no es 'executed'.",
      inputSchema: z.object({
        from: currency("USDT"),
        to: currency("COLt"),
        amount: amount.describe('Monto a vender, en la moneda "from". Ejemplo: "200".'),
        reason,
        idempotency_key: idempotencyKey,
      }),
    },
    (args, ctx) =>
      propose(
        ctx.http?.authInfo?.extra,
        { kind: "conversion", from: args.from, to: args.to, amount: args.amount },
        args.reason,
        args.idempotency_key,
      ),
  );

  server.registerTool(
    "propose_yield_move",
    {
      title: "Proponer un movimiento a rendimientos",
      description:
        "Propone mover saldo disponible a rendimientos (direction 'deposit') o sacarlo de ahí (direction 'withdraw'). El mandato cuida la reserva de gastos fijos: si el depósito la dejaría corta, no pasa. Los rendimientos son un producto de Belo y tienen riesgo; dilo si la persona pregunta. Nunca digas que se hizo si el status no es 'executed'.",
      inputSchema: z.object({
        direction: z.enum(["deposit", "withdraw"]).describe("'deposit' mete a rendimientos; 'withdraw' saca."),
        currency: currency("COLt").default("COLt"),
        amount,
        reason,
        idempotency_key: idempotencyKey,
      }),
    },
    (args, ctx) =>
      propose(
        ctx.http?.authInfo?.extra,
        { kind: args.direction === "deposit" ? "yield_deposit" : "yield_withdraw", currency: args.currency, amount: args.amount },
        args.reason,
        args.idempotency_key,
      ),
  );

  server.registerTool(
    "freeze_card",
    {
      title: "Congelar la tarjeta",
      description:
        "Congela la tarjeta ya, por ejemplo ante un cobro raro. Siempre está permitido y no pasa por los límites de gasto: frenar es gratis. Descongelar solo lo puede hacer la persona desde la app; no existe herramienta para eso.",
      inputSchema: z.object({
        reason: reason.describe("Por qué la congelas, con el cobro que viste. Se le muestra a la persona como motivo tuyo."),
      }),
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    async (args, ctx) => {
      try {
        const { accountId, connectionId } = callerOf(ctx.http?.authInfo?.extra);
        const { card } = await services.getAccountOverview(accountId);
        if (card.status === "frozen") {
          // Nothing to do: a second freeze would only add a record that says "Congelé tu tarjeta" again.
          const why = card.frozenReason ? ` Motivo: «${card.frozenReason}».` : "";
          const text = `La tarjeta ya estaba congelada desde ${card.frozenAt ?? "antes"}.${why} Sigue así; solo la persona puede descongelarla desde la app.`;
          return reply(text, { status: "already_frozen", card });
        }
        const result = await services.freezeCard(accountId, {
          by: "agent",
          reason: args.reason,
          agentConnectionId: connectionId ?? undefined,
        });
        return operationReply(result);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "get_quote",
    {
      title: "Cotizar una conversión",
      description:
        "Cotiza cuánto recibiría la cuenta al convertir un monto de una moneda a otra con los precios de Belo: tasa, precio medio, spread y costo. Solo lee: no mueve plata ni reserva la tasa.",
      inputSchema: z.object({
        from: currency("USDT"),
        to: currency("COLt"),
        amount: amount.describe('Monto a vender, en la moneda "from". Ejemplo: "200".'),
      }),
      annotations: { readOnlyHint: true },
    },
    async (args, ctx) => {
      try {
        const { accountId } = callerOf(ctx.http?.authInfo?.extra);
        const quote = await services.getQuote(accountId, args.from, args.to, args.amount);
        if (!quote) {
          return reply(`Belo no tiene un par directo entre ${args.from} y ${args.to}.`, { error: "no_pair" }, true);
        }
        return reply(quoteText(quote), quote);
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "list_operations",
    {
      title: "Ver operaciones recientes",
      description:
        "Lista las operaciones de la cuenta, de la más reciente a la más vieja, con su estado y su explicación: lo que propusiste, cobros que entraron, cobros con tarjeta y frenos. Filtra por status si buscas, por ejemplo, lo pendiente de aprobación.",
      inputSchema: z.object({
        status: z.enum(STATUSES).optional().describe("Opcional. Solo las operaciones con este status."),
        limit: z.number().int().min(1).max(50).default(10).describe("Cuántas traer (1 a 50). Por defecto 10."),
      }),
      annotations: { readOnlyHint: true },
    },
    async (args, ctx) => {
      try {
        const { accountId } = callerOf(ctx.http?.authInfo?.extra);
        const ops = await services.listOperations(accountId, { status: args.status, limit: args.limit });
        const filter = args.status ? ` con status ${STATUS_LABELS[args.status]}` : "";
        if (ops.length === 0) return reply(`No hay operaciones${filter}.`, { operations: [] });
        const lines = ops.map((op) => `- ${STATUS_LABELS[op.status]} (${op.id}): ${op.explanation}`);
        const text = [`${ops.length} operaciones${filter}, la más reciente primero:`, ...lines].join("\n");
        return reply(text, { operations: ops.map(operationSummary) });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "get_operation",
    {
      title: "Ver una operación",
      description:
        "Consulta el estado de una operación que propusiste (pending_approval, executed, blocked, rejected, expired) y su explicación. Úsala para saber si la persona ya aprobó.",
      inputSchema: z.object({ operation_id: z.string().min(1).describe("El operationId que devolvió la propuesta.") }),
      annotations: { readOnlyHint: true },
    },
    async (args, ctx) => {
      try {
        const { accountId } = callerOf(ctx.http?.authInfo?.extra);
        const op = await services.getOperation(accountId, args.operation_id);
        if (!op) return reply(`No existe la operación ${args.operation_id}.`, { error: "not_found" }, true);
        return reply(op.explanation, op);
      } catch (error) {
        return failure(error);
      }
    },
  );
}
