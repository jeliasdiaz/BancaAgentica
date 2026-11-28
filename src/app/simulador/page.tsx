import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { resetDemo, runEvent, runOrder } from "@/app/simulador/actions";
import { EVENTS, ORDERS } from "@/app/simulador/scenarios";
import { ActionForm } from "@/components/action-form";
import { OwnDemoNotice } from "@/components/demo-account";
import { PageShell, Sheet } from "@/components/page-shell";
import { SectionTitle, Skeleton } from "@/components/ui";
import { templateName } from "@/lib/present";
import { currentAccount } from "@/server/current-account";
import { getServices } from "@/services";

// /simulador (docs/arquitectura.md §8): plays the agent and the outside world so the demo can show
// the three verdicts and the card brake without a real agent connected.

export const metadata: Metadata = { title: "Simulador · Mandatos para Belo" };

export default function SimulatorPage() {
  return (
    <PageShell
      title="Simulador"
      lead="Haz de agente o de mundo exterior y mira cómo decide tu mandato. Todo pasa por el motor real, con plata de mentira."
    >
      <Suspense fallback={<SimulatorSkeleton />}>
        <SimulatorContent />
      </Suspense>
    </PageShell>
  );
}

async function SimulatorContent() {
  const { accountId, shared } = await currentAccount();
  const { mandate, pendingApprovals } = await getServices().getAccountOverview(accountId);

  return (
    <>
      {shared ? (
        <OwnDemoNotice why="El simulador mueve plata de mentira: hazlo en tu propia cuenta para no cruzarte con nadie." />
      ) : null}

      <p className="mt-6 text-sm text-ink-2">
        Mandato en uso: <span className="font-medium text-ink">{templateName(mandate.template)}</span>.{" "}
        <Link href="/mandato" className="text-accent">
          Cambiarlo
        </Link>
        {pendingApprovals.length > 0 ? (
          <>
            {" · "}
            <Link href="/" className="text-wait">
              {pendingApprovals.length === 1 ? "1 por aprobar" : `${pendingApprovals.length} por aprobar`}
            </Link>
          </>
        ) : null}
      </p>

      <section className="mt-8">
        <SectionTitle>Órdenes del agente</SectionTitle>
        <ol className="grid gap-3">
          {ORDERS.map((order, i) => (
            <li key={order.id}>
              <Sheet className="px-4 py-4">
                <p className="text-sm font-medium text-ink-2">Orden {i + 1}</p>
                <h3 className="num mt-0.5 text-[15px] leading-snug font-semibold text-ink">{order.title}</h3>
                <p className="mt-1 text-sm leading-6 text-ink-2">{order.expected}</p>
                {shared ? null : (
                  <ActionForm
                    action={runOrder}
                    fields={{ order: order.id }}
                    label="Proponer"
                    pendingLabel="El motor está decidiendo…"
                    variant="primary"
                    className="mt-3"
                  />
                )}
              </Sheet>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-10">
        <SectionTitle>Pasa algo afuera</SectionTitle>
        <ul className="grid gap-3">
          {EVENTS.map((event) => (
            <li key={event.id}>
              <Sheet className="px-4 py-4">
                <h3 className="text-[15px] leading-snug font-semibold text-ink">{event.title}</h3>
                <p className="mt-1 text-sm leading-6 text-ink-2">{event.hint}</p>
                {shared ? null : (
                  <ActionForm action={runEvent} fields={{ event: event.id }} label="Disparar" pendingLabel="Enviando…" className="mt-3" />
                )}
              </Sheet>
            </li>
          ))}
        </ul>
      </section>

      {shared ? null : (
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
    <div className="mt-6" aria-busy="true" aria-label="Cargando el simulador">
      <Skeleton className="h-4 w-56" />
      <Skeleton className="mt-8 h-40 w-full rounded-2xl" />
      <Skeleton className="mt-3 h-40 w-full rounded-2xl" />
      <Skeleton className="mt-3 h-40 w-full rounded-2xl" />
    </div>
  );
}
