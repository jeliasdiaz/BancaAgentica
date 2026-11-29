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
import { timeOf } from "@/lib/present";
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
      lead="Tu mandato: lo que tu agente puede hacer con tu plata, con qué límites y hasta cuándo. Solo tú lo cambias."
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

  return (
    <>
      {readOnly ? <OwnDemoNotice why="Para cambiar el mandato, crea tu propia cuenta: así no le cambias la demo a nadie." /> : null}

      <section className="mt-8">
        <SectionTitle aside={`Versión ${mandate.version}`}>Nivel «{TEMPLATES[mandate.template].name}»</SectionTitle>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {revoked ? <Tone tone="stop">Revocado</Tone> : <Tone tone="done">Vigente</Tone>}
          {mandate.expiresAt && !revoked ? (
            <span className="text-sm text-ink-2">Vence el {timeOf(mandate.expiresAt, account.timezone)}</span>
          ) : null}
        </div>
        {revoked ? (
          <p className="mt-3 max-w-prose text-[15px] leading-6 text-ink-2">
            Tu agente no puede mover plata: toda propuesta sale frenada. Elige un nivel abajo para volver a firmar.
          </p>
        ) : null}
        <Sheet className="mt-4">
          <dl className="divide-y divide-line">
            {rules.map((line) => (
              <div key={line.label} className="px-4 py-3.5">
                <dt className="text-sm font-medium text-ink-2">{line.label}</dt>
                <dd className="num mt-1 text-[15px] leading-6 text-ink">{line.value}</dd>
              </div>
            ))}
          </dl>
        </Sheet>
      </section>

      <section className="mt-10">
        <SectionTitle aside={`${mandate.recipients.length}`}>Destinatarios permitidos</SectionTitle>
        <p className="mb-3 max-w-prose text-sm leading-6 text-ink-2">
          Tu agente solo le paga a esta lista. Un destinatario nuevo sale frenado, aunque el monto sea chico.
        </p>
        {mandate.recipients.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line-strong px-4 py-4 text-[15px] leading-6 text-ink-2">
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
      <Skeleton className="mt-4 h-72 w-full rounded-2xl" />
      <Skeleton className="mt-10 h-5 w-48" />
      <Skeleton className="mt-4 h-32 w-full rounded-2xl" />
    </div>
  );
}
