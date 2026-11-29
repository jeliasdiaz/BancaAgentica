"use client";

import { useActionState, useState } from "react";
import { decideOperation, type DecisionState } from "@/app/actions";

/** The two choices, where the thumb lands. After deciding, the page re-renders with the result. */
export function ApprovalActions({ operationId, approveLabel = "Aprobar" }: { operationId: string; approveLabel?: string }) {
  const [state, action, pending] = useActionState<DecisionState, FormData>(decideOperation, { error: null });
  const [choice, setChoice] = useState<"approve" | "reject" | null>(null);

  return (
    <form
      action={action}
      className="sticky bottom-0 -mx-4 mt-8 border-t border-line bg-paper/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm"
    >
      <input type="hidden" name="operationId" value={operationId} />
      {state.error ? (
        <p role="alert" className="mb-3 rounded-lg bg-stop-tint px-3 py-2 text-sm text-stop">
          {state.error}
        </p>
      ) : null}
      <div className="grid grid-cols-[1fr_1.6fr] gap-3">
        <button
          type="submit"
          name="decision"
          value="reject"
          disabled={pending}
          onClick={() => setChoice("reject")}
          className="btn-press h-14 rounded-full border border-line-strong bg-surface text-base font-medium text-ink hover:bg-paper disabled:opacity-60"
        >
          {pending && choice === "reject" ? "Rechazando…" : "Rechazar"}
        </button>
        <button
          type="submit"
          name="decision"
          value="approve"
          disabled={pending}
          onClick={() => setChoice("approve")}
          className="num btn-press h-14 rounded-full bg-accent px-2 text-base font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-60"
        >
          {pending && choice === "approve" ? "Aprobando…" : approveLabel}
        </button>
      </div>
    </form>
  );
}
