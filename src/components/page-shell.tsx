import Link from "next/link";
import type { ReactNode } from "react";
import { StepTag } from "@/components/demo-steps";
import { ArrowLeft } from "@/components/ui";

// The frame of every inner page: back to Inicio, where it sits in the demo path, a title and a one-line purpose.

export function PageShell({ title, lead, step, children }: { title: string; lead: string; step?: string; children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-16">
      <header className="flex h-12 items-center">
        <Link
          href="/"
          className="-ml-2 inline-flex h-11 items-center gap-1 rounded-lg px-2 text-[15px] text-ink-2 no-underline transition-colors hover:text-ink"
        >
          <ArrowLeft />
          Inicio
        </Link>
      </header>
      <section className="mt-4">
        {step ? <StepTag>{step}</StepTag> : null}
        <h1 className="text-[28px] leading-tight font-semibold tracking-tight text-balance">{title}</h1>
        <p className="mt-2 max-w-prose text-[15px] leading-6 text-ink-2">{lead}</p>
      </section>
      {children}
    </main>
  );
}

/** A white sheet with hairline rows, the same surface as the home lists. */
export function Sheet({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-surface ${className}`}>{children}</div>;
}
