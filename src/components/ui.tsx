import Link from "next/link";
import type { ReactNode } from "react";

// Small shared pieces. Icons are authored SVGs in one stroke (1.75) so they read as one family.
// Our own mark (a shield with a check), never Belo's logo: the app is a prototype for Belo's challenge.

export type ToneName = "wait" | "done" | "stop" | "quiet" | "brand";

const TONE_STYLES: Record<ToneName, string> = {
  wait: "bg-wait-tint text-wait",
  done: "bg-ok-tint text-ok",
  stop: "bg-stop-tint text-stop",
  quiet: "bg-line/70 text-ink-2",
  brand: "bg-accent-tint text-accent",
};

export function Mark({ className = "size-8" }: { className?: string }) {
  return (
    <span aria-hidden className={`inline-grid shrink-0 place-items-center rounded-[10px] bg-accent text-accent-ink ${className}`}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-[60%]">
        <path d="M12 3.5 5.5 6v5.2c0 4 2.7 7.3 6.5 8.8 3.8-1.5 6.5-4.8 6.5-8.8V6L12 3.5Z" />
        <path d="m9.2 12 2 2 3.8-4" />
      </svg>
    </span>
  );
}

export function Wordmark() {
  return (
    <Link href="/" className="inline-flex items-center gap-2 rounded-xl text-ink no-underline">
      <Mark />
      <span className="flex flex-col leading-none">
        <span className="text-[17px] font-semibold tracking-tight">Mandatos</span>
        <span className="mt-0.5 text-xs text-ink-2">prototipo para Belo</span>
      </span>
    </Link>
  );
}

/** Says this is not Belo's app. Once per screen, near the top. */
export function PrototypeBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink-2 ${className}`}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-accent" />
      Prototipo · reto Belo, Hackatón 30X
    </span>
  );
}

/** White card: 24 px corners, hairline border, soft violet-tinted shadow. */
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-card border border-line bg-surface shadow-card ${className}`}>{children}</div>;
}

/** The one deep-violet card per screen: the mandate summary, a balance or the step you are on. */
export function BrandCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`brand-card rounded-card p-5 shadow-pop ${className}`}>{children}</div>;
}

/** Round tinted bubble for a row icon (rows read: icon, two lines, chevron). */
export function IconBubble({ children, tone = "brand" }: { children: ReactNode; tone?: ToneName }) {
  return <span className={`grid size-10 shrink-0 place-items-center rounded-full ${TONE_STYLES[tone]}`}>{children}</span>;
}

export function Tone({ tone, children }: { tone: ToneName; children: ReactNode }) {
  const styles = TONE_STYLES[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-medium ${styles}`}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="text-[17px] font-semibold text-ink">{children}</h2>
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
