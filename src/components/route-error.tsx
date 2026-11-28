"use client";

import Link from "next/link";
import { useEffect } from "react";
import { buttonClass } from "@/components/action-form";

/** What every inner route shows when its server part fails: say it plainly, offer a retry. */
export function RouteError({ error, reset, what }: { error: Error & { digest?: string }; reset: () => void; what: string }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-16">
      <section className="mt-16" role="alert">
        <h1 className="text-[26px] leading-tight font-semibold tracking-tight">No pudimos cargar {what}</h1>
        <p className="mt-2 max-w-prose text-[15px] leading-6 text-ink-2">
          No se movió plata. Vuelve a intentarlo; si sigue pasando, avísale al equipo.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={reset} className={buttonClass("primary")}>
            Reintentar
          </button>
          <Link href="/" className={buttonClass("secondary", "no-underline")}>
            Ir al inicio
          </Link>
        </div>
      </section>
    </main>
  );
}
