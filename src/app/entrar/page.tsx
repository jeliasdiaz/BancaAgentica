import type { Metadata } from "next";
import type { ReactNode } from "react";
import { OwnerEntry } from "@/components/owner-entry";
import { Wordmark } from "@/components/ui";

// /entrar#<OWNER_KEY>: the owner of the shared demo account opens this once on their phone. The key
// travels in the fragment, which browsers never send to the server.

export const metadata: Metadata = {
  title: "Entrar como dueño · Mandatos para Belo",
  robots: { index: false },
  referrer: "no-referrer",
};

export default function EnterPage() {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-16">
      <header className="flex h-12 items-center">
        <Wordmark />
      </header>
      <h1 className="mt-6 text-[28px] leading-tight font-semibold tracking-tight text-balance">
        Entrar como dueño de la cuenta demo
      </h1>
      <p className="mt-2 max-w-prose text-[15px] leading-6 text-ink-2">
        Así tu celular queda como el de la persona dueña: el único que aprueba lo que la IA pida.
      </p>
      <ol className="mt-6 grid gap-3">
        <EnterStep n={1} title="Ábrelo en tu celular">
          Nunca en un navegador que maneje una IA: quien entra aquí puede aprobar pagos.
        </EnterStep>
        <EnterStep n={2} title="Pon la llave de dueño">
          Es el código secreto que te dio el equipo. Si abriste el enlace completo, entra solo y no tienes que escribir nada.
        </EnterStep>
        <EnterStep n={3} title="Listo: tú decides">
          Desde este celular apruebas, rechazas y descongelas la tarjeta.
        </EnterStep>
      </ol>
      <OwnerEntry />
    </main>
  );
}

function EnterStep({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3 rounded-card border border-line bg-surface px-4 py-3.5">
      <span aria-hidden className="num mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-ink text-sm text-paper">
        {n}
      </span>
      <span>
        <span className="block text-[15px] font-semibold text-ink">
          <span className="sr-only">Paso {n}: </span>
          {title}
        </span>
        <span className="mt-0.5 block text-sm leading-6 text-ink-2">{children}</span>
      </span>
    </li>
  );
}
