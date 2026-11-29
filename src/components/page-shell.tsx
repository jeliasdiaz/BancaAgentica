import Link from "next/link";
import type { ReactNode } from "react";
import { StepTag } from "@/components/demo-steps";
import { ArrowLeft, PrototypeBadge } from "@/components/ui";

// The frame of every inner page: back to Inicio, where it sits in the demo path, a title and a one-line purpose.

export function PageShell({ title, lead, step, children }: { title: string; lead: string; step?: string; children: ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-16">
      <header className="flex h-12 items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex h-11 items-center gap-1 rounded-full border border-line bg-surface pr-4 pl-2.5 text-[15px] font-medium text-ink no-underline shadow-card transition-colors hover:border-line-strong"
        >
          <ArrowLeft />
          Inicio
        </Link>
        <PrototypeBadge className="max-[359px]:hidden" />
      </header>
      <section className="mt-6">
        {step ? <StepTag>{step}</StepTag> : null}
        <h1 className="text-[30px] leading-[1.1] font-semibold tracking-tight text-balance">{title}</h1>
        <p className="mt-3 max-w-prose text-base leading-6 text-pretty text-ink-2">{lead}</p>
      </section>
      {children}
    </main>
  );
}

/** A white card with hairline rows, the same surface as the home lists (24 px corners, soft shadow). */
export function Sheet({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-card border border-line bg-surface shadow-card ${className}`}>{children}</div>;
}
