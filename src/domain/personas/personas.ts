import type { TemplateId } from "@/domain/engine/rules";

// Perfiles ("personas"): la cara amable de las plantillas. Un test corto elige el perfil y el
// perfil propone una plantilla del motor. Las reglas siguen siendo las de la plantilla: el perfil
// no cambia límites, solo ayuda a elegir y explica por qué.
//
// Por qué no son plantillas nuevas: la base de datos solo acepta freelancer, escudo y boveda
// (CHECK en drizzle/0000_init.sql). Plantillas propias por perfil necesitan una migración
// (carril de Datos); mientras tanto cada perfil apunta a la plantilla más cercana y lista los
// ajustes que tendría su plantilla propia.
//
// Evidencia de uso en Belo (búsqueda del 28-nov-2026): freelancers que cobran del exterior,
// ahorro en dólar digital, turistas que pagan con Pix en Brasil, comercios que cobran por Pix y
// remesas. Estudiante no tiene evidencia directa: entra como variante de gasto diario.

export type PersonaId =
  | "freelancer"
  | "ahorrador"
  | "gasto_diario"
  | "estudiante"
  | "viajero"
  | "familia_distancia"
  | "comerciante";

/** Rasgos del muñequito (sprite): la interfaz los dibuja; el dominio solo dice cuáles lleva. */
export type SpriteTrait = "laptop" | "alcancia" | "mochila" | "maleta" | "camiseta" | "corazon" | "tienda" | "escudo";

export type Persona = {
  id: PersonaId;
  name: string;
  /** Una línea para la tarjeta del resultado. */
  tagline: string;
  /** Plantilla del motor que se propone al elegir este perfil. */
  template: TemplateId;
  /** Por qué esa plantilla le sirve, en lenguaje simple. */
  why: string;
  /** Lo que tendría su plantilla propia (hoja de ruta; hoy no cambia reglas). */
  futureAdjustments: string[];
  /** De dónde sale el perfil: "belo" si hay evidencia de uso en Belo, "variante" si no. */
  evidence: "belo" | "variante";
  sprite: { traits: SpriteTrait[]; color: string };
};

export const PERSONAS: Record<PersonaId, Persona> = {
  freelancer: {
    id: "freelancer",
    name: "Freelancer",
    tagline: "Cobras del exterior en dólares y pagas tu vida en pesos.",
    template: "freelancer",
    why: "Paga solo tu arriendo y lo chico, convierte cuando conviene y mueve lo que sobra a rendimientos.",
    futureAdjustments: ["Apartar un porcentaje para impuestos al recibir cada pago"],
    evidence: "belo",
    sprite: { traits: ["laptop"], color: "#2f6f5e" },
  },
  ahorrador: {
    id: "ahorrador",
    name: "Ahorrador",
    tagline: "Tu plata es para una meta y no quieres que salga sin ti.",
    template: "boveda",
    why: "Nada sale sin tu firma; solo convierte y pone a rendir lo que sobra.",
    futureAdjustments: ["Meta con monto y fecha", "Convertir a dólar digital solo si el spread está bajo"],
    evidence: "belo",
    sprite: { traits: ["alcancia"], color: "#8a6d1f" },
  },
  gasto_diario: {
    id: "gasto_diario",
    name: "Gasto diario",
    tagline: "Quieres que lo chico salga solo y lo grande te pregunte.",
    template: "escudo",
    why: "Pagos pequeños solos con tope diario bajo; lo demás lo apruebas tú.",
    futureAdjustments: [],
    evidence: "belo",
    sprite: { traits: ["escudo"], color: "#3c5a8a" },
  },
  estudiante: {
    id: "estudiante",
    name: "Estudiante",
    tagline: "Te llega la mesada o la beca y tiene que durar todo el mes.",
    template: "escudo",
    why: "Topes bajos por día para que la mesada no se acabe el día 10; lo grande lo apruebas tú.",
    futureAdjustments: ["Tope mensual igual a la mesada", "Residencia o transporte como pago fijo"],
    evidence: "variante",
    sprite: { traits: ["mochila"], color: "#6b4f9e" },
  },
  viajero: {
    id: "viajero",
    name: "Viajero",
    tagline: "Te vas de viaje (¿al Mundial?) y pagas afuera con tu Belo.",
    template: "escudo",
    why: "Pagos chicos solos en el viaje; un cobro raro congela la tarjeta y solo tú la sueltas.",
    futureAdjustments: ["Mandato que vence el día que vuelves", "Convertir a la moneda del destino antes de salir"],
    evidence: "belo",
    sprite: { traits: ["maleta", "camiseta"], color: "#c8a400" },
  },
  familia_distancia: {
    id: "familia_distancia",
    name: "Familia a distancia",
    tagline: "Le mandas plata a tu familia en otro país cada mes.",
    template: "freelancer",
    why: "Esta plantilla ya deja salir solo un pago fijo dentro de su monto y su fecha (hoy, el arriendo); lo que pase de sus topes te pregunta y un destinatario nuevo se frena.",
    futureAdjustments: ["La remesa como pago fijo en lugar del arriendo", "Spread máximo más bajo para envíos"],
    evidence: "belo",
    sprite: { traits: ["corazon"], color: "#b0413e" },
  },
  comerciante: {
    id: "comerciante",
    name: "Comerciante",
    tagline: "Cobras a clientes (también por Pix) y les pagas a tus proveedores.",
    template: "escudo",
    why: "Proveedores conocidos dentro de un tope; una factura de alguien nuevo se frena, diga lo que diga.",
    futureAdjustments: ["Lista de proveedores con tope por cada uno", "Tope mensual según la caja"],
    evidence: "belo",
    sprite: { traits: ["tienda"], color: "#a0522d" },
  },
};

// ── El test ───────────────────────────────────────────────────────────────────────────────

export type QuizOption = { id: string; label: string; points: Partial<Record<PersonaId, number>> };
export type QuizQuestion = { id: string; text: string; options: QuizOption[] };

export const QUIZ: QuizQuestion[] = [
  {
    id: "ingreso",
    text: "¿De dónde te llega la plata?",
    options: [
      { id: "exterior", label: "Me pagan del exterior (en dólares o cripto)", points: { freelancer: 3 } },
      { id: "clientes", label: "De mis clientes o mi negocio", points: { comerciante: 3 } },
      { id: "mesada", label: "Mesada, beca o ayuda de mi familia", points: { estudiante: 3 } },
      { id: "sueldo", label: "Un sueldo en pesos", points: { gasto_diario: 2, ahorrador: 1 } },
    ],
  },
  {
    id: "salida",
    text: "¿En qué se te va la mayor parte?",
    options: [
      { id: "vida", label: "Arriendo, servicios y mi día a día", points: { gasto_diario: 2, freelancer: 1 } },
      { id: "familia", label: "Le mando a mi familia en otro país", points: { familia_distancia: 3 } },
      { id: "proveedores", label: "Proveedores y gastos del negocio", points: { comerciante: 3 } },
      { id: "viajes", label: "Viajes y pagos afuera", points: { viajero: 3 } },
    ],
  },
  {
    id: "proximo",
    text: "¿Qué viene para ti en los próximos meses?",
    options: [
      { id: "viaje", label: "Un viaje (¡el Mundial!)", points: { viajero: 3 } },
      { id: "meta", label: "Ahorrar para algo grande", points: { ahorrador: 3 } },
      { id: "semestre", label: "Que la plata me alcance el semestre", points: { estudiante: 2, gasto_diario: 1 } },
      { id: "igual", label: "Lo mismo de siempre", points: { freelancer: 1, gasto_diario: 1, comerciante: 1 } },
    ],
  },
  {
    id: "confianza",
    text: "¿Cuánto le dejarías hacer solo a tu agente?",
    options: [
      { id: "nada", label: "Nada que saque plata sin preguntarme", points: { ahorrador: 3 } },
      { id: "chico", label: "Lo chico sí; lo grande que me pregunte", points: { gasto_diario: 2, estudiante: 1, viajero: 1 } },
      { id: "fijos", label: "Mis pagos fijos y lo chico", points: { freelancer: 2, familia_distancia: 2 } },
    ],
  },
];

/** Desempate estable: el orden de esta lista decide cuando dos perfiles empatan. */
const TIE_ORDER: PersonaId[] = [
  "freelancer",
  "viajero",
  "familia_distancia",
  "comerciante",
  "estudiante",
  "ahorrador",
  "gasto_diario",
];

export type QuizResult = { persona: Persona; scores: Record<PersonaId, number> };

/**
 * Suma los puntos de las respuestas y devuelve el perfil con más puntos.
 * Respuestas desconocidas o preguntas sin responder no suman. Sin respuestas: Gasto diario
 * (la plantilla más prudente que todavía deja pagar lo chico).
 */
export function scoreQuiz(answers: Record<string, string>): QuizResult {
  const scores = Object.fromEntries(TIE_ORDER.map((id) => [id, 0])) as Record<PersonaId, number>;
  for (const question of QUIZ) {
    const option = question.options.find((o) => o.id === answers[question.id]);
    if (!option) continue;
    for (const [id, points] of Object.entries(option.points) as [PersonaId, number][]) scores[id] += points;
  }
  const best = Math.max(...Object.values(scores));
  const winner = best === 0 ? "gasto_diario" : TIE_ORDER.find((id) => scores[id] === best)!;
  return { persona: PERSONAS[winner], scores };
}
