import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { formatAmount } from "@/domain/money";
import { ServiceError, type OperationResult, type Services } from "@/services/contracts";

// MCP tools: the agent's door to the mandate engine (docs/arquitectura.md §7).
// Reading tools are free; proposals go through the engine; nothing here moves money directly.

export type Caller = { accountId: string; connectionId: string | null };

const amount = z
  .string()
  .regex(/^\d+(\.\d+)?$/, 'Monto en texto decimal, por ejemplo "1800000".')
  .describe('Monto en texto decimal, sin separadores. Ejemplo: "1800000".');

const reason = z
  .string()
  .min(3)
  .describe("Por qué lo propones, en palabras de la persona. Se le muestra como motivo tuyo.");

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

export function registerTools(
  server: McpServer,
  services: Services,
  callerOf: (authExtra: Record<string, unknown> | undefined) => Caller,
) {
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
        idempotency_key: z
          .string()
          .optional()
          .describe("Opcional. Si reintentas la misma propuesta, usa la misma clave y no se ejecuta dos veces."),
      }),
    },
    async (args, ctx) => {
      try {
        const { accountId, connectionId } = callerOf(ctx.http?.authInfo?.extra);
        const result = await services.proposeOperation(accountId, {
          proposal: { kind: "payment", to: args.to, amount: args.amount, currency: args.currency, concept: args.concept },
          reason: args.reason,
          initiator: "agent",
          agentConnectionId: connectionId ?? undefined,
          idempotencyKey: args.idempotency_key,
        });
        return operationReply(result);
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
