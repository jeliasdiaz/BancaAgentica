import Link from "next/link";
import { ChevronRight } from "@/components/ui";

// The demo path in three steps, so a first-time visitor knows what to do and in what order.
// Each inner page repeats its number (PageShell `step`), so the sequence stays visible:
// 1 = /empezar (the test) or /mandato (Reglas), 2 = /simulador (Probar), 3 = /aprobar.

const STEPS: { n: number; title: string; body: string; href?: string }[] = [
  {
    n: 1,
    title: "Elige tus reglas",
    body: "Cuatro preguntas y te proponemos un nivel: qué hace tu agente solo, qué te pregunta antes y qué nunca puede hacer.",
    href: "/empezar",
  },
  {
    n: 2,
    title: "Haz que tu agente pida algo",
    body: "Un pago, una factura con trampa o mover plata a rendimientos. En el simulador, sin IA real; o conecta la tuya.",
    href: "/simulador",
  },
  {
    n: 3,
    title: "Decide desde el celular",
    body: "Si tus reglas lo piden, la operación te espera aquí arriba. Apruebas o rechazas, y todo queda explicado.",
  },
];

export function DemoSteps() {
  return (
    <section className="mt-10" aria-labelledby="demo-steps">
      <h2 id="demo-steps" className="mb-2 text-[15px] font-semibold text-ink">
        Cómo probarlo, en 3 pasos
      </h2>
      <ol className="overflow-hidden rounded-2xl border border-line bg-surface">
        {STEPS.map((step) => {
          const content = (
            <>
              <span
                aria-hidden
                className="num mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-tint text-sm font-semibold text-accent"
              >
                {step.n}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] leading-snug font-medium">
                  <span className="sr-only">Paso {step.n}: </span>
                  {step.title}
                </span>
                <span className="mt-0.5 block text-sm leading-6 text-ink-2">{step.body}</span>
              </span>
              {step.href ? <ChevronRight className="mt-1 text-ink-2" /> : null}
            </>
          );
          const row = "flex min-h-16 items-start gap-3 px-4 py-3.5 text-ink";
          return (
            <li key={step.n} className="border-b border-line last:border-b-0">
              {step.href ? (
                <Link href={step.href} className={`${row} no-underline transition-colors hover:bg-paper`}>
                  {content}
                </Link>
              ) : (
                <div className={row}>{content}</div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** "Paso 2 de 3" above an inner page's title. */
export function StepTag({ children }: { children: string }) {
  return <p className="text-sm font-medium text-accent">{children}</p>;
}
