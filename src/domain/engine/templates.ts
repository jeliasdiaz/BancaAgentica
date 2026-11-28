import { mandateRulesSchema, type MandateRules, type TemplateId } from "./rules";

type TemplateDefinition = {
  id: TemplateId;
  name: string;
  summary: string;
  /** El mandato vence a los N días de creado. */
  expiresInDays: number;
  rules: Omit<MandateRules, "expires_at">;
};

// Valores de docs/mandatos.md (plantillas) y docs/arquitectura.md §5 (Freelancer en JSON).
// Freelancer: decisión de Wilmar (issue #44), el tope automático baja a 500.000; el arriendo
// sigue saliendo solo por la regla de obligaciones hasta 1.900.000.
// SUPUESTOS que los documentos no fijan: tope mensual de Escudo y Bóveda, reserva de Escudo
// (no puede usar rendimientos, así que no se aplica) y vencimiento a 90 días de creado.
// Nombres visibles por nivel de confianza (Wilmar, 28-nov): el id interno no cambia (freelancer,
// escudo, boveda) para no migrar la base; la persona ve lo que hace cada nivel.
export const TEMPLATES: Record<TemplateId, TemplateDefinition> = {
  freelancer: {
    id: "freelancer",
    name: "Mis pagos fijos, solos",
    summary:
      "Paga tu arriendo solo hasta $1.900.000 y otros pagos de hasta $500.000 por operación y por día. Convierte y mueve a rendimientos lo que sobra. Lo que pase de eso lo apruebas tú.",
    expiresInDays: 90,
    rules: {
      scope: ["conversion", "payment", "yield_deposit", "yield_withdraw"],
      auto_limit: { outbound_per_operation: "500000", outbound_per_day: "500000" },
      hard_limit: { outbound_per_month: "6000000" },
      obligations: [{ recipient: "casero", max_amount: "1900000", day_of_month: 5, window_days: 3 }],
      reserve: { days_of_fixed_expenses: 30 },
      spread_max: "0.03",
    },
  },
  escudo: {
    id: "escudo",
    name: "Lo chico, solo",
    summary: "Pagos chicos solos (hasta $300.000 al día); lo demás lo apruebas tú. No toca rendimientos.",
    expiresInDays: 90,
    rules: {
      scope: ["conversion", "payment"],
      auto_limit: { outbound_per_operation: "300000", outbound_per_day: "300000" },
      hard_limit: { outbound_per_month: "3000000" },
      obligations: [],
      reserve: { days_of_fixed_expenses: 30 },
      spread_max: "0.025",
    },
  },
  boveda: {
    id: "boveda",
    name: "Yo apruebo todo",
    summary: "Ninguna salida sin tu firma. Puede convertir y mover el excedente a rendimientos.",
    expiresInDays: 90,
    rules: {
      scope: ["conversion", "payment", "yield_deposit", "yield_withdraw"],
      auto_limit: { outbound_per_operation: "0", outbound_per_day: "0" },
      hard_limit: { outbound_per_month: "4000000" },
      obligations: [],
      reserve: { days_of_fixed_expenses: 30 },
      spread_max: "0.03",
    },
  },
};

/** Reglas listas para guardar: copia de la plantilla, con vencimiento y validadas con zod. */
export function rulesFromTemplate(id: TemplateId, now: Date): MandateRules {
  const template = TEMPLATES[id];
  const expiresAt = new Date(now.getTime() + template.expiresInDays * 86_400_000).toISOString();
  return mandateRulesSchema.parse({ ...structuredClone(template.rules), expires_at: expiresAt });
}
