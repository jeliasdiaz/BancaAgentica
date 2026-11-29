import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { unfreezeCard } from "@/app/actions";
import { AutoRefresh } from "@/components/auto-refresh";
import { CreateSandbox } from "@/components/create-sandbox";
import { DemoSteps, type StepsProgress } from "@/components/demo-steps";
import { TOUR_COOKIE } from "@/components/tour-cookie";
import { TimeLeft } from "@/components/time-left";
import { ChevronRight, SectionTitle, Skeleton, Tone, Wordmark } from "@/components/ui";
import { formatAmount } from "@/domain/money";
import { blocksOf, statusOf, templateName, templateSummary, timeOf, titleOf } from "@/lib/present";
import { currentAccount } from "@/server/current-account";
import { getServices } from "@/services";

// Inicio (docs/arquitectura.md §8): one line on what this is and for whom. A visitor who may not
// decide here and has not seen the tour goes to /como-funciona (it sets TOUR_COOKIE when finished or
// skipped). Otherwise: what waits for the person, where they are in the 3-step demo path with one
// primary next step, then the card, balances, the mandate and the activity, explained from the record.

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-16">
      <header className="flex h-12 items-center">
        <Wordmark />
      </header>
      <section className="mt-6">
        <h1 className="text-[28px] leading-tight font-semibold tracking-tight text-balance">
          Deja que un agente de IA use tu cuenta de Belo, con reglas que pones tú
        </h1>
        <p className="mt-2 max-w-prose text-[15px] leading-6 text-ink-2">
          Tú decides qué hace solo, qué te tiene que preguntar y qué nunca puede hacer. Aquí lo pruebas con plata de
          mentira.{" "}
          <Link href="/como-funciona" className="font-medium text-accent">
            ¿Cómo funciona? Un minuto
          </Link>
        </p>
      </section>
      <Suspense fallback={<HomeSkeleton />}>
        <HomeContent />
      </Suspense>
    </main>
  );
}

async function HomeContent() {
  const store = await cookies();
  const { accountId, shared, canDecide } = await currentAccount();
  if (!store.has(TOUR_COOKIE) && !canDecide) redirect("/como-funciona");
  const overview = await getServices().getAccountOverview(accountId);
  const { account, balances, card, mandate, pendingApprovals, recentActivity } = overview;
  const pending = pendingApprovals.length;
  const activity = recentActivity.filter((op) => op.status !== "pending_approval").slice(0, 8);
  // Version 1 is the mandate the demo account was seeded with: nobody has chosen a level yet.
  const freshMandate = mandate.version === 1 && mandate.status !== "revoked";
  const progress = progressOf(freshMandate, recentActivity);
  const next = nextStep(progress.current, pendingApprovals[0]?.id);

  return (
    <>
      <AutoRefresh />
      <section className="mt-8">
        <p className="text-sm text-ink-2">
          {!shared ? "Tu cuenta de demo" : canDecide ? "Cuenta de demo compartida, tú decides" : "Cuenta de demo compartida, solo para mirar"}
        </p>
        <h2 className="mt-1 text-[20px] leading-tight font-semibold tracking-tight text-balance">
          {!canDecide
            ? "Para probarlo, crea tu cuenta de prueba"
            : pending > 0
              ? `Tu agente te pide permiso para ${pending === 1 ? "1 cosa" : `${pending} cosas`}`
              : progress.current === 4
                ? "Ya lo probaste todo"
                : `Vas en el paso ${progress.current} de 3`}
        </h2>
        {!canDecide ? (
          <div className="mt-2">
            <p className="max-w-prose text-[15px] leading-6 text-ink-2">
              Esta cuenta es de todos y aquí solo decide su dueño. La tuya se crea en un toque, con plata de mentira, y
              empiezas por el paso 1.
            </p>
            <CreateSandbox then="/empezar" label="Crear mi cuenta y empezar" />
            <Link href="/como-funciona" className="mt-2 inline-flex h-11 items-center text-[15px] font-medium text-accent">
              Ver otra vez cómo funciona
            </Link>
          </div>
        ) : (
          <>
            <StepBar progress={progress} />
            <p className="mt-3 max-w-prose text-[15px] leading-6 text-ink-2">{next.hint}</p>
            {pending === 0 ? (
              // One primary step: the first one not done yet.
              <Link
                href={next.href}
                className="btn-press mt-3 inline-flex h-12 w-full items-center justify-center rounded-xl bg-accent px-4 text-base font-semibold text-accent-ink no-underline hover:bg-accent-hover"
              >
                {next.label}
              </Link>
            ) : null}
          </>
        )}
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
                    {op.approvalExpiresAt ? <TimeLeft until={op.approvalExpiresAt} /> : "Te pide permiso"}
                  </span>
                </span>
                <span className="text-sm font-medium text-accent">{canDecide ? "Revisar" : "Ver"}</span>
                <ChevronRight className="text-ink-2" />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      <DemoSteps progress={canDecide ? progress : undefined} />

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
          Tus reglas: «{templateName(mandate.template)}»
        </SectionTitle>
        <p className="max-w-prose text-[15px] leading-6 text-ink-2">{templateSummary(mandate.template)}</p>
        <p className="mt-2 text-sm text-ink-2">
          Destinatarios permitidos: {mandate.recipients.map((r) => r.displayName).join(", ") || "ninguno"}.
        </p>
        <div className="mt-2 flex flex-wrap gap-x-5">
          <Link href="/mandato" className="inline-flex h-11 items-center text-[15px] font-medium text-accent">
            Ver o cambiar tus reglas
          </Link>
          <Link href="/empezar" className="inline-flex h-11 items-center text-[15px] font-medium text-accent">
            Hacer el test de perfil
          </Link>
        </div>
      </section>

      <section id="actividad" className="mt-10 scroll-mt-4">
        <SectionTitle>Actividad</SectionTitle>
        {activity.length > 0 ? (
          <p className="mb-3 max-w-prose text-sm leading-6 text-ink-2">Cada movimiento dice qué pasó y qué regla lo decidió.</p>
        ) : null}
        {activity.length === 0 ? (
          <p className="text-[15px] leading-6 text-ink-2">
            Todavía no hay movimientos. Lo que haga o pida tu agente queda aquí, con el porqué.{" "}
            <Link href="/simulador" className="text-accent">
              Empieza en el simulador
            </Link>
            .
          </p>
        ) : (
          <ul className="rounded-2xl border border-line bg-surface">
            {activity.map((op) => {
              const blocks = blocksOf(op, account, mandate.template);
              const status = statusOf(op.status, op.verdict, op.kind);
              return (
                <li key={op.id} className="border-b border-line px-4 py-3.5 last:border-b-0">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-[15px] leading-snug font-medium text-ink">{titleOf(op, mandate.recipients)}</p>
                    <span className="num shrink-0 pt-0.5 text-xs text-ink-2">{timeOf(op.createdAt, account.timezone)}</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <Tone tone={status.tone}>{status.label}</Tone>
                    {/* Yield moves only happen in the demo (PR #76): say so wherever they show up. */}
                    {op.kind === "yield_deposit" || op.kind === "yield_withdraw" ? (
                      <span className="rounded-md bg-wait-tint px-1.5 py-0.5 text-xs font-semibold tracking-wide text-wait">SIMULADO</span>
                    ) : null}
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
    </>
  );
}

type Activity = Awaited<ReturnType<ReturnType<typeof getServices>["getAccountOverview"]>>["recentActivity"];

/**
 * Where this account is in the demo path, read from its own record: 1 = a level chosen (the seeded
 * mandate is version 1), 2 = the agent asked for something, 3 = the person decided on a request.
 */
function progressOf(freshMandate: boolean, activity: Activity): StepsProgress {
  const done = [
    !freshMandate,
    activity.length > 0,
    activity.some((op) => op.status === "rejected" || (op.status === "executed" && op.verdict === "needs_approval")),
  ] as const;
  const first = done.indexOf(false);
  return { done, current: first === -1 ? 4 : ((first + 1) as 1 | 2 | 3) };
}

function nextStep(current: StepsProgress["current"], pendingId: string | undefined): { href: string; label: string; hint: string } {
  if (pendingId) {
    return { href: `/aprobar/${pendingId}`, label: "Paso 3: decide", hint: "Tus reglas no lo dejaron salir solo. Tócalo abajo y di sí o no." };
  }
  switch (current) {
    case 1:
      return {
        href: "/empezar",
        label: "Paso 1: elige tus reglas",
        hint: "Responde 4 preguntas y te proponemos qué puede hacer tu agente solo y qué te tiene que preguntar.",
      };
    case 2:
      return {
        href: "/simulador",
        label: "Paso 2: haz que tu agente pida algo",
        hint: "En el simulador eliges un pedido (pagar el arriendo, una factura con trampa…) y ves qué deciden tus reglas.",
      };
    case 3:
      return {
        href: "/simulador",
        label: "Paso 3: pide algo que necesite tu permiso",
        hint: "En el simulador, elige un pedido marcado «Te pide permiso». Después lo apruebas o lo rechazas aquí.",
      };
    default:
      return {
        href: "/conectar",
        label: "Conecta tu propia IA",
        hint: "Viste los tres caminos: sale sola, te pide permiso y frenada por tus reglas. Ahora prueba con una IA de verdad.",
      };
  }
}

/** Three segments, filled up to the steps already done. */
function StepBar({ progress }: { progress: StepsProgress }) {
  const doneCount = progress.done.filter(Boolean).length;
  return (
    <div
      role="progressbar"
      aria-label="Tu recorrido"
      aria-valuemin={0}
      aria-valuemax={3}
      aria-valuenow={doneCount}
      aria-valuetext={`${doneCount} de 3 pasos hechos`}
      className="mt-3 flex gap-1.5"
    >
      {progress.done.map((done, i) => (
        <span key={i} className={`h-1.5 flex-1 rounded-full ${done ? "bg-accent" : "bg-line"}`} />
      ))}
    </div>
  );
}

/** Ends a sentence with one period: times like "12:46 p. m." already carry theirs. */
function sentence(text: string): string {
  return text.endsWith(".") ? text : `${text}.`;
}

function HomeSkeleton() {
  return (
    <div className="mt-8" aria-busy="true" aria-label="Cargando tu cuenta">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="mt-3 h-8 w-64" />
      <Skeleton className="mt-8 h-20 w-full" />
      <Skeleton className="mt-10 h-28 w-full" />
      <Skeleton className="mt-10 h-36 w-full" />
    </div>
  );
}
