"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { chooseTemplate } from "@/app/mandato/actions";
import { ActionForm, buttonClass } from "@/components/action-form";
import { PersonaSprite } from "@/components/persona-sprite";
import { Tone } from "@/components/ui";
import type { TemplateId } from "@/domain/engine/rules";
import { QUIZ, scoreQuiz } from "@/domain/personas/personas";
import type { RuleLine } from "@/lib/mandate-rules";

// /empezar: four questions, one per screen, and a pixel character that changes with each answer.
// The result proposes a template; nothing changes until the person clicks "Usar este nivel".

type Answers = Record<string, string>;

export function ProfileQuiz({
  canDecide,
  currentTemplate,
  templateNames,
  rulesByTemplate,
  readOnlyNotice,
}: {
  canDecide: boolean;
  currentTemplate: TemplateId | null;
  templateNames: Record<TemplateId, string>;
  rulesByTemplate: Record<TemplateId, RuleLine[]>;
  /** Shown instead of the button when this browser may not decide (shared account). */
  readOnlyNotice: ReactNode;
}) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [done, setDone] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  // Move focus to the new question or the result, so keyboard and screen reader users follow along.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step, done]);

  const answered = Object.keys(answers).length;
  const leader = answered === 0 ? null : scoreQuiz(answers).persona;

  if (done && leader) {
    const template = leader.template;
    const isCurrent = template === currentTemplate;
    return (
      <section className="mt-6" aria-labelledby="result-title">
        <div className="flex flex-col items-center rounded-2xl border border-line bg-surface px-4 pt-6 pb-5 text-center">
          <PersonaSprite
            traits={leader.sprite.traits}
            color={leader.sprite.color}
            name={leader.name}
            changeKey={leader.id}
            className="size-40"
          />
          <h2 id="result-title" ref={headingRef} tabIndex={-1} className="mt-4 text-[26px] leading-tight font-semibold tracking-tight">
            Eres {leader.name}
          </h2>
          <p className="mt-1 max-w-prose text-[15px] leading-6 text-ink-2">{leader.tagline}</p>
        </div>

        <div className="mt-4 rounded-2xl border border-accent/40 bg-accent-tint px-4 py-4">
          <p className="text-sm font-medium text-accent">Tu nivel</p>
          <p className="mt-0.5 text-[20px] leading-tight font-semibold tracking-tight text-ink">«{templateNames[template]}»</p>
          <p className="mt-2 text-[15px] leading-6 text-ink">{leader.why}</p>
          <p className="mt-2 text-sm leading-6 text-ink-2">Tu perfil es cómo usas tu plata; el nivel es cuánto le dejas hacer a tu agente.</p>
        </div>

        <div className="mt-4 grid gap-3">
          {!canDecide ? (
            readOnlyNotice
          ) : isCurrent ? (
            // After "Usar este nivel" the page re-renders here: say it took, and hand over step 2.
            <>
              <p role="status" className="rounded-xl border border-line bg-surface px-4 py-3 text-[15px] leading-6 text-ink">
                Listo, paso 1 hecho: tu agente ya sigue el nivel «{templateNames[template]}».
              </p>
              <Link href="/simulador" className={buttonClass("primary", "h-12 w-full no-underline")}>
                Paso 2: haz que tu agente pida algo
              </Link>
              <p className="text-sm leading-6 text-ink-2">En el simulador eliges un pedido y ves si sale solo, te pide permiso o se frena.</p>
            </>
          ) : (
            <>
              <ActionForm
                action={chooseTemplate}
                fields={{ template }}
                label="Usar este nivel"
                pendingLabel="Guardando tus reglas…"
                variant="primary"
                buttonExtra="w-full h-12"
              />
              <p className="text-sm leading-6 text-ink-2">Después sigue el paso 2: ponerlo a prueba en el simulador.</p>
            </>
          )}
        </div>

        <h3 className="mt-8 mb-2 text-[15px] font-semibold text-ink">Qué hace tu agente con este nivel</h3>
        <dl className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {rulesByTemplate[template].map((line) => (
            <div key={line.label} className="px-4 py-3">
              <dt className="text-sm font-medium text-ink-2">{line.label}</dt>
              <dd className="num mt-1 text-[15px] leading-6 text-ink">{line.value}</dd>
            </div>
          ))}
        </dl>

        {leader.futureAdjustments.length > 0 ? (
          <>
            <div className="mt-8 mb-2 flex items-center gap-2">
              <h3 className="text-[15px] font-semibold text-ink">Lo que tendría tu nivel a la medida</h3>
              <Tone tone="quiet">Próximamente</Tone>
            </div>
            <ul className="grid gap-2 rounded-2xl border border-dashed border-line-strong px-4 py-3 text-[15px] leading-6 text-ink-2">
              {leader.futureAdjustments.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className="mt-2 text-sm leading-6 text-ink-2">Hoy tus reglas son las del nivel «{templateNames[template]}», sin estos ajustes.</p>
          </>
        ) : null}

        <div className="mt-8 grid gap-3">
          {canDecide ? (
            <Link href="/mandato" className={buttonClass("secondary", "w-full no-underline")}>
              Ver o ajustar tus reglas
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setAnswers({});
              setStep(0);
              setDone(false);
            }}
            className={buttonClass("secondary", "w-full")}
          >
            Hacer el test otra vez
          </button>
        </div>
      </section>
    );
  }

  const question = QUIZ[step];
  const selected = answers[question.id];
  const last = step === QUIZ.length - 1;

  function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    if (last) setDone(true);
    else setStep(step + 1);
  }

  return (
    <section className="mt-6">
      <div className="flex items-center justify-between text-sm text-ink-2">
        <span>
          Pregunta {step + 1} de {QUIZ.length}
        </span>
        {leader ? <span>Vas para {leader.name}</span> : null}
      </div>
      <div
        role="progressbar"
        aria-label="Avance del test"
        aria-valuemin={0}
        aria-valuemax={QUIZ.length}
        aria-valuenow={answered}
        aria-valuetext={`${answered} de ${QUIZ.length} respondidas`}
        className="mt-2 h-2 overflow-hidden rounded-full bg-line"
      >
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-300 ease-out motion-reduce:transition-none"
          style={{ width: `${(answered / QUIZ.length) * 100}%` }}
        />
      </div>

      <div className="mt-6 flex justify-center">
        <PersonaSprite
          traits={leader?.sprite.traits ?? []}
          color={leader?.sprite.color}
          name={leader?.name ?? null}
          changeKey={leader?.id ?? "base"}
          className="size-32"
        />
      </div>

      <form onSubmit={next} className="mt-6">
        <fieldset>
          <legend className="w-full">
            <h2 ref={headingRef} tabIndex={-1} className="text-[22px] leading-tight font-semibold tracking-tight text-balance">
              {question.text}
            </h2>
          </legend>
          <div className="mt-4 grid gap-2">
            {question.options.map((option) => {
              const checked = selected === option.id;
              return (
                <label
                  key={option.id}
                  className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-[15px] leading-snug transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus)] ${
                    checked ? "border-accent bg-accent-tint text-ink" : "border-line-strong bg-surface text-ink hover:bg-paper"
                  }`}
                >
                  <input
                    type="radio"
                    name={question.id}
                    value={option.id}
                    checked={checked}
                    onChange={() => setAnswers({ ...answers, [question.id]: option.id })}
                    className="size-5 shrink-0 accent-[var(--accent)] focus-visible:outline-none"
                  />
                  {option.label}
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="mt-6 grid grid-cols-[1fr_1.6fr] gap-3">
          <button
            type="button"
            onClick={() => setStep(step - 1)}
            disabled={step === 0}
            className={buttonClass("secondary", "h-12 disabled:invisible")}
          >
            Atrás
          </button>
          <button type="submit" disabled={!selected} className={buttonClass("primary", "h-12")}>
            {last ? "Ver mi perfil" : "Siguiente"}
          </button>
        </div>
      </form>
    </section>
  );
}
