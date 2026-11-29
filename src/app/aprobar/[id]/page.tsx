import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ApprovalActions } from "@/components/approval-actions";
import { TimeLeft } from "@/components/time-left";
import { ArrowLeft, Skeleton, Tone } from "@/components/ui";
import { blocksOf, statusOf, timeOf, titleOf } from "@/lib/present";
import { currentAccount } from "@/server/current-account";
import { getServices } from "@/services";

// /aprobar/[id] (docs/arquitectura.md §8): what, how much, the rule that asked, the agent's own words,
// and the time left. The person decides; the engine re-checks the hard rules before executing.

export const metadata: Metadata = { title: "Aprobar operación · Mandatos para Belo" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ApprovePage({ params }: PageProps<"/aprobar/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 pt-[max(1rem,env(safe-area-inset-top))]">
      <header className="flex h-12 items-center">
        <Link
          href="/"
          className="-ml-2 inline-flex h-11 items-center gap-1 rounded-lg px-2 text-[15px] text-ink-2 no-underline transition-colors hover:text-ink"
        >
          <ArrowLeft />
          Inicio
        </Link>
      </header>
      <Suspense fallback={<ApprovalSkeleton />}>
        <Approval params={params} />
      </Suspense>
    </main>
  );
}

async function Approval({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { accountId, canDecide } = await currentAccount();
  const services = getServices();
  const [op, overview] = await Promise.all([
    UUID_RE.test(id) ? services.getOperation(accountId, id) : Promise.resolve(null),
    services.getAccountOverview(accountId),
  ]);

  if (!op) {
    return (
      <section className="mt-6 pb-16">
        <h1 className="text-[26px] leading-tight font-semibold tracking-tight">No encontramos esta operación</h1>
        <p className="mt-2 max-w-prose text-[15px] leading-6 text-ink-2">
          Puede que sea de otra cuenta o que el link esté incompleto. Lo que tengas por aprobar está en el inicio.
        </p>
        <Link href="/" className="mt-6 inline-flex h-11 items-center text-[15px] font-medium text-accent">
          Ir al inicio
        </Link>
      </section>
    );
  }

  const { account, mandate } = overview;
  const blocks = blocksOf(op, account, mandate.template);
  const status = statusOf(op.status, op.verdict, op.kind);
  const pending = op.status === "pending_approval";

  return (
    <>
      <section className="mt-4">
        {pending ? <p className="mb-2 text-sm font-medium text-accent">Paso 3 de 3: decides tú</p> : null}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Tone tone={status.tone}>{pending && !canDecide ? "Esperando a su dueño" : status.label}</Tone>
          {pending && op.approvalExpiresAt ? (
            <span className="text-sm text-wait">
              <TimeLeft until={op.approvalExpiresAt} />
            </span>
          ) : null}
        </div>
        <h1 className="num mt-3 text-[28px] leading-tight font-semibold tracking-tight text-balance">
          {titleOf(op, mandate.recipients)}
        </h1>
        <p className="mt-1 text-sm text-ink-2">Propuesta el {timeOf(op.createdAt, account.timezone)}</p>
      </section>

      {!pending ? (
        <section className="mt-6 rounded-2xl border border-line bg-surface px-4 py-4">
          <p className="text-[15px] leading-6 text-ink">{op.explanation}</p>
        </section>
      ) : (
        <dl className="mt-6 divide-y divide-line rounded-2xl border border-line bg-surface">
          <div className="px-4 py-4">
            <dt className="text-sm font-medium text-ink-2">Por qué te pregunto</dt>
            <dd className="mt-1 text-[15px] leading-6 text-ink">{blocks.why}</dd>
          </div>
          <div className="px-4 py-4">
            <dt className="text-sm font-medium text-ink-2">La plata</dt>
            <dd className="num mt-1 text-[15px] leading-6 text-ink">{blocks.money}</dd>
          </div>
          {op.agentReason ? (
            <div className="px-4 py-4">
              <dt className="text-sm font-medium text-ink-2">Lo que dijo tu agente</dt>
              <dd className="mt-1 text-[15px] leading-6 text-ink">
                <q>{op.agentReason}</q>
                <span className="mt-1 block text-sm text-ink-2">Son sus palabras: las cifras de arriba salen del registro.</span>
              </dd>
            </div>
          ) : null}
        </dl>
      )}

      {pending && !canDecide ? (
        <div className="pb-16">
          <p className="mt-6 rounded-2xl border border-line bg-surface px-4 py-4 text-[15px] leading-6 text-ink">
            Esta operación la decide el dueño de la cuenta, desde su celular. Desde aquí solo se puede ver.
          </p>
          <Link
            href="/"
            className="btn-press mt-4 inline-flex h-12 w-full items-center justify-center rounded-xl border border-line-strong bg-surface text-base font-medium text-ink no-underline hover:bg-paper"
          >
            Volver al inicio
          </Link>
        </div>
      ) : pending ? (
        <>
          <p className="mt-4 max-w-prose text-sm leading-6 text-ink-2">
            Si apruebas, la operación se hace: antes se revisan otra vez los límites con el precio de ese momento. Si rechazas, no se mueve nada. En los dos casos queda explicado en tu actividad.
          </p>
          <div className="flex-1" />
          <ApprovalActions operationId={op.id} />
        </>
      ) : (
        // Already decided (or just decided here): the chip above says what happened; this says where it lives.
        <div className="pb-16">
          <p className="mt-4 max-w-prose text-sm leading-6 text-ink-2">Quedó guardado en tu actividad, con esta misma explicación.</p>
          <Link
            href="/#actividad"
            className="btn-press mt-4 inline-flex h-12 w-full items-center justify-center rounded-xl bg-accent text-base font-semibold text-accent-ink no-underline hover:bg-accent-hover"
          >
            Ver tu actividad
          </Link>
        </div>
      )}
    </>
  );
}

function ApprovalSkeleton() {
  return (
    <div className="mt-4" aria-busy="true" aria-label="Cargando la operación">
      <Skeleton className="h-7 w-48 rounded-full" />
      <Skeleton className="mt-4 h-9 w-full" />
      <Skeleton className="mt-2 h-4 w-40" />
      <Skeleton className="mt-6 h-56 w-full rounded-2xl" />
    </div>
  );
}
