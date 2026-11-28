"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** A visitor's own seeded account, where they are the person who decides. */
export function CreateSandbox() {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "creating" | "error">("idle");

  async function create() {
    setState("creating");
    const res = await fetch("/api/demo", { method: "POST" }).catch(() => null);
    if (!res?.ok) return setState("error");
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
        {state === "creating" ? "Creando…" : "Crear mi cuenta de demo"}
      </button>
      {state === "error" ? (
        <p role="alert" className="mt-2 text-sm text-stop">
          No se pudo crear. Espera un minuto y vuelve a intentarlo.
        </p>
      ) : null}
    </div>
  );
}
