import type { Metadata } from "next";
import { Suspense } from "react";
import { addRecipient, chooseTemplate, removeRecipient, revokeMandate } from "@/app/mandato/actions";
import { ActionForm } from "@/components/action-form";
import { OwnDemoNotice } from "@/components/demo-account";
import { PageShell, Sheet } from "@/components/page-shell";
import { SectionTitle, Skeleton, Tone } from "@/components/ui";
import { TEMPLATES } from "@/domain/engine/templates";
import { describeRules } from "@/lib/mandate-rules";
import { timeOf } from "@/lib/present";
import { currentAccount } from "@/server/current-account";
import { getServices } from "@/services";

// /mandato (docs/arquitectura.md §8): the template and its rules in plain language, the allowed
// recipients and the expiry. The person changes the template, edits recipients or revokes everything.

export const metadata: Metadata = { title: "Tu mandato · Mandatos para Belo" };

export default function MandatePage() {
  return (
    <PageShell title="Tu mandato" lead="Lo que tu agente puede hacer con tu plata, con qué límites y hasta cuándo. Solo tú lo cambias.">
      <Suspense fallback={<MandateSkeleton />}>
        <MandateContent />
      </Suspense>
    </PageShell>
  );
}

async function MandateContent() {
  const { accountId, shared } = await currentAccount();
  const overview = await getServices().getAccountOverview(accountId);
  const { account, mandate } = overview;
  const revoked = mandate.status === "revoked";
  const rules = describeRules(mandate.rules, account.baseCurrency);

  return (
    <>
      {shared ? <OwnDemoNotice why="Para cambiar el mandato, crea tu propia cuenta: así no le cambias la demo a nadie." /> : null}

      <section className="mt-8">
        <SectionTitle aside={`Versión ${mandate.version}`}>{TEMPLATES[mandate.template].name}</SectionTitle>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {revoked ? <Tone tone="stop">Revocado</Tone> : <Tone tone="done">Vigente</Tone>}
          {mandate.expiresAt && !revoked ? (
            <span className="text-sm text-ink-2">Vence el {timeOf(mandate.expiresAt, account.timezone)}</span>
          ) : null}
        </div>
        {revoked ? (
          <p className="mt-3 max-w-prose text-[15px] leading-6 text-ink-2">
            Tu agente no puede mover plata: toda propuesta sale frenada. Elige una plantilla abajo para volver a firmar.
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
                  {shared ? null : (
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

        {shared ? null : (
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
        <SectionTitle>Cambiar de plantilla</SectionTitle>
        <p className="mb-3 max-w-prose text-sm leading-6 text-ink-2">
          Cambiarla crea una versión nueva del mandato. Tus destinatarios se mantienen.
        </p>
        <ul className="grid gap-3">
          {Object.values(TEMPLATES).map((t) => {
            const current = t.id === mandate.template && !revoked;
            return (
              <li key={t.id}>
                <Sheet className={`px-4 py-4 ${current ? "border-accent/50" : ""}`}>
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-[15px] font-semibold text-ink">{t.name}</h3>
                    {current ? <span className="text-sm text-accent">La que tienes</span> : null}
                  </div>
                  <p className="mt-1 text-sm leading-6 text-ink-2">{t.summary}</p>
                  {current || shared ? null : (
                    <ActionForm
                      action={chooseTemplate}
                      fields={{ template: t.id }}
                      label={`Usar ${t.name}`}
                      pendingLabel="Cambiando…"
                      className="mt-3"
                    />
                  )}
                </Sheet>
              </li>
            );
          })}
        </ul>
        {/* TODO Eliud: show "antes y después" in plain language before confirming a template change
            (docs/arquitectura.md §6 D), reusing describeRules() on both rule sets. */}
      </section>

      {/* TODO Eliud: historial de versiones. The contract (src/services/contracts.ts) has no method to
          list past mandate versions yet: it needs a `contrato` PR with the MCP lane. */}

      {revoked || shared ? null : (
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
