import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { Decimal, dec, formatAmount, formatPercent } from "@/domain/money";
import {
  YIELD_RATES_AS_OF,
  YIELD_RATES_SOURCE,
  YIELD_RISK_NOTICE,
  estimateYearlyYield,
  yieldInfo,
  yieldRateText,
  yearlyYieldText,
} from "@/domain/yield-rates";
import type { Quote } from "@/domain/quote";
import {
  ServiceError,
  type OperationRecord,
  type OperationResult,
  type OperationStatus,
  type ProposalInput,
  type Services,
} from "@/services/contracts";
import type { RateLimiter } from "./rate-limit";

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

/** The app's public address: APP_URL, or the production domain Vercel exposes. null when unknown. */
function appUrl(): string | null {
  const explicit = process.env.APP_URL?.replace(/\/+$/, "");
  if (explicit) return explicit;
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return vercel ? `https://${vercel}` : null;
}

function operationReply(result: OperationResult): ToolResult {
  // A pending operation carries the link where the person approves it, so the agent can hand it over.
  const base = result.status === "pending_approval" ? appUrl() : null;
  const approvalUrl = base ? `${base}/aprobar/${result.operationId}` : null;
  const lines = [result.explanation, result.nextStep, approvalUrl ? `Link para aprobar: ${approvalUrl}` : null]
    .filter(Boolean)
    .join("\n");
  return reply(lines, approvalUrl ? { ...result, approvalUrl } : result, result.status === "blocked");
}

export const INTERNAL_ERROR_TEXT =
  "Hubo un problema en el servidor y no sé si la operación alcanzó a quedar registrada. Antes de reintentar, revisa con list_operations; si reintentas una propuesta, usa la misma idempotency_key para que no se ejecute dos veces.";

/**
 * Expected failures (unknown account, invalid input) go to the agent as they are. Anything else is
 * logged here and the agent gets a fixed text: database errors carry hosts, project refs and SQL,
 * which are nobody's business. It does not claim "nothing moved": the failure may come after a commit.
 */
function failure(error: unknown): ToolResult {
  if (error instanceof ServiceError) return reply(error.message, { error: error.code }, true);
  console.error("MCP tool failed:", error);
  return reply(INTERNAL_ERROR_TEXT, { error: "internal" }, true);
}

/** "1 USDT = $3.650", or the other way round when the rate is below 1 (so it never reads "0,00"). */
function rateText(from: string, to: string, rate: string): string {
  const r = dec(rate);
  return r.gte(1) ? `1 ${from} = ${formatAmount(r, to)}` : `1 ${to} = ${formatAmount(dec(1).div(r), from)}`;
}

function quoteText(q: Quote): string {
  const source = q.source === "live" ? "precio en vivo de Belo" : "foto de precios de Belo";
  // Same share as explain(): cost over what the person would get at the mid price.
  const atMid = dec(q.amountOut).plus(q.cost);
  const share = formatPercent(atMid.gt(0) ? dec(q.cost).div(atMid) : 0);
  return [
    `Cotización: ${formatAmount(q.amountIn, q.from)} → ${formatAmount(q.amountOut, q.to)}.`,
    `Tasa: ${rateText(q.from, q.to, q.rate)} (precio medio: ${rateText(q.from, q.to, q.midRate)}).`,
    `Costo de convertir frente al precio medio: ${formatAmount(q.cost, q.to)} (${share}).`,
    `Aparte, el spread entre compra y venta del par es ${formatPercent(q.spread)}: es la cifra que compara el spread máximo del mandato, no lo que cuesta esta conversión.`,
    `Fuente: ${source}, ${q.fetchedAt}. Es solo una cotización: no mueve plata.`,
  ].join(" ");
}

/** What people call each currency, so "pesos" is never guessed (COLt and ARS are both pesos). */
const CURRENCY_NAMES: Record<string, string> = {
  COLt: "pesos colombianos",
  ARGt: "pesos argentinos (tokenizados)",
  ARS: "pesos argentinos",
  MEXt: "pesos mexicanos",
  CHLt: "pesos chilenos",
  BRAt: "reales brasileños",
  PERt: "soles peruanos",
  BOLt: "bolivianos",
  USDT: "dólares (USDT)",
  USDC: "dólares (USDC)",
};

function currencyLabel(code: string): string {
  const name = CURRENCY_NAMES[code];
  return name ? `${code} (${name})` : code;
}

/** "$8.000.000 COLt": the "$" alone does not say which peso. */
function amountWithCode(value: string, code: string): string {
  const text = formatAmount(value, code);
  return text.endsWith(code) ? text : `${text} ${code}`;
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

/** One count per agent token: its connection, or the account for the fixed demo token. */
function limiterKey({ accountId, connectionId }: Caller): string {
  return connectionId ?? `account:${accountId}`;
}

export function registerTools(
  server: McpServer,
  services: Services,
  callerOf: (authExtra: Record<string, unknown> | undefined) => Caller,
  limiter: RateLimiter,
) {
  /**
   * Every proposal goes through the engine the same way; the agent never picks the verdict.
   * Proposals count against the per-minute cap; reading and freezing the card do not.
   */
  async function propose(
    authExtra: Record<string, unknown> | undefined,
    proposal: ProposalInput,
    reason: string,
    key?: string,
  ): Promise<ToolResult> {
    try {
      const caller = callerOf(authExtra);
      const { accountId, connectionId } = caller;
      const decision = limiter.take(limiterKey(caller));
      if (!decision.ok) {
        return reply(
          `Llegaste al tope de ${limiter.limit} propuestas por minuto para este agente. No se registró ni se ejecutó nada. Espera ${decision.retryAfterSeconds} s y vuelve a intentarlo.`,
          { error: "rate_limited", limitPerMinute: limiter.limit, retryAfterSeconds: decision.retryAfterSeconds },
          true,
        );
      }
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
        const { mandate, account } = await services.getAccountOverview(accountId);
        const recipients = mandate.recipients.map((r) => `@${r.belotag}`).join(", ") || "ninguno";
        const text = `Mandato ${mandate.template} (versión ${mandate.version}, ${mandate.status}). Vence: ${mandate.expiresAt ?? "nunca"}. Puedes proponer: ${mandate.rules.scope.join(", ")}. Destinatarios permitidos: ${recipients}. Los montos y límites van en la moneda base: ${currencyLabel(account.baseCurrency)}.`;
        return reply(text, { ...mandate, baseCurrency: account.baseCurrency });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "get_balances",
    {
      title: "Ver saldos",
      description:
        "Lee los saldos de la cuenta por moneda y el estado de la tarjeta, con la tasa de rendimiento anual real de cada moneda (fuente y fecha incluidas). En belo el rendimiento se gana sobre el saldo disponible, tiene riesgo y puede cambiar: dilo siempre que menciones una tasa. La campaña de USDT es temporal.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    async (_args, ctx) => {
      try {
        const { accountId } = callerOf(ctx.http?.authInfo?.extra);
        const overview = await services.getAccountOverview(accountId);
        const lines = overview.balances.map(
          (b) => {
            const rate = yieldRateText(b.currency);
            return `${amountWithCode(b.amount, b.currency)} (${b.bucket === "available" ? "disponible" : "en rendimientos"}${rate ? `, rinde ${rate}` : ""})`;
          },
        );
        const base = overview.account.baseCurrency;
        const text = `Saldos: ${lines.join("; ")}. Tarjeta: ${overview.card.status === "active" ? "activa" : "congelada"}. Moneda base: ${currencyLabel(base)}; si la persona dice «pesos», se refiere a ${base}.`;
        const balances = overview.balances.map((b) => ({ ...b, yield: yieldInfo(b.currency) }));
        return reply(`${text} Tasas de rendimiento: fuente ${YIELD_RATES_SOURCE}, ${YIELD_RATES_AS_OF}. ${YIELD_RISK_NOTICE}`, {
          balances,
          card: overview.card,
          baseCurrency: overview.account.baseCurrency,
        });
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
        "Propone convertir entre monedas de la cuenta (por ejemplo USDT a COLt). Usa get_quote antes para ver tasa y spread. Si la persona dice «pesos», usa la moneda base que da get_balances (COLt son pesos colombianos; ARS y ARGt son pesos argentinos). El motor decide igual que con los pagos: 'executed', 'pending_approval' o 'blocked' (por ejemplo, si el spread pasa el máximo del mandato o no alcanza el saldo). Nunca digas que se hizo si el status no es 'executed'.",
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
    "estimate_yield",
    {
      title: "Estimar el rendimiento del saldo",
      description:
        "Solo lectura. Estima cuánto rendiría al año el saldo de la cuenta con la tasa anual real de cada moneda (fuente y fecha en la respuesta). En belo el rendimiento se gana sobre el saldo disponible de cada moneda: no hay un bolsillo aparte y esta herramienta no mueve plata. Es la forma real de ver el rendimiento; propose_yield_move es solo una simulación. No propongas convertir de moneda solo porque otra tasa es más alta: convertir tiene costo (get_quote) y deja a la persona expuesta al tipo de cambio, que puede comerse el rendimiento. Si pregunta, explícale las dos cosas y que decida. La estimación usa la tasa fija, sin la campaña temporal de USDT ni interés compuesto. El rendimiento tiene riesgo y la tasa puede cambiar: dilo siempre.",
      inputSchema: z.object({
        currency: z.string().min(1).optional().describe('Opcional. Una sola moneda, por ejemplo "COLt". Sin esto, todas las del saldo.'),
      }),
      annotations: { readOnlyHint: true },
    },
    async (args, ctx) => {
      try {
        const { accountId } = callerOf(ctx.http?.authInfo?.extra);
        const { balances } = await services.getAccountOverview(accountId);
        const totals = new Map<string, Decimal>();
        for (const b of balances) {
          if (args.currency && b.currency !== args.currency) continue;
          totals.set(b.currency, (totals.get(b.currency) ?? dec(0)).plus(b.amount));
        }
        const items = [...totals].map(([code, total]) => {
          const info = yieldInfo(code);
          return {
            currency: code,
            balance: total.toFixed(),
            yearlyYield: estimateYearlyYield(total, code),
            rate: info?.rate ?? null,
            ratePct: info?.ratePct ?? null,
            temporary: info?.temporary ?? false,
            note: info?.note ?? null,
          };
        });
        const lines = items.map((i) => {
          const est = yearlyYieldText(i.balance, i.currency);
          return est
            ? `${amountWithCode(i.balance, i.currency)}: rendiría ${est}${i.temporary ? `. Ojo: ${i.note}` : ""}`
            : `${amountWithCode(i.balance, i.currency)}: sin tasa de rendimiento conocida`;
        });
        const text = items.length
          ? `Estimación a un año con la tasa real de belo (fuente: ${YIELD_RATES_SOURCE}, ${YIELD_RATES_AS_OF}; tasa fija, sin campañas ni interés compuesto). ${lines.join(". ")}. ${YIELD_RISK_NOTICE}`
          : "No hay saldo de esa moneda para estimar.";
        return reply(text, { asOf: YIELD_RATES_AS_OF, source: YIELD_RATES_SOURCE, items });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "propose_yield_move",
    {
      title: "Proponer un movimiento a rendimientos (simulado)",
      description:
        "SIMULADO: en Belo real el rendimiento se gana sobre el saldo disponible y el MCP aún no mueve plata a alcancías; aquí el movimiento solo ocurre en la demo. Propone mover saldo disponible a rendimientos (direction 'deposit') o sacarlo de ahí (direction 'withdraw'). El mandato cuida la reserva de gastos fijos: si el depósito la dejaría corta, no pasa. Los rendimientos tienen riesgo y las tasas reales están en get_balances y estimate_yield; dilo si la persona pregunta. Dile siempre a la persona que este movimiento es simulado. Nunca digas que se hizo si el status no es 'executed'.",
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
