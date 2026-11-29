import Link from "next/link";
import { ChevronRight } from "@/components/ui";

// The demo path in three steps, so a first-time visitor knows what to do and in what order.
// Each inner page repeats its number (PageShell `step`), so the sequence stays visible:
// 1 = /empezar (the test) or /mandato (Reglas), 2 = /simulador (Probar), 3 = /aprobar.

export type StepsProgress = { done: readonly [boolean, boolean, boolean]; current: 1 | 2 | 3 | 4 };

const STEPS: { n: 1 | 2 | 3; title: string; body: string; href?: string }[] = [
  {
    n: 1,
    title: "Elige tus reglas",
    body: "Cuatro preguntas y te proponemos un nivel: qué hace tu agente solo, qué te pregunta antes y qué nunca hace.",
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
    body: "Si tus reglas lo piden, el pedido te espera aquí arriba. Dices sí o no, y todo queda explicado.",
  },
];

/** With `progress`, each step shows whether it is done, the one you are on, or still ahead. */
export function DemoSteps({ progress }: { progress?: StepsProgress }) {
  return (
    <section className="mt-10" aria-labelledby="demo-steps">
      <h2 id="demo-steps" className="mb-2 text-[15px] font-semibold text-ink">
        {progress ? "Tu recorrido, en 3 pasos" : "Cómo probarlo, en 3 pasos"}
      </h2>
      <ol className="overflow-hidden rounded-2xl border border-line bg-surface">
        {STEPS.map((step) => {
          const done = progress?.done[step.n - 1] ?? false;
          const current = progress?.current === step.n;
          const state = done ? "hecho" : current ? "aquí vas" : progress ? "por hacer" : null;
          const content = (
            <>
              <span
                aria-hidden
                className={`num mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
                  done || current ? "bg-accent text-accent-ink" : "bg-accent-tint text-accent"
                }`}
              >
                {done ? <Check /> : step.n}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] leading-snug font-medium">
                  <span className="sr-only">Paso {step.n}: </span>
                  {step.title}
                  {state ? <span className="sr-only"> ({state})</span> : null}
                  {current ? (
                    <span aria-hidden className="ml-2 rounded-full bg-accent-tint px-2 py-0.5 text-xs font-semibold text-accent">
                      Aquí vas
                    </span>
                  ) : null}
                </span>
                <span className="mt-0.5 block text-sm leading-6 text-ink-2">{step.body}</span>
              </span>
              {step.href ? <ChevronRight className="mt-1 text-ink-2" /> : null}
            </>
          );
          const row = "flex min-h-16 items-start gap-3 px-4 py-3.5 text-ink";
          return (
            <li key={step.n} aria-current={current ? "step" : undefined} className="border-b border-line last:border-b-0">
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

function Check() {
  return (
    <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 8.5l3 3 6-7" />
    </svg>
  );
}

/** "Paso 2 de 3" above an inner page's title. */
export function StepTag({ children }: { children: string }) {
  return <p className="text-sm font-medium text-accent">{children}</p>;
}
