"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * A visitor's own seeded account, where they are the person who decides. With `then`, the browser
 * goes there once the account exists (the tour sends people straight to step 1); otherwise the
 * current page re-renders as theirs.
 */
export function CreateSandbox({
  then,
  label = "Crear mi cuenta de demo",
  onCreated,
}: {
  then?: string;
  label?: string;
  onCreated?: () => void;
}) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "creating" | "error">("idle");

  async function create() {
    setState("creating");
    const res = await fetch("/api/demo", { method: "POST" }).catch(() => null);
    if (!res?.ok) return setState("error");
    if (then) {
      onCreated?.();
      router.push(then);
      return;
    }
    router.refresh();
    setState("idle");
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={create}
        disabled={state === "creating"}
        className="btn-press h-12 w-full rounded-xl bg-accent text-base font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-60"
      >
        {state === "creating" ? "Creando tu cuenta…" : label}
      </button>
      {state === "error" ? (
        <p role="alert" className="mt-2 text-sm text-stop">
          No se pudo crear. Espera un minuto y vuelve a intentarlo.
        </p>
      ) : null}
    </div>
  );
}
