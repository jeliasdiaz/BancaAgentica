import Link from "next/link";
import { Suspense } from "react";
import { unfreezeCard } from "@/app/actions";
import { AutoRefresh } from "@/components/auto-refresh";
import { CreateSandbox } from "@/components/create-sandbox";
import { TimeLeft } from "@/components/time-left";
import { ChevronRight, SectionTitle, Skeleton, Tone, Wordmark } from "@/components/ui";
import { formatAmount } from "@/domain/money";
import { blocksOf, STATUS, templateName, templateSummary, timeOf, titleOf } from "@/lib/present";
import { currentAccount } from "@/server/current-account";
import { getServices } from "@/services";

// Inicio (docs/arquitectura.md §8): what waits for the person first, then the card, balances,
// the mandate and the activity, each explained from the record.

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-16">
      <header className="flex h-12 items-center">
        <Wordmark />
      </header>
      <Suspense fallback={<HomeSkeleton />}>
        <HomeContent />
      </Suspense>
    </main>
  );
}

async function HomeContent() {
  const { accountId, shared, canDecide } = await currentAccount();
  const overview = await getServices().getAccountOverview(accountId);
  const { account, balances, card, mandate, pendingApprovals, recentActivity } = overview;
  const pending = pendingApprovals.length;
  const activity = recentActivity.filter((op) => op.status !== "pending_approval").slice(0, 8);

  return (
    <>
      <AutoRefresh />
      <section className="mt-6">
        <p className="text-sm text-ink-2">
          {!shared ? "Tu cuenta de demo" : canDecide ? "Cuenta de demo compartida, tú decides" : "Cuenta de demo compartida, solo lectura"}
        </p>
        <h1 className="mt-1 text-[28px] leading-tight font-semibold tracking-tight text-balance">
          {pending === 0
            ? "Nada por aprobar"
            : `${canDecide ? "Tienes" : "Hay"} ${pending} ${pending === 1 ? "operación" : "operaciones"} por aprobar`}
        </h1>
        {!canDecide ? (
          <div className="mt-3">
            <p className="max-w-prose text-[15px] leading-6 text-ink-2">
              Aquí solo decide su dueño. Para aprobar, rechazar y conectar tu propio agente, crea tu cuenta de demo.
            </p>
            <CreateSandbox />
          </div>
        ) : pending === 0 ? (
          <p className="mt-2 max-w-prose text-[15px] leading-6 text-ink-2">
            Cuando tu agente proponga algo que tu mandato no deja pasar solo, aparece aquí para que lo decidas.
          </p>
        ) : null}
      </section>

      {pending > 0 ? (
        <ul className="mt-4 overflow-hidden rounded-2xl border border-wait/30 bg-surface">
          {pendingApprovals.map((op) => (
            <li key={op.id} className="border-b border-line last:border-b-0">
              <Link
                href={`/aprobar/${op.id}`}
                className="flex min-h-16 items-center gap-3 px-4 py-3 text-ink no-underline transition-colors hover:bg-paper"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] leading-snug font-medium">{titleOf(op, mandate.recipients)}</span>
                  <span className="mt-0.5 block text-sm text-wait">
                    {op.approvalExpiresAt ? <TimeLeft until={op.approvalExpiresAt} /> : "Esperando tu aprobación"}
                  </span>
                </span>
                <span className="text-sm font-medium text-accent">{canDecide ? "Revisar" : "Ver"}</span>
                <ChevronRight className="text-ink-2" />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      <section className="mt-10">
        <SectionTitle>Tarjeta</SectionTitle>
        <div className="rounded-2xl border border-line bg-surface px-4 py-4">
          {card.status === "frozen" ? (
            <div className="flex flex-col gap-3">
              <div>
                <Tone tone="stop">Congelada</Tone>
                <p className="mt-2 text-[15px] leading-6 text-ink">
                  {sentence(
                    `${card.frozenBy === "agent" ? "Tu agente la congeló" : "La congelaste"}${
                      card.frozenAt ? ` el ${timeOf(card.frozenAt, account.timezone)}` : ""
                    }`,
                  )}
                  {card.frozenReason ? <span className="text-ink-2"> Motivo: «{card.frozenReason}».</span> : null}
                </p>
                <p className="mt-1 text-sm text-ink-2">Frenar es gratis; soltarla solo lo haces tú.</p>
              </div>
              {canDecide ? (
                <form action={unfreezeCard}>
                  <button
                    type="submit"
                    className="btn-press h-11 w-full rounded-xl border border-line-strong bg-surface text-[15px] font-medium text-ink hover:bg-paper"
                  >
                    Descongelar la tarjeta
                  </button>
                </form>
              ) : null}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <p className="text-[15px] text-ink">Activa</p>
              <p className="text-sm text-ink-2">Tu agente puede congelarla si ve un cobro raro.</p>
            </div>
          )}
        </div>
      </section>

      <section className="mt-10">
        <SectionTitle>Saldos</SectionTitle>
        <ul className="rounded-2xl border border-line bg-surface px-4">
          {balances.map((b) => (
            <li
              key={`${b.currency}-${b.bucket}`}
              className="flex items-baseline justify-between gap-3 border-b border-line py-3 last:border-b-0"
            >
              <span className="text-[15px] text-ink-2">
                {b.currency} {b.bucket === "yield" ? "· en rendimientos" : "· disponible"}
              </span>
              <span className="num text-[17px] font-semibold text-ink">{formatAmount(b.amount, b.currency)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-10">
        <SectionTitle aside={mandate.status === "revoked" ? "Revocado" : `Versión ${mandate.version}`}>
          Tu mandato: {templateName(mandate.template)}
        </SectionTitle>
        <p className="max-w-prose text-[15px] leading-6 text-ink-2">{templateSummary(mandate.template)}</p>
        <p className="mt-2 text-sm text-ink-2">
          Destinatarios permitidos: {mandate.recipients.map((r) => r.displayName).join(", ") || "ninguno"}.
        </p>
      </section>

      <section className="mt-10">
        <SectionTitle>Actividad</SectionTitle>
        {activity.length === 0 ? (
          <p className="text-[15px] leading-6 text-ink-2">
            Todavía no hay movimientos. Lo que haga o proponga tu agente queda aquí, explicado.
          </p>
        ) : (
          <ul className="rounded-2xl border border-line bg-surface">
            {activity.map((op) => {
              const blocks = blocksOf(op, account, mandate.template);
              const status = STATUS[op.status];
              return (
                <li key={op.id} className="border-b border-line px-4 py-3.5 last:border-b-0">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-[15px] leading-snug font-medium text-ink">{titleOf(op, mandate.recipients)}</p>
                    <span className="num shrink-0 pt-0.5 text-xs text-ink-2">{timeOf(op.createdAt, account.timezone)}</span>
                  </div>
                  <div className="mt-1.5">
                    <Tone tone={status.tone}>{status.label}</Tone>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-ink-2">{blocks.why}</p>
                  {op.agentReason ? (
                    <p className="mt-1 text-sm leading-6 text-ink-2">
                      Tu agente dijo: <q className="text-ink">{op.agentReason}</q>
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* TODO Eliud: decide the final navigation (tab bar or this list) once the three pages settle. */}
      <nav aria-label="Más" className="mt-10">
        <ul className="rounded-2xl border border-line bg-surface">
          {[
            { href: "/mandato", label: "Tu mandato", hint: "Reglas, destinatarios, revocar" },
            { href: "/simulador", label: "Simulador", hint: "Probar órdenes y cobros" },
            { href: "/conectar", label: "Conectar un agente", hint: "Llaves para Claude" },
          ].map((item) => (
            <li key={item.href} className="border-b border-line last:border-b-0">
              <Link href={item.href} className="flex min-h-14 items-center gap-3 px-4 py-2.5 text-ink no-underline transition-colors hover:bg-paper">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium">{item.label}</span>
                  <span className="block text-sm text-ink-2">{item.hint}</span>
                </span>
                <ChevronRight className="text-ink-2" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}

/** Ends a sentence with one period: times like "12:46 p. m." already carry theirs. */
function sentence(text: string): string {
  return text.endsWith(".") ? text : `${text}.`;
}

function HomeSkeleton() {
  return (
    <div className="mt-6" aria-busy="true" aria-label="Cargando tu cuenta">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="mt-3 h-8 w-64" />
      <Skeleton className="mt-8 h-20 w-full" />
      <Skeleton className="mt-10 h-28 w-full" />
      <Skeleton className="mt-10 h-36 w-full" />
    </div>
  );
}
