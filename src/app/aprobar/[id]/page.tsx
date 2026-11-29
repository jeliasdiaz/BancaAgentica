import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ApprovalActions } from "@/components/approval-actions";
import { TimeLeft } from "@/components/time-left";
import { ArrowLeft, Skeleton, Tone } from "@/components/ui";
import { formatAmount } from "@/domain/money";
import { blocksOf, statusOf, timeOf, titleOf, type StatusTone } from "@/lib/present";
import { currentAccount } from "@/server/current-account";
import { getServices } from "@/services";
import type { OperationRecord, RecipientView } from "@/services/contracts";

// /aprobar/[id] (docs/arquitectura.md §8): the wallet's "confirm transfer" screen. The amount big,
// who receives it, why the agent is asking, the agent's own words, the time left and two clear
// buttons. After deciding, the same page says what happened. The engine re-checks the hard rules.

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

type Hero = { verb: string; amount: string | null; to: string | null; tag: string | null };

const str = (v: unknown) => (typeof v === "string" ? v : null);

function money(amount: unknown, currency: unknown): string | null {
  const a = str(amount);
  const c = str(currency);
  if (!a || !c) return null;
  try {
    return formatAmount(a, c);
  } catch {
    return null;
  }
}

/** The figure and the person, read from the record (CLAUDE.md, rule 5): nothing typed by hand. */
function heroOf(op: OperationRecord, recipients: RecipientView[]): Hero {
  const p = op.params;
  switch (op.kind) {
    case "payment": {
      const tag = (str(p.to) ?? "").replace(/^@/, "").toLowerCase();
      const name = recipients.find((r) => r.belotag === tag)?.displayName ?? null;
      return { verb: "Pagar", amount: money(p.amount, p.currency), to: name ?? `@${tag}`, tag: name ? `@${tag}` : null };
    }
    case "conversion":
      return { verb: "Convertir", amount: money(p.amount, p.from), to: str(p.to), tag: null };
    case "yield_deposit":
      return { verb: "Mover a rendimientos", amount: money(p.amount, p.currency), to: null, tag: null };
    case "yield_withdraw":
      return { verb: "Sacar de rendimientos", amount: money(p.amount, p.currency), to: null, tag: null };
    default:
      return { verb: titleOf(op, recipients), amount: null, to: null, tag: null };
  }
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
  const hero = heroOf(op, mandate.recipients);

  if (!pending) {
    return <Decided hero={hero} label={status.label} tone={status.tone} explanation={op.explanation} />;
  }

  return (
    <>
      <section className="mt-2 text-center" aria-labelledby="approve-title">
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
          <Tone tone="wait">{canDecide ? "Tu agente te pide permiso" : "Esperando a su dueño"}</Tone>
          {op.approvalExpiresAt ? (
            <span className="text-sm text-wait">
              <TimeLeft until={op.approvalExpiresAt} />
            </span>
          ) : null}
        </div>
        <h1 id="approve-title" className="mt-6 text-[15px] font-medium text-ink-2">
          {hero.verb}
        </h1>
        {hero.amount ? (
          <p className="num mt-1 text-[44px] leading-none font-semibold tracking-tight text-ink sm:text-[52px]">{hero.amount}</p>
        ) : null}
        {hero.to ? <Recipient name={hero.to} tag={hero.tag} /> : null}
        <p className="mt-3 text-sm text-ink-2">Te lo propuso el {timeOf(op.createdAt, account.timezone)}</p>
      </section>

      <dl className="mt-6 divide-y divide-line rounded-2xl border border-line bg-surface">
        <div className="px-4 py-4">
          <dt className="text-sm font-medium text-ink-2">Por qué te pregunta</dt>
          <dd className="mt-1 text-[15px] leading-6 text-ink">{blocks.why}</dd>
        </div>
        {op.agentReason ? (
          <div className="px-4 py-4">
            <dt className="text-sm font-medium text-ink-2">Lo que dijo tu agente</dt>
            <dd className="mt-1 text-[15px] leading-6 text-ink">
              <q>{op.agentReason}</q>
              <span className="mt-1 block text-sm text-ink-2">Son sus palabras: las cifras salen del registro, no de él.</span>
            </dd>
          </div>
        ) : null}
        <div className="px-4 py-4">
          <dt className="text-sm font-medium text-ink-2">Detalle de la plata</dt>
          <dd className="num mt-1 text-[15px] leading-6 text-ink">{blocks.money}</dd>
        </div>
      </dl>

      {canDecide ? (
        <>
          <ul className="mt-4 grid gap-1.5 text-sm leading-6 text-ink-2">
            <li>
              <span className="font-medium text-ink">Si apruebas,</span> sale ahora. Antes se revisan otra vez tus límites con el precio de
              ese momento.
            </li>
            <li>
              <span className="font-medium text-ink">Si rechazas,</span> no se mueve nada.
            </li>
          </ul>
          <div className="flex-1" />
          <ApprovalActions operationId={op.id} approveLabel={hero.amount ? `Aprobar ${hero.amount}` : "Aprobar"} />
        </>
      ) : (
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
      )}
    </>
  );
}

function Recipient({ name, tag }: { name: string; tag: string | null }) {
  const initial = name.replace(/^@/, "").charAt(0).toUpperCase() || "?";
  return (
    <p className="mt-4 inline-flex items-center gap-2.5 rounded-full border border-line bg-surface py-1.5 pr-4 pl-1.5 text-left">
      <span aria-hidden className="grid size-8 place-items-center rounded-full bg-accent-tint text-sm font-semibold text-accent">
        {initial}
      </span>
      <span className="leading-tight">
        <span className="sr-only">Para </span>
        <span className="block text-[15px] font-medium text-ink">{name}</span>
        {tag ? <span className="block text-xs text-ink-2">{tag}</span> : null}
      </span>
    </p>
  );
}

/** After the decision (or for one already decided): what happened, big, and where it lives now. */
function Decided({ hero, label, tone, explanation }: { hero: Hero; label: string; tone: StatusTone; explanation: string }) {
  const ring = { done: "bg-accent-tint text-accent", wait: "bg-wait-tint text-wait", stop: "bg-stop-tint text-stop", quiet: "bg-line text-ink-2" }[tone];
  return (
    <section className="mt-6 pb-16 text-center" aria-labelledby="decided-title">
      <span aria-hidden className={`mx-auto grid size-16 place-items-center rounded-full ${ring}`}>
        <svg viewBox="0 0 24 24" fill="none" className="size-8">
          {tone === "done" ? (
            <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          ) : tone === "wait" ? (
            <path d="M12 7v5l3 2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          ) : (
            <path d="M7 7l10 10M17 7L7 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          )}
        </svg>
      </span>
      <h1 id="decided-title" className="mt-4 text-[26px] leading-tight font-semibold tracking-tight text-balance text-ink">
        {label}
      </h1>
      <p className="num mt-1 text-[15px] text-ink-2">
        {hero.verb}
        {hero.amount ? ` ${hero.amount}` : ""}
        {hero.to ? ` a ${hero.to}` : ""}
      </p>
      <p className="mt-6 rounded-2xl border border-line bg-surface px-4 py-4 text-left text-[15px] leading-6 text-ink">{explanation}</p>
      <p className="mt-3 text-sm leading-6 text-ink-2">Quedó guardado en tu actividad, con esta misma explicación.</p>
      <div className="mt-6 grid gap-2">
        <Link
          href="/#actividad"
          className="btn-press inline-flex h-12 w-full items-center justify-center rounded-xl bg-accent text-base font-semibold text-accent-ink no-underline hover:bg-accent-hover"
        >
          Ver tu actividad
        </Link>
        <Link
          href="/simulador"
          className="btn-press inline-flex h-12 w-full items-center justify-center rounded-xl border border-line-strong bg-surface text-base font-medium text-ink no-underline hover:bg-paper"
        >
          Volver al simulador
        </Link>
      </div>
    </section>
  );
}

function ApprovalSkeleton() {
  return (
    <div className="mt-4 flex flex-col items-center" aria-busy="true" aria-label="Cargando la operación">
      <Skeleton className="h-7 w-48 rounded-full" />
      <Skeleton className="mt-8 h-12 w-56" />
      <Skeleton className="mt-4 h-11 w-44 rounded-full" />
      <Skeleton className="mt-8 h-56 w-full rounded-2xl" />
    </div>
  );
}
