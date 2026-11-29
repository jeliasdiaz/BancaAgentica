import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { chooseTemplate } from "@/app/mandato/actions";
import { resetDemo, runEvent, runOrder } from "@/app/simulador/actions";
import { EVENTS, expectationFor, levelName, SCENES, sceneExpectation, YIELD_NOTE, type Expectation, type Scene } from "@/app/simulador/scenarios";
import { ActionForm, buttonClass } from "@/components/action-form";
import { OwnDemoNotice } from "@/components/demo-account";
import { PageShell, Sheet } from "@/components/page-shell";
import { SceneRunner } from "@/components/scene-runner";
import { ChevronRight, Skeleton, Tone } from "@/components/ui";
import type { TemplateId } from "@/domain/engine/rules";
import { TEMPLATES } from "@/domain/engine/templates";
import { formatAmount } from "@/domain/money";
import { EXPECT_LABEL } from "@/lib/present";
import { currentAccount } from "@/server/current-account";
import { getServices } from "@/services";

// /simulador (docs/arquitectura.md §8, docs/pitch.md §2): a guided walk, one scene at a time
// (?escena=1..4, then ?escena=fin). The person plays the AI: each scene is what they would tell a
// real agent, the engine decides for real on their demo account, and the page says what and why.

export const metadata: Metadata = { title: "Simulador · Mandatos para Belo" };

type Step = Scene["slug"] | "fin";

function stepOf(raw: string | string[] | undefined): Step {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === "fin") return "fin";
  return SCENES.find((s) => s.slug === value)?.slug ?? "1";
}

/** The chip of a scene: the three verdicts, or the agent's brake for the odd charge. */
function sceneLabel(scene: Scene, expected: Expectation): string {
  return scene.run.type === "event" ? "Tu agente frena la tarjeta" : EXPECT_LABEL[expected.tone];
}

export default function SimulatorPage({ searchParams }: PageProps<"/simulador">) {
  return (
    <PageShell
      step="Paso 2 de 3"
      title="Mira a tu agente en acción"
      lead="Cuatro escenas cortas. En cada una le pides algo a tu agente y ves qué hacen tus reglas: lo dejan salir solo, te piden permiso o lo frenan."
    >
      <Suspense fallback={<SimulatorSkeleton />}>
        <SimulatorContent searchParams={searchParams} />
      </Suspense>
    </PageShell>
  );
}

async function SimulatorContent({ searchParams }: { searchParams: PageProps<"/simulador">["searchParams"] }) {
  const step = stepOf((await searchParams).escena);
  const { accountId, canDecide } = await currentAccount();
  const readOnly = !canDecide;
  const { account, card, mandate } = await getServices().getAccountOverview(accountId);
  const day = Number(new Intl.DateTimeFormat("en-US", { timeZone: account.timezone, day: "numeric" }).format(new Date()));
  const revoked = mandate.status === "revoked";
  const expect = (s: Scene) => sceneExpectation(s, mandate.template, mandate.rules, day, revoked);
  const scene = SCENES.find((s) => s.slug === step) ?? SCENES[0];

  return (
    <>
      {readOnly ? (
        <OwnDemoNotice why="El simulador mueve plata de mentira: hazlo en tu propia cuenta para no cruzarte con nadie." />
      ) : null}

      <SimulationNote />
      <SceneSteps current={step} />
      <LevelBar current={revoked ? null : mandate.template} readOnly={readOnly} />

      {step === "fin" ? (
        <Finale
          readOnly={readOnly}
          cardFrozen={card.status === "frozen"}
          rows={SCENES.map((s) => ({ scene: s, expected: expect(s) }))}
          template={mandate.template}
          yieldExpected={revoked ? null : expectationFor("yield", mandate.template, mandate.rules, day)}
        />
      ) : (
        <SceneCard key={step} scene={scene} expected={expect(scene)} cardFrozen={card.status === "frozen"} readOnly={readOnly} />
      )}
    </>
  );
}

/** What this page is, in one breath: you play the AI, the rules are real, the money is not. */
function SimulationNote() {
  return (
    <div className="mt-6 rounded-card border border-line bg-surface px-4 py-3.5">
      <p className="text-[15px] leading-6 text-ink">
        <span className="font-semibold">Aquí tú haces de IA.</span> Lo que pides es lo mismo que le diría una IA real conectada a tu
        cuenta (Claude, ChatGPT…), y tus reglas deciden igual. La plata es de mentira.
      </p>
      <Link href="/conectar" className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-accent">
        Prefiero conectar una IA de verdad
      </Link>
    </div>
  );
}

function SceneSteps({ current }: { current: Step }) {
  const index = current === "fin" ? SCENES.length : SCENES.findIndex((s) => s.slug === current);
  return (
    <nav aria-label="Escenas" className="mt-6">
      <p className="text-sm font-medium text-ink-2">
        {current === "fin" ? `Terminaste las ${SCENES.length} escenas` : `Escena ${index + 1} de ${SCENES.length}`}
      </p>
      <ol className="mt-2 grid grid-cols-4 gap-1.5">
        {SCENES.map((s, i) => (
          <li key={s.slug}>
            <Link
              href={`/simulador?escena=${s.slug}`}
              aria-current={s.slug === current ? "step" : undefined}
              aria-label={`Escena ${i + 1}: ${s.title}`}
              className="group flex min-h-11 flex-col justify-center gap-1.5 rounded-lg no-underline"
            >
              <span
                aria-hidden
                className={`block h-1.5 rounded-full transition-colors motion-reduce:transition-none ${
                  i < index ? "bg-accent" : i === index ? "bg-ink" : "bg-line-strong group-hover:bg-ink-2"
                }`}
              />
              <span aria-hidden className={`truncate text-xs ${i === index ? "font-semibold text-ink" : "text-ink-2"}`}>
                {s.title}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The rules the scenes run against, and a way to switch them without leaving the scene. */
function LevelBar({ current, readOnly }: { current: TemplateId | null; readOnly: boolean }) {
  return (
    <details className="group mt-4 rounded-card border border-line bg-surface">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2">
        <span className="min-w-0 text-[15px] leading-6 text-ink">
          <span className="text-ink-2">Tus reglas: </span>
          <span className="font-semibold">{current ? TEMPLATES[current].name : "revocadas"}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-accent">
          Cambiar
          <ChevronRight className="rotate-90 transition-transform group-open:-rotate-90 motion-reduce:transition-none" />
        </span>
      </summary>
      <div className="border-t border-line px-4 py-4">
        <p className="mb-3 text-sm leading-6 text-ink-2">
          Repite una escena con otro nivel y mira cómo cambia la respuesta.{" "}
          <Link href="/mandato" className="text-accent">
            Ver tus reglas en detalle
          </Link>
        </p>
        <div role="group" aria-label="Nivel de las reglas" className="grid gap-2">
          {Object.values(TEMPLATES).map((t) => {
            const isCurrent = t.id === current;
            return isCurrent || readOnly ? (
              <span
                key={t.id}
                aria-current={isCurrent ? "true" : undefined}
                className={`inline-flex min-h-11 items-center justify-between gap-2 rounded-xl px-4 py-2 text-[15px] leading-snug ${
                  isCurrent ? "bg-ink font-semibold text-paper" : "border border-line text-ink-2"
                }`}
              >
                {t.name}
                {isCurrent ? <span className="text-sm font-normal">El que tienes</span> : null}
              </span>
            ) : (
              <ActionForm key={t.id} action={chooseTemplate} fields={{ template: t.id }} label={`Usar «${t.name}»`} pendingLabel="Cambiando…" />
            );
          })}
        </div>
      </div>
    </details>
  );
}

function SceneCard({ scene, expected, cardFrozen, readOnly }: { scene: Scene; expected: Expectation; cardFrozen: boolean; readOnly: boolean }) {
  const i = SCENES.indexOf(scene);
  const next = SCENES[i + 1];
  const isEvent = scene.run.type === "event";

  return (
    <article aria-labelledby="scene-title" className="mt-6">
      <Sheet className="overflow-hidden">
        <div className="px-4 pt-5 pb-4">
          <p className="text-sm font-medium text-accent">Escena {i + 1}</p>
          <h2 id="scene-title" className="mt-0.5 text-[22px] leading-tight font-semibold tracking-tight text-balance text-ink">
            {scene.title}
          </h2>
          <p className="mt-2 text-[15px] leading-6 text-ink-2">{scene.story}</p>
        </div>

        <div className="border-t border-line bg-paper px-4 py-4">
          {scene.ask ? (
            <>
              <p className="text-sm font-medium text-ink-2">Tú le dices a tu agente</p>
              <p className="mt-1.5 inline-block max-w-[90%] rounded-card rounded-tl-md bg-ink px-4 py-2.5 text-[15px] leading-6 text-paper">
                {scene.ask}
              </p>
              <p className="mt-4 text-sm font-medium text-ink-2">Tu agente se lo propone a Belo</p>
            </>
          ) : (
            <p className="text-sm font-medium text-ink-2">Llega a tu tarjeta</p>
          )}
          <p className="num mt-1 text-[34px] leading-tight font-semibold tracking-tight text-ink">{formatAmount(scene.amount, "COLt")}</p>
          <p className="text-[15px] text-ink-2">
            {isEvent ? "de " : "para "}
            <span className="font-medium text-ink">{scene.to}</span>
          </p>
        </div>

        <div className="border-t border-line px-4 py-4">
          <p className="text-sm font-medium text-ink-2">Lo que deberían decir tus reglas</p>
          <div className="mt-1.5">
            <Tone tone={expected.tone}>{sceneLabel(scene, expected)}</Tone>
          </div>
          <p className="mt-1.5 text-sm leading-6 text-ink-2">{expected.text}</p>
          {isEvent && cardFrozen ? (
            <p className="mt-1.5 text-sm leading-6 text-wait">
              Tu tarjeta ya está congelada: el cobro va a salir rechazado.{" "}
              <Link href="/" className="text-accent">
                Descongélala en el inicio
              </Link>{" "}
              para verlo desde cero.
            </p>
          ) : null}
        </div>

        <div className="border-t border-line px-4 pt-4 pb-5">
          <SceneRunner
            action={scene.run.type === "order" ? runOrder : runEvent}
            fields={scene.run.type === "order" ? { order: scene.run.id } : { event: scene.run.id }}
            button={scene.button}
            pendingLabel="Tus reglas están decidiendo…"
            nextHref={next ? `/simulador?escena=${next.slug}` : "/simulador?escena=fin"}
            nextLabel={next ? `Siguiente escena: ${next.title}` : "Ver el resumen"}
            readOnly={readOnly}
          />
        </div>
      </Sheet>
    </article>
  );
}

function Finale({
  readOnly,
  cardFrozen,
  rows,
  template,
  yieldExpected,
}: {
  readOnly: boolean;
  cardFrozen: boolean;
  rows: { scene: Scene; expected: Expectation }[];
  template: TemplateId;
  yieldExpected: Expectation | null;
}) {
  const extraEvents = EVENTS.filter((e) => e.id !== "card-odd");

  return (
    <>
      <section className="mt-6" aria-labelledby="fin-title">
        <h2 id="fin-title" className="text-[22px] leading-tight font-semibold tracking-tight text-ink">
          Lo que viste
        </h2>
        <p className="mt-1 text-[15px] leading-6 text-ink-2">Mismo agente, respuestas distintas. Quien decide no es la IA: son tus reglas.</p>
        <Sheet className="mt-4">
          <ol className="divide-y divide-line">
            {rows.map(({ scene, expected }) => (
              <li key={scene.slug}>
                <Link
                  href={`/simulador?escena=${scene.slug}`}
                  className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 text-ink no-underline hover:bg-paper"
                >
                  <span className="min-w-0">
                    <span className="block text-[15px] font-medium">{scene.title}</span>
                    <span className="num block text-sm text-ink-2">
                      {formatAmount(scene.amount, "COLt")} · {scene.to}
                    </span>
                  </span>
                  <Tone tone={expected.tone}>{sceneLabel(scene, expected)}</Tone>
                </Link>
              </li>
            ))}
          </ol>
        </Sheet>
        <div className="mt-4 grid gap-2">
          <Link href="/" className={buttonClass("primary", "h-14 w-full text-base no-underline")}>
            Paso 3: decide lo que te pidió permiso
          </Link>
          <Link href="/simulador?escena=1" className={buttonClass("secondary", "h-12 w-full no-underline")}>
            Repetir con otro nivel
          </Link>
          <Link href="/conectar" className="inline-flex min-h-11 items-center justify-center text-[15px] font-medium text-accent">
            Hacerlo con una IA de verdad
          </Link>
        </div>
      </section>

      {readOnly ? null : (
        <details className="group mt-10 rounded-card border border-line bg-surface">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 text-[15px] font-medium text-ink">
            Más pruebas
            <ChevronRight className="rotate-90 text-ink-2 transition-transform group-open:-rotate-90 motion-reduce:transition-none" />
          </summary>
          <ul className="divide-y divide-line border-t border-line">
            <li className="px-4 py-4">
              <div className="flex items-center gap-2">
                <h3 className="text-[15px] font-semibold text-ink">Mover a rendimientos lo que sobra</h3>
                <span className="rounded-md bg-wait-tint px-1.5 py-0.5 text-xs font-semibold tracking-wide text-wait">SIMULADO</span>
              </div>
              {yieldExpected ? (
                <div className="mt-2">
                  <Tone tone={yieldExpected.tone}>{EXPECT_LABEL[yieldExpected.tone]}</Tone>
                  <p className="mt-1 text-sm leading-6 text-ink-2">
                    Con {levelName(template)}: {yieldExpected.text}
                  </p>
                </div>
              ) : null}
              <p className="mt-1 text-sm leading-6 text-ink-2">{YIELD_NOTE}</p>
              <ActionForm action={runOrder} fields={{ order: "yield" }} label="Pedírselo al agente" pendingLabel="Decidiendo…" className="mt-3" />
            </li>
            {extraEvents.map((event) => (
              <li key={event.id} className="px-4 py-4">
                <h3 className="text-[15px] font-semibold text-ink">{event.title}</h3>
                <p className="mt-1 text-sm leading-6 text-ink-2">{event.hint}</p>
                {event.type === "card" && cardFrozen ? (
                  <p className="mt-1 text-sm leading-6 text-wait">Tu tarjeta está congelada: este cobro saldría rechazado.</p>
                ) : null}
                <ActionForm action={runEvent} fields={{ event: event.id }} label="Que pase" pendingLabel="Enviando…" className="mt-3" />
              </li>
            ))}
            <li className="px-4 py-4">
              <h3 className="text-[15px] font-semibold text-ink">Empezar de nuevo</h3>
              <p className="mt-1 text-sm leading-6 text-ink-2">
                Vuelve tu cuenta de demo a los saldos y las reglas del inicio. Borra lo que hiciste aquí.
              </p>
              <ActionForm action={resetDemo} label="Reiniciar mi demo" pendingLabel="Reiniciando…" variant="danger" className="mt-3" />
            </li>
          </ul>
        </details>
      )}
    </>
  );
}

function SimulatorSkeleton() {
  return (
    <div className="mt-6" aria-busy="true" aria-label="Cargando el simulador">
      <Skeleton className="h-20 w-full rounded-card" />
      <Skeleton className="mt-6 h-11 w-full" />
      <Skeleton className="mt-6 h-96 w-full rounded-card" />
    </div>
  );
}
