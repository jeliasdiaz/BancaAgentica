import Decimal from "decimal.js";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { addRecipient, chooseTemplate, removeRecipient, revokeMandate } from "@/app/mandato/actions";
import { ActionForm } from "@/components/action-form";
import { OwnDemoNotice } from "@/components/demo-account";
import { PageShell, Sheet } from "@/components/page-shell";
import { ChevronRight, SectionTitle, Skeleton, Tone } from "@/components/ui";
import { rulesFromTemplate, TEMPLATES } from "@/domain/engine/templates";
import { describeRules, diffRules, type RuleChange } from "@/lib/mandate-rules";
import { formatAmount } from "@/domain/money";
import { currentAccount } from "@/server/current-account";
import { getServices } from "@/services";

// /mandato (docs/arquitectura.md §8): the template and its rules in plain language, the allowed
// recipients and the expiry. The person changes the template, edits recipients or revokes everything.

// Any fixed date: the preview compares rules, and the expiry is not one of the lines it shows.
const RULES_DATE = new Date(0);

export const metadata: Metadata = { title: "Tus reglas · Mandatos para Belo" };

export default function MandatePage() {
  return (
    <PageShell
      step="Paso 1 de 3"
      title="Tus reglas"
      lead="Tu mandato es el permiso que le das a tu agente: cuánto puede pagar solo, a quién y hasta cuándo. Solo tú lo cambias."
    >
      <Suspense fallback={<MandateSkeleton />}>
        <MandateContent />
      </Suspense>
    </PageShell>
  );
}

async function MandateContent() {
  const { accountId, canDecide } = await currentAccount();
  const readOnly = !canDecide;
  const overview = await getServices().getAccountOverview(accountId);
  const { account, mandate } = overview;
  const revoked = mandate.status === "revoked";
  const rules = describeRules(mandate.rules, account.baseCurrency);
  const money = (amount: string) => formatAmount(amount, account.baseCurrency);
  const perOp = mandate.rules.auto_limit.outbound_per_operation;
  const perDay = mandate.rules.auto_limit.outbound_per_day;
  const nothingAlone = new Decimal(perOp).isZero() && new Decimal(perDay).isZero();

  return (
    <>
      {readOnly ? <OwnDemoNotice why="Para cambiar el mandato, crea tu propia cuenta: así no le cambias la demo a nadie." /> : null}

      <section className="mt-8" aria-labelledby="reglas-title">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h2 id="reglas-title" className="text-[15px] font-semibold text-ink">
            Nivel «{TEMPLATES[mandate.template].name}»
          </h2>
          {revoked ? <Tone tone="stop">Revocado</Tone> : <Tone tone="done">Vigente · versión {mandate.version}</Tone>}
        </div>
        {revoked ? (
          <p className="mt-3 max-w-prose text-[15px] leading-6 text-ink-2">
            Tu agente no puede mover plata: toda propuesta sale frenada. Elige un nivel abajo para volver a firmar.
          </p>
        ) : null}

        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          <RuleCard
            n={1}
            question="¿Cuánto puede pagar solo?"
            big={nothingAlone ? "Nada" : money(perOp)}
            small={
              nothingAlone
                ? "Cada peso que salga a otros te lo pregunta antes."
                : `por pago, y hasta ${money(perDay)} al día. Si es más, te pide permiso.`
            }
          />
          <RuleCard
            n={2}
            question="¿A quién le puede pagar?"
            big={mandate.recipients.length === 1 ? "1 persona" : `${mandate.recipients.length} personas`}
            small="Solo a tu lista. Alguien nuevo sale frenado, aunque sea poca plata."
            href="#destinatarios"
            hrefLabel="Ver la lista"
          />
          <RuleCard
            n={3}
            question="¿Hasta cuándo?"
            big={revoked ? "Revocado" : mandate.expiresAt ? dateOf(mandate.expiresAt, account.timezone) : "Sin fecha"}
            small={revoked ? "Ya no tiene permisos." : "Ese día se le acaba el permiso, hasta que firmes de nuevo."}
          />
          <RuleCard
            n={4}
            question="¿Hasta dónde, ni con tu permiso?"
            big={money(mandate.rules.hard_limit.outbound_per_month)}
            small="al mes. De ahí no pasa, aunque tú lo apruebes."
          />
        </ul>

        <details className="group mt-3 rounded-card border border-line bg-surface">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 text-[15px] font-medium text-ink">
            Todas las reglas, con la letra pequeña
            <ChevronRight className="rotate-90 text-ink-2 transition-transform group-open:-rotate-90 motion-reduce:transition-none" />
          </summary>
          <dl className="divide-y divide-line border-t border-line">
            {rules.map((line) => (
              <div key={line.label} className="px-4 py-3.5">
                <dt className="text-sm font-medium text-ink-2">{line.label}</dt>
                <dd className="num mt-1 text-[15px] leading-6 text-ink">{line.value}</dd>
              </div>
            ))}
          </dl>
        </details>
      </section>

      <section id="destinatarios" className="mt-10 scroll-mt-4">
        <SectionTitle aside={`${mandate.recipients.length}`}>A quién le puede pagar</SectionTitle>
        <p className="mb-3 max-w-prose text-sm leading-6 text-ink-2">
          Tu agente solo le paga a esta lista. Un destinatario nuevo sale frenado, aunque el monto sea chico.
        </p>
        {mandate.recipients.length === 0 ? (
          <p className="rounded-card border border-dashed border-line-strong px-4 py-4 text-[15px] leading-6 text-ink-2">
            Todavía no hay nadie. Agrega a quien tu agente pueda pagar.
          </p>
        ) : (
          <Sheet>
            <ul className="divide-y divide-line">
              {mandate.recipients.map((r) => (
                <li key={r.belotag} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-medium text-ink">{r.displayName}</span>
                    <span className="block text-sm text-ink-2">@{r.belotag}</span>
                  </span>
                  {readOnly ? null : (
                    <ActionForm
                      action={removeRecipient}
                      fields={{ belotag: r.belotag }}
                      label="Quitar"
                      pendingLabel="Quitando…"
                      buttonExtra="h-10 px-3 text-sm"
                    />
                  )}
                </li>
              ))}
            </ul>
          </Sheet>
        )}

        {readOnly ? null : (
          <ActionForm action={addRecipient} label="Agregar destinatario" pendingLabel="Agregando…" className="mt-4">
            <div className="mb-3 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-sm font-medium text-ink-2">@belotag</span>
                <input
                  name="belotag"
                  required
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="internet-hogar"
                  className="mt-1 h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-ink-2/70"
                />
              </label>
              <label className="block">
                <span className="text-sm font-medium text-ink-2">Nombre para ti</span>
                <input
                  name="displayName"
                  required
                  maxLength={40}
                  autoComplete="off"
                  placeholder="Internet del hogar"
                  className="mt-1 h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-ink-2/70"
                />
              </label>
            </div>
          </ActionForm>
        )}
      </section>

      <section className="mt-10">
        <SectionTitle
          aside={
            <Link href="/empezar" className="inline-flex min-h-11 items-center font-medium text-accent">
              Hacer el test de perfil
            </Link>
          }
        >
          Cambiar de nivel
        </SectionTitle>
        <p className="mb-3 max-w-prose text-sm leading-6 text-ink-2">
          Cambiarlo crea una versión nueva del mandato. Tus destinatarios se mantienen.
        </p>
        <ul className="grid gap-3">
          {Object.values(TEMPLATES).map((t) => {
            const current = t.id === mandate.template && !revoked;
            return (
              <li key={t.id}>
                <Sheet className={`px-4 py-4 ${current ? "border-accent/50" : ""}`}>
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-[15px] font-semibold text-ink">{t.name}</h3>
                    {current ? <span className="text-sm text-accent">El que tienes</span> : null}
                  </div>
                  <p className="mt-1 text-sm leading-6 text-ink-2">{t.summary}</p>
                  {current ? null : <ChangePreview changes={diffRules(mandate.rules, rulesFromTemplate(t.id, RULES_DATE), account.baseCurrency)} />}
                  {current || readOnly ? null : (
                    <ActionForm
                      action={chooseTemplate}
                      fields={{ template: t.id }}
                      label={`Usar «${t.name}»`}
                      pendingLabel="Cambiando…"
                      className="mt-3"
                    />
                  )}
                </Sheet>
              </li>
            );
          })}
        </ul>
      </section>

      {/* TODO (needs contract): historial de versiones. src/services/contracts.ts has no method to list
          past mandate versions yet: it needs a `contrato` PR with the MCP lane. */}

      {revoked || readOnly ? null : (
        <section className="mt-12">
          <SectionTitle>Revocar todo</SectionTitle>
          <p className="mb-3 max-w-prose text-sm leading-6 text-ink-2">
            Tu agente deja de poder mover plata desde ya y lo que esperaba tu aprobación queda rechazado.
          </p>
          <ActionForm action={revokeMandate} label="Revocar el mandato" pendingLabel="Revocando…" variant="danger">
            <label className="mb-3 flex min-h-11 items-center gap-3 text-[15px] text-ink">
              <input type="checkbox" name="confirm" value="yes" required className="size-5 accent-[var(--stop)]" />
              Entiendo que mi agente se queda sin permisos
            </label>
          </ActionForm>
        </section>
      )}
    </>
  );
}

/** One rule as a question the person would ask, answered with one big figure and one line. */
function RuleCard({
  n,
  question,
  big,
  small,
  href,
  hrefLabel,
}: {
  n: number;
  question: string;
  big: string;
  small: string;
  href?: string;
  hrefLabel?: string;
}) {
  return (
    <li className="rounded-card border border-line bg-surface px-4 py-4">
      <p className="flex items-center gap-2 text-sm font-medium text-ink-2">
        <span aria-hidden className="num grid size-6 place-items-center rounded-full bg-accent-tint text-xs font-semibold text-accent">
          {n}
        </span>
        {question}
      </p>
      <p className="num mt-2 text-[26px] leading-tight font-semibold tracking-tight text-ink">{big}</p>
      <p className="mt-1 text-sm leading-6 text-ink-2">{small}</p>
      {href ? (
        <a href={href} className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-accent">
          {hrefLabel}
        </a>
      ) : null}
    </li>
  );
}

/** "26 de febrero de 2027": the day the mandate ends, without the hour. */
function dateOf(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat("es-CO", { timeZone: timezone, day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
}

/** "Antes y después" of switching to this template, in plain language (docs/arquitectura.md §6 D). */
function ChangePreview({ changes }: { changes: RuleChange[] }) {
  if (changes.length === 0) return null;
  return (
    <details className="group mt-3 rounded-xl border border-line">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-medium text-ink">
        Qué cambia ({changes.length})
        <ChevronRight className="rotate-90 text-ink-2 transition-transform group-open:-rotate-90 motion-reduce:transition-none" />
      </summary>
      <dl className="divide-y divide-line border-t border-line">
        {changes.map((c) => (
          <div key={c.label} className="px-3 py-3">
            <dt className="text-sm font-medium text-ink">{c.label}</dt>
            <dd className="num mt-1 grid gap-1 text-sm leading-6">
              <span className="text-ink-2">
                <span className="font-medium">Antes:</span> {c.before}
              </span>
              <span className="text-ink">
                <span className="font-medium">Después:</span> {c.after}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

function MandateSkeleton() {
  return (
    <div className="mt-8" aria-busy="true" aria-label="Cargando tu mandato">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="mt-4 h-72 w-full rounded-card" />
      <Skeleton className="mt-10 h-5 w-48" />
      <Skeleton className="mt-4 h-32 w-full rounded-card" />
    </div>
  );
}
