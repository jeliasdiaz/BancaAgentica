import type { Metadata } from "next";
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
        Desde este navegador podrás aprobar, rechazar y descongelar. Hazlo solo en tu celular, nunca en un navegador que
        maneje un agente.
      </p>
      <OwnerEntry />
    </main>
  );
}
