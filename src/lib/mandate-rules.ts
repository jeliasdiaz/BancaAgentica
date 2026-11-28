import Decimal from "decimal.js";
import type { MandateRules, ScopeKind } from "@/domain/engine/rules";
import { formatAmount } from "@/domain/money";

// The mandate's rules read as plain sentences, for /mandato. Every figure comes from the rules
// themselves, never from the template's marketing summary.

export type RuleLine = { label: string; value: string };

const SCOPE_LABELS: Record<ScopeKind, string> = {
  payment: "pagar",
  conversion: "convertir entre monedas",
  yield_deposit: "mover a rendimientos",
  yield_withdraw: "sacar de rendimientos",
};

export function scopeSentence(scope: readonly ScopeKind[]): string {
  const parts = scope.map((kind) => SCOPE_LABELS[kind]);
  if (parts.length === 0) return "Nada.";
  if (parts.length === 1) return capitalize(`${parts[0]}.`);
  return capitalize(`${parts.slice(0, -1).join(", ")} y ${parts.at(-1)}.`);
}

export function describeRules(rules: MandateRules, baseCurrency: string): RuleLine[] {
  const money = (amount: string) => formatAmount(amount, baseCurrency);
  const perOp = rules.auto_limit.outbound_per_operation;
  const perDay = rules.auto_limit.outbound_per_day;
  const nothingAlone = new Decimal(perOp).isZero() && new Decimal(perDay).isZero();

  const lines: RuleLine[] = [
    { label: "Qué puede hacer tu agente", value: scopeSentence(rules.scope) },
    {
      label: "Lo que sale solo",
      value: nothingAlone
        ? "Nada: toda plata que salga a otros la apruebas tú."
        : `Hasta ${money(perOp)} por operación y ${money(perDay)} al día. Lo que pase de eso te lo pregunta.`,
    },
    {
      label: "Tope del mes",
      value: `${money(rules.hard_limit.outbound_per_month)}. De ahí no pasa, ni con tu aprobación.`,
    },
  ];

  if (rules.obligations.length > 0) {
    lines.push({
      label: "Pagos fijos que salen solos",
      value: rules.obligations
        .map(
          (o) =>
            `@${o.recipient} hasta ${money(o.max_amount)}, el día ${o.day_of_month} de cada mes (con ${o.window_days} días de margen).`,
        )
        .join(" "),
    });
  }

  lines.push(
    {
      label: "Reserva que no se toca",
      value:
        rules.reserve.days_of_fixed_expenses === 0
          ? "Ninguna."
          : `${rules.reserve.days_of_fixed_expenses} días de tus gastos fijos.`,
    },
    {
      label: "Costo máximo al convertir",
      value: `${new Decimal(rules.spread_max).times(100).toDecimalPlaces(2).toString().replace(".", ",")} % de diferencia entre compra y venta.`,
    },
  );

  return lines;
}

export type RuleChange = { label: string; before: string; after: string };

/** The lines that change from one rule set to another: the "antes y después" of a template change. */
export function diffRules(before: MandateRules, after: MandateRules, baseCurrency: string): RuleChange[] {
  const a = describeRules(before, baseCurrency);
  const b = describeRules(after, baseCurrency);
  const labels = [...new Set([...a.map((l) => l.label), ...b.map((l) => l.label)])];
  const value = (lines: RuleLine[], label: string) => lines.find((l) => l.label === label)?.value ?? "Nada.";
  return labels
    .map((label) => ({ label, before: value(a, label), after: value(b, label) }))
    .filter((c) => c.before !== c.after);
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
