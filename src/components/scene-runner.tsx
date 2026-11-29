"use client";

import Link from "next/link";
import { useActionState } from "react";
import { buttonClass, IDLE, type ActionResult, type ActionState } from "@/components/action-form";
import { Tone } from "@/components/ui";

// One scene of the guided simulator: the order (or the event), one big button, and then what the
// engine decided, with its label, one line of "why" and the way on. The engine decides on the server;
// this component only shows it (docs/pitch.md §2).

export function SceneRunner({
  action,
  fields,
  button,
  pendingLabel,
  nextHref,
  nextLabel,
  readOnly,
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  fields: Record<string, string>;
  button: string;
  pendingLabel: string;
  nextHref: string;
  nextLabel: string;
  readOnly: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const results = state.results ?? [];
  const ran = results.length > 0;

  return (
    <div>
      {readOnly ? null : ran ? null : (
        <form action={formAction}>
          {Object.entries(fields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <button type="submit" disabled={pending} className={buttonClass("primary", "h-14 w-full text-base")}>
            {pending ? pendingLabel : button}
          </button>
        </form>
      )}

      <div aria-live="polite" className="empty:hidden">
        {state.error ? (
          <p role="alert" className="mt-3 rounded-lg bg-stop-tint px-3 py-2 text-sm text-stop">
            {state.error}
          </p>
        ) : null}
        {ran ? (
          <section aria-label="Lo que decidieron tus reglas" className="mt-1">
            <p className="text-sm font-medium text-ink-2">Lo que pasó</p>
            <ul className="mt-2 grid gap-2">
              {results.map((r) => (
                <SceneOutcome key={r.operationId} result={r} />
              ))}
            </ul>
          </section>
        ) : null}
      </div>

      {ran || readOnly ? (
        <div className="mt-4 grid gap-2">
          {results.find((r) => r.status === "pending_approval") ? (
            <Link
              href={`/aprobar/${results.find((r) => r.status === "pending_approval")?.operationId}`}
              className={buttonClass("primary", "h-14 w-full text-base no-underline")}
            >
              Decidir tú: aprobar o rechazar
            </Link>
          ) : null}
          <Link
            href={nextHref}
            className={buttonClass(
              results.some((r) => r.status === "pending_approval") ? "secondary" : "primary",
              "h-14 w-full text-base no-underline",
            )}
          >
            {nextLabel}
          </Link>
        </div>
      ) : null}
    </div>
  );
}

function SceneOutcome({ result }: { result: ActionResult }) {
  return (
    <li
      className={`rounded-card border px-4 py-4 ${result.status === "pending_approval" ? "border-wait/40 bg-wait-tint" : "border-line bg-paper"}`}
    >
      {/* Bigger than the usual chip: this label is what the home's step 3 tells the person to look for. */}
      <div className="[&>span]:px-3 [&>span]:py-1.5 [&>span]:text-[15px] [&>span]:font-semibold">
        <Tone tone={result.tone}>{result.label}</Tone>
      </div>
      <p className="mt-2 text-[15px] leading-6 text-ink">
        <span className="font-semibold">Por qué: </span>
        {result.explanation}
      </p>
    </li>
  );
}
