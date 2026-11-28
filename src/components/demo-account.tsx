"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { buttonClass } from "@/components/action-form";

/**
 * The shared demo account is everyone's (and the live demo's), so the pages that change things
 * ask for a sandbox of your own first. POST /api/demo creates it and sets the signed cookie.
 */
export function OwnDemoNotice({ why }: { why: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "creating" | "error">("idle");

  async function create() {
    setState("creating");
    try {
      const res = await fetch("/api/demo", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      if (!res.ok) throw new Error(String(res.status));
      router.refresh();
      setState("idle");
    } catch {
      setState("error");
    }
  }

  return (
    <div className="mt-6 rounded-2xl border border-wait/30 bg-wait-tint px-4 py-4">
      <p className="text-[15px] leading-6 text-ink">Estás en la cuenta de demo compartida. {why}</p>
      <button type="button" onClick={create} disabled={state === "creating"} className={buttonClass("primary", "mt-3 w-full")}>
        {state === "creating" ? "Creando tu cuenta…" : "Crear mi cuenta de demo"}
      </button>
      <div aria-live="polite">
        {state === "error" ? (
          <p role="alert" className="mt-2 text-sm text-stop">
            No pudimos crearla. Espera un minuto y vuelve a intentarlo.
          </p>
        ) : null}
      </div>
    </div>
  );
}
