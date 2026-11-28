import Link from "next/link";
import type { ReactNode } from "react";

// Small shared pieces. Icons are authored SVGs in one stroke (1.75) so they read as one family.

export function Wordmark() {
  return (
    <Link href="/" className="inline-flex items-baseline gap-1.5 rounded-md text-ink no-underline">
      <span className="text-[17px] font-semibold tracking-tight">Mandatos</span>
      <span className="text-sm text-ink-2">para Belo</span>
    </Link>
  );
}

export function Tone({ tone, children }: { tone: "wait" | "done" | "stop" | "quiet"; children: ReactNode }) {
  const styles = {
    wait: "bg-wait-tint text-wait",
    done: "bg-accent-tint text-accent",
    stop: "bg-stop-tint text-stop",
    quiet: "bg-line/60 text-ink-2",
  }[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-medium ${styles}`}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <h2 className="text-[15px] font-semibold text-ink">{children}</h2>
      {aside ? <span className="text-sm text-ink-2">{aside}</span> : null}
    </div>
  );
}

export function ChevronRight({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden className={`size-5 shrink-0 ${className}`}>
      <path d="M8 5l5 5-5 5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ArrowLeft({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden className={`size-5 shrink-0 ${className}`}>
      <path d="M12 5l-5 5 5 5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-lg bg-line/70 motion-reduce:animate-none ${className}`} />;
}
