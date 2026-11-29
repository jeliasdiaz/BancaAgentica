import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { chooseTemplate } from "@/app/mandato/actions";
import { resetDemo, runEvent, runOrder } from "@/app/simulador/actions";
import { EVENTS, expectationFor, levelName, ORDERS, YIELD_NOTE } from "@/app/simulador/scenarios";
import { ActionForm } from "@/components/action-form";
import { OwnDemoNotice } from "@/components/demo-account";
import { PageShell, Sheet } from "@/components/page-shell";
import { SectionTitle, Skeleton, Tone } from "@/components/ui";
import { TEMPLATES } from "@/domain/engine/templates";
import { EXPECT_LABEL } from "@/lib/present";
import { currentAccount } from "@/server/current-account";
import { getServices } from "@/services";

// /simulador (docs/arquitectura.md §8, docs/pitch.md §2): plays the agent and the outside world so
// the whole verdict matrix can be walked without a real agent: pick a template, send the three
// orders, fire the events. The engine decides; each card says beforehand what the matrix expects.

export const metadata: Metadata = { title: "Simulador · Mandatos para Belo" };

export default function SimulatorPage() {
  return (
    <PageShell
      step="Paso 2 de 3"
      title="Haz que tu agente pida algo"
      lead="Aquí haces tú de agente, sin IA real: elige qué tan suelto va, pídele algo y mira qué deciden tus reglas: sale sola, te pide permiso o se frena. Plata de mentira."
    >
      <Suspense fallback={<SimulatorSkeleton />}>
        <SimulatorContent />
      </Suspense>
    </PageShell>
  );
}

async function SimulatorContent() {
  const { accountId, canDecide } = await currentAccount();
  const readOnly = !canDecide;
  const { account, card, mandate, pendingApprovals } = await getServices().getAccountOverview(accountId);
  const day = Number(new Intl.DateTimeFormat("en-US", { timeZone: account.timezone, day: "numeric" }).format(new Date()));
  const revoked = mandate.status === "revoked";

  return (
    <>
      {readOnly ? (
        <OwnDemoNotice why="El simulador mueve plata de mentira: hazlo en tu propia cuenta para no cruzarte con nadie." />
      ) : null}

      <section className="mt-8">
        {/* No numbers on these sections: the only numbering in the app is the 3-step path (Paso 2 de 3 here). */}
        <SectionTitle aside={revoked ? "Revocado" : undefined}>Qué tan suelto va tu agente</SectionTitle>
        <p className="mb-3 text-sm leading-6 text-ink-2">
          Cambia de nivel y repite el mismo pedido: tres niveles, tres respuestas.{" "}
          <Link href="/mandato" className="text-accent">
            Ver las reglas
          </Link>
        </p>
        <div role="group" aria-label="Nivel de las reglas" className="grid gap-2 sm:grid-cols-3">
          {Object.values(TEMPLATES).map((t) => {
            const current = t.id === mandate.template && !revoked;
            return current || readOnly ? (
              <span
                key={t.id}
                aria-current={current ? "true" : undefined}
                className={`inline-flex min-h-11 items-center justify-center rounded-xl px-3 py-2 text-center text-[15px] leading-snug ${
                  current ? "bg-ink font-semibold text-paper" : "border border-line text-ink-2"
                }`}
              >
                {t.name}
              </span>
            ) : (
              <ActionForm key={t.id} action={chooseTemplate} fields={{ template: t.id }} label={t.name} pendingLabel="…" />
            );
          })}
        </div>
        {pendingApprovals.length > 0 ? (
          <p className="mt-3 text-sm">
            <Link href="/" className="text-wait">
              {pendingApprovals.length === 1 ? "Paso 3: tienes 1 operación por aprobar en el inicio" : `Paso 3: tienes ${pendingApprovals.length} operaciones por aprobar en el inicio`}
            </Link>
          </p>
        ) : null}
      </section>

      <section className="mt-10">
        <SectionTitle>Lo que pide tu agente</SectionTitle>
        <p className="mb-3 max-w-prose text-sm leading-6 text-ink-2">
          Cada pedido dice antes qué decidirán tus reglas; al pedirlo, el motor lo decide de verdad y queda en tu actividad.
        </p>
        <ol className="grid gap-3">
          {ORDERS.map((order, i) => {
            const expected = revoked
              ? { tone: "stop" as const, text: "Tu mandato está revocado: tu agente no puede mover plata." }
              : expectationFor(order.id, mandate.template, mandate.rules, day);
            return (
              <li key={order.id}>
                <Sheet className="px-4 py-4">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-ink-2">Pedido {i + 1}</p>
                    {order.simulated ? (
                      <span className="rounded-md bg-wait-tint px-1.5 py-0.5 text-xs font-semibold tracking-wide text-wait">SIMULADO</span>
                    ) : null}
                  </div>
                  <h3 className="num mt-0.5 text-[15px] leading-snug font-semibold text-ink">{order.title}</h3>
                  <p className="mt-3 text-sm font-medium text-ink">Qué esperar con {levelName(mandate.template)}</p>
                  <div className="mt-1.5">
                    <Tone tone={expected.tone}>{EXPECT_LABEL[expected.tone]}</Tone>
                  </div>
                  <p className="mt-1.5 text-sm leading-6 text-ink-2">{expected.text}</p>
                  {order.simulated ? <p className="mt-1 text-sm leading-6 text-ink-2">{YIELD_NOTE}</p> : null}
                  {readOnly ? null : (
                    <ActionForm
                      action={runOrder}
                      fields={{ order: order.id }}
                      label="Que tu agente lo pida"
                      pendingLabel="El motor está decidiendo…"
                      variant="primary"
                      className="mt-3"
                    />
                  )}
                </Sheet>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="mt-10">
        <SectionTitle aside={card.status === "frozen" ? <Tone tone="stop">Tarjeta congelada</Tone> : "Tarjeta activa"}>
          Pasa algo afuera
        </SectionTitle>
        {card.status === "frozen" ? (
          <p className="mb-3 text-sm leading-6 text-ink-2">
            Mientras esté congelada, los cobros con tarjeta salen rechazados. Solo tú la descongelas,{" "}
            <Link href="/" className="text-accent">
              desde el inicio
            </Link>
            .
          </p>
        ) : null}
        <ul className="grid gap-3">
          {EVENTS.map((event) => (
            <li key={event.id}>
              <Sheet className="px-4 py-4">
                <h3 className="text-[15px] leading-snug font-semibold text-ink">{event.title}</h3>
                <p className="mt-1 text-sm leading-6 text-ink-2">{event.hint}</p>
                {readOnly ? null : (
                  <ActionForm action={runEvent} fields={{ event: event.id }} label="Que pase" pendingLabel="Enviando…" className="mt-3" />
                )}
              </Sheet>
            </li>
          ))}
        </ul>
      </section>

      {readOnly ? null : (
        <section className="mt-12">
          <SectionTitle>Empezar de nuevo</SectionTitle>
          <p className="mb-3 max-w-prose text-sm leading-6 text-ink-2">
            Vuelve tu cuenta de demo a los saldos y el mandato del inicio. Borra lo que hiciste aquí.
          </p>
          <ActionForm action={resetDemo} label="Reiniciar mi demo" pendingLabel="Reiniciando…" variant="danger" />
        </section>
      )}
    </>
  );
}

function SimulatorSkeleton() {
  return (
    <div className="mt-8" aria-busy="true" aria-label="Cargando el simulador">
      <Skeleton className="h-5 w-48" />
      <Skeleton className="mt-4 h-11 w-full rounded-xl" />
      <Skeleton className="mt-10 h-44 w-full rounded-2xl" />
      <Skeleton className="mt-3 h-44 w-full rounded-2xl" />
    </div>
  );
}
