"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { Tone } from "@/components/ui";
import type { OperationStatus } from "@/services/contracts";

// One form = one server action. The result (error, confirmation or the operation it produced)
// is announced right under the button, in a live region, so a screen reader hears it too.

export type ActionResult = {
  operationId: string;
  status: OperationStatus;
  label: string;
  tone: "wait" | "done" | "stop" | "quiet";
  explanation: string;
};

/** `results`: what the engine decided, in order (the simulator can produce more than one). */
export type ActionState = { error: string | null; done: string | null; results?: ActionResult[] };

export const IDLE: ActionState = { error: null, done: null, results: [] };

type Variant = "primary" | "secondary" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-accent-ink font-semibold hover:bg-accent-hover",
  secondary: "border border-line-strong bg-surface text-ink font-medium hover:bg-paper",
  danger: "border border-stop/40 bg-surface text-stop font-medium hover:bg-stop-tint",
};

/** Belo's main action is a pill (docs/DESIGN.md); a height in `extra` replaces the default one. */
export function buttonClass(variant: Variant = "secondary", extra = "") {
  const shape = variant === "primary" ? "rounded-full" : "rounded-control";
  const height = /(^|\s)h-/.test(extra) ? "" : variant === "primary" ? "h-12" : "h-11";
  return `btn-press inline-flex ${height} items-center justify-center ${shape} px-4 text-[15px] disabled:opacity-60 ${VARIANTS[variant]} ${extra}`;
}

export function ActionForm({
  action,
  label,
  pendingLabel,
  variant = "secondary",
  fields,
  children,
  className = "",
  buttonExtra = "w-full",
}: {
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  label: string;
  pendingLabel: string;
  variant?: Variant;
  /** Hidden fields sent with the form. */
  fields?: Record<string, string>;
  /** Visible inputs, rendered above the button. */
  children?: ReactNode;
  className?: string;
  buttonExtra?: string;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);

  return (
    <form action={formAction} className={className}>
      {fields
        ? Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)
        : null}
      {children}
      <button type="submit" disabled={pending} className={buttonClass(variant, buttonExtra)}>
        {pending ? pendingLabel : label}
      </button>
      <div aria-live="polite" className="empty:hidden">
        {state.error ? (
          <p role="alert" className="mt-2 rounded-lg bg-stop-tint px-3 py-2 text-sm text-stop">
            {state.error}
          </p>
        ) : null}
        {state.done ? <p className="mt-2 text-sm text-accent">{state.done}</p> : null}
        {state.results?.map((r) => <ResultCard key={r.operationId} result={r} />)}
      </div>
    </form>
  );
}

function ResultCard({ result }: { result: ActionResult }) {
  return (
    <div className="mt-3 rounded-xl border border-line bg-paper px-3 py-3">
      <Tone tone={result.tone}>{result.label}</Tone>
      <p className="mt-2 text-sm leading-6 text-ink">{result.explanation}</p>
      {/* Every result says where to go next: decide it (step 3) or read it in the activity. */}
      {result.status === "pending_approval" ? (
        <Link
          href={`/aprobar/${result.operationId}`}
          className={buttonClass("primary", "mt-3 h-12 w-full no-underline")}
        >
          Paso 3: revisar y decidir
        </Link>
      ) : (
        <Link href="/#actividad" className="mt-2 inline-flex h-11 items-center text-[15px] font-medium text-accent">
          Verlo en tu actividad
        </Link>
      )}
    </div>
  );
}
