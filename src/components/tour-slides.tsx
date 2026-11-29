"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { buttonClass } from "@/components/action-form";
import { CreateSandbox } from "@/components/create-sandbox";
import { TourArt } from "@/components/tour-art";
import { markTourSeen } from "@/components/tour-cookie";

// "Cómo funciona": four screens, one idea each, in the shape of a wallet's first-run onboarding:
// a progress bar and "Saltar" on top, a big drawing, a title and two lines, "Siguiente" at the bottom.

type Path = { tone: "ok" | "wait" | "stop"; label: string; example: string };

const PATHS: Path[] = [
  { tone: "ok", label: "Sale sola", example: "Pagar el arriendo de siempre a tu casero. Ya le diste permiso para eso." },
  { tone: "wait", label: "Te pide permiso", example: "Pagarle $400.000 a alguien nuevo. Te llega aquí y tú dices sí o no." },
  { tone: "stop", label: "Frenada por tus reglas", example: "Una factura que dice «paga a esta otra cuenta». Tus reglas no la dejan pasar." },
];

const PATH_STYLE = {
  ok: "border-ok/30 bg-ok-tint text-ok",
  wait: "border-wait/30 bg-wait-tint text-wait",
  stop: "border-stop/30 bg-stop-tint text-stop",
} as const;

type Slide = { art: "question" | "rules" | "paths" | "try"; title: string; body: ReactNode };

const SLIDES: Slide[] = [
  {
    art: "question",
    title: "¿Le darías tu cuenta de Belo a una IA?",
    body: (
      <p>
        Una IA (un agente, como ChatGPT o Claude) podría pagar tus cuentas por ti. Pero si le entregas tu cuenta sin
        reglas, puede gastar de más o caer en una trampa, como una factura falsa.
      </p>
    ),
  },
  {
    art: "rules",
    title: "Tú pones las reglas. La IA solo propone.",
    body: (
      <>
        <p>
          Antes de empezar, eliges qué puede hacer sola, qué te tiene que preguntar y qué nunca puede hacer. A esa lista
          de reglas la llamamos «tus reglas» (lo que la industria llama <strong className="font-semibold text-ink">mandato</strong>): es
          como un permiso firmado.
        </p>
        <p className="mt-3">
          Por eso se llama <strong className="font-semibold text-ink">VALE</strong>: <strong className="font-semibold text-ink">V</strong>igila,{" "}
          <strong className="font-semibold text-ink">A</strong>prueba, <strong className="font-semibold text-ink">L</strong>imita y{" "}
          <strong className="font-semibold text-ink">E</strong>xplica. Tu agente propone, tú das el vale.
        </p>
        <p className="mt-3">La IA pide; tus reglas deciden. Ella no puede saltárselas.</p>
      </>
    ),
  },
  {
    art: "paths",
    title: "Cada pedido de la IA termina en uno de tres caminos",
    body: (
      <ul className="mt-1 grid gap-2 text-left">
        {PATHS.map((path) => (
          <li key={path.label} className={`rounded-2xl border px-4 py-3 ${PATH_STYLE[path.tone]}`}>
            <span className="block text-[15px] font-semibold">{path.label}</span>
            <span className="mt-0.5 block text-sm leading-6 text-ink">{path.example}</span>
          </li>
        ))}
      </ul>
    ),
  },
  {
    art: "try",
    title: "Pruébalo en 3 pasos, con plata de mentira",
    body: (
      <ol className="mt-1 grid gap-2 text-left">
        {["Elige tus reglas con 4 preguntas.", "Haz que la IA pida algo, en el simulador.", "Decide tú lo que te pregunta."].map(
          (text, i) => (
            <li key={text} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-[15px] text-ink">
              <span className="num inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-ink">
                {i + 1}
              </span>
              {text}
            </li>
          ),
        )}
      </ol>
    ),
  },
];

export function TourSlides({ needsAccount }: { needsAccount: boolean }) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  const slide = SLIDES[index];
  const last = index === SLIDES.length - 1;

  // Move focus to each new screen's title, so keyboard and screen reader users follow along.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [index]);

  function skip() {
    markTourSeen();
    router.push("/");
  }

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <header className="flex h-12 items-center gap-4">
        <div
          role="progressbar"
          aria-label="Cómo funciona"
          aria-valuemin={1}
          aria-valuemax={SLIDES.length}
          aria-valuenow={index + 1}
          aria-valuetext={`Pantalla ${index + 1} de ${SLIDES.length}`}
          className="flex flex-1 gap-1.5"
        >
          {SLIDES.map((s, i) => (
            <span
              key={s.art}
              className={`h-1.5 flex-1 rounded-full transition-colors duration-300 motion-reduce:transition-none ${
                i <= index ? "bg-accent" : "bg-line"
              }`}
            />
          ))}
        </div>
        {!last ? (
          <button
            type="button"
            onClick={skip}
            className="-mr-2 inline-flex h-11 items-center rounded-lg px-2 text-[15px] font-medium text-ink-2 transition-colors hover:text-ink"
          >
            Saltar
          </button>
        ) : (
          <span className="h-11" />
        )}
      </header>

      <p className="mt-4 text-sm font-medium text-accent">
        Cómo funciona · {index + 1} de {SLIDES.length}
      </p>

      <section
        key={index}
        aria-labelledby="tour-title"
        className="mt-6 flex flex-1 flex-col text-center transition-[opacity,translate] duration-300 ease-out starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none"
      >
        <TourArt art={slide.art} />
        <h1
          id="tour-title"
          ref={headingRef}
          tabIndex={-1}
          className="mt-8 text-[26px] leading-tight font-semibold tracking-tight text-balance focus:outline-none"
        >
          {slide.title}
        </h1>
        <div className="mx-auto mt-3 max-w-prose text-[16px] leading-7 text-ink-2">{slide.body}</div>
      </section>

      <nav aria-label="Pantallas de Cómo funciona" className="mt-8 grid gap-3">
        {last ? (
          needsAccount ? (
            <CreateSandbox then="/empezar" label="Crear mi cuenta de prueba y empezar" onCreated={markTourSeen} />
          ) : (
            <Link href="/empezar" onClick={markTourSeen} className={buttonClass("primary", "h-12 w-full no-underline")}>
              Empezar: paso 1
            </Link>
          )
        ) : null}
        <div className="grid grid-cols-[1fr_1.6fr] gap-3">
          <button
            type="button"
            onClick={() => setIndex(index - 1)}
            disabled={index === 0}
            className={buttonClass("secondary", "h-12 disabled:invisible")}
          >
            Atrás
          </button>
          {last ? (
            <button type="button" onClick={skip} className={buttonClass("secondary", "h-12")}>
              Ir al inicio
            </button>
          ) : (
            <button type="button" onClick={() => setIndex(index + 1)} className={buttonClass("primary", "h-12")}>
              Siguiente
            </button>
          )}
        </div>
      </nav>
    </main>
  );
}
