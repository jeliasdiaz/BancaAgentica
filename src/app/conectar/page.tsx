import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { ConnectAgent, DisconnectAgent } from "@/components/connect-agent";
import { OwnDemoNotice } from "@/components/demo-account";
import { PageShell, Sheet } from "@/components/page-shell";
import { SectionTitle, Skeleton, Tone } from "@/components/ui";
import { timeOf } from "@/lib/present";
import { currentAccount } from "@/server/current-account";
import { getServices } from "@/services";

// /conectar (docs/arquitectura.md §8): the agents connected to this account and how to connect one.
// Tokens are created and revoked through /api/connections (rate limited, shown once).

export const metadata: Metadata = { title: "Conectar un agente · Mandatos para Belo" };

// The MCP tools of src/mcp/tools.ts, in the person's words. Keep in sync when the MCP lane adds tools
// (estimate_yield arrives with PR #76; mandate changes and subscriptions with their contract PRs).
const CAPABILITIES: { title: string; tone: "done" | "wait" | "stop" | "quiet"; items: string[] }[] = [
  {
    title: "Puede ver",
    tone: "quiet",
    items: ["Tu mandato y sus límites", "Tus saldos", "Precios para convertir", "Tus operaciones y su explicación"],
  },
  {
    title: "Puede proponer",
    tone: "wait",
    items: [
      "Pagar a alguien de tu lista",
      "Convertir entre monedas",
      "Mover a rendimientos (simulado en la demo)",
      "Tu mandato decide: sale sola, te pide permiso o la frena",
    ],
  },
  { title: "Puede frenar", tone: "done", items: ["Congelar tu tarjeta si ve un cobro raro"] },
  {
    title: "Nunca puede",
    tone: "stop",
    items: ["Aprobar por ti", "Agregar destinatarios", "Descongelar la tarjeta", "Pasar del tope del mes"],
  },
];

/** What to ask once connected: plain words, the same orders as the simulator's scenes. */
const EXAMPLES = [
  "Paga el arriendo de diciembre a @casero.",
  "Paga el internet de este mes a @internet-hogar.",
  "¿Cuánto me puedes pagar hoy sin preguntarme?",
];

export default function ConnectPage() {
  return (
    <PageShell
      step="Paso 2 de 3, con una IA real (opcional)"
      title="Conecta una IA de verdad"
      lead="Cuatro pasos para que Claude (u otra IA) pida operaciones en esta cuenta, siempre dentro de tus reglas. Sin IA a mano, usa el simulador."
    >
      <Suspense fallback={<ConnectSkeleton />}>
        <ConnectContent />
      </Suspense>
    </PageShell>
  );
}

async function ConnectContent() {
  const { accountId, shared, canDecide } = await currentAccount();
  const readOnly = !canDecide;
  const services = getServices();
  const [connections, { account }] = await Promise.all([services.listAgentConnections(accountId), services.getAccountOverview(accountId)]);
  const active = connections.filter((c) => !c.revokedAt);
  const revoked = connections.filter((c) => c.revokedAt);

  return (
    <>
      <ol className="mt-8 grid gap-3">
        <ConnectStep n={1} title="Crea una llave">
          <p className="mb-3 text-sm leading-6 text-ink-2">
            <span className="font-medium text-ink">Una llave es un código secreto</span> que deja a tu IA pedir cosas en esta cuenta, solo
            dentro de tus reglas. No es tu clave de Belo y la quitas cuando quieras.
          </p>
          {readOnly ? (
            <OwnDemoNotice why="Las llaves de esta cuenta solo las crea su dueño. Crea tu propia cuenta y conecta tu agente ahí." />
          ) : (
            <>
              {shared ? (
                <p className="mb-3 text-sm leading-6 text-wait">Eres el dueño de la cuenta compartida: la llave sirve para la demo en vivo.</p>
              ) : null}
              <ConnectAgent />
            </>
          )}
        </ConnectStep>

        <ConnectStep n={2} title="Pégala en tu IA">
          <ul className="grid gap-3 text-sm leading-6 text-ink-2">
            <li>
              <span className="font-medium text-ink">En Claude.ai:</span> Personalizar → Conectores → Agregar conector personalizado. Pega la
              dirección del conector, elige «No sign-in» y no agregues nada más.
            </li>
            <li>
              <span className="font-medium text-ink">En Claude Code:</span> copia el comando y córrelo en tu terminal.
            </li>
          </ul>
        </ConnectStep>

        <ConnectStep n={3} title="Pídele algo, con tus palabras">
          <ul className="grid gap-2">
            {EXAMPLES.map((example) => (
              <li key={example}>
                <p className="inline-block max-w-full rounded-card rounded-tl-md bg-ink px-4 py-2 text-[15px] leading-6 text-paper">{example}</p>
              </li>
            ))}
          </ul>
        </ConnectStep>

        <ConnectStep n={4} title="Decide tú lo que te pregunte">
          <p className="text-sm leading-6 text-ink-2">
            Lo chico y permitido sale solo. Lo que pasa de tus reglas te llega al inicio para que lo apruebes o lo rechaces. Lo
            prohibido sale frenado, aunque la IA insista.
          </p>
          <Link href="/" className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-accent">
            Ir al inicio
          </Link>
        </ConnectStep>
      </ol>

      <section className="mt-10">
        <SectionTitle aside={`${active.length}`}>Agentes conectados</SectionTitle>
        {active.length === 0 ? (
          <p className="rounded-card border border-dashed border-line-strong px-4 py-4 text-[15px] leading-6 text-ink-2">
            Ninguna IA tiene llave todavía. Cuando crees una, aparece aquí y la puedes quitar con un toque.
          </p>
        ) : (
          <Sheet>
            <ul className="divide-y divide-line">
              {active.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-medium text-ink">{c.label}</span>
                    <span className="block text-sm text-ink-2">
                      {c.lastUsedAt ? `Usada el ${timeOf(c.lastUsedAt, account.timezone)}` : "Sin usar todavía"}
                    </span>
                  </span>
                  {readOnly ? null : <DisconnectAgent connectionId={c.id} label={c.label} />}
                </li>
              ))}
            </ul>
          </Sheet>
        )}
        {revoked.length > 0 ? (
          <details className="mt-3 text-sm text-ink-2">
            <summary className="flex min-h-11 cursor-pointer items-center">Desconectados ({revoked.length})</summary>
            <ul className="mt-1 grid gap-2">
              {revoked.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3">
                  <span className="truncate">{c.label}</span>
                  <Tone tone="quiet">Sin acceso</Tone>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      <section className="mt-10">
        <SectionTitle>Qué puede y qué no puede tu IA</SectionTitle>
        <p className="mb-3 max-w-prose text-sm leading-6 text-ink-2">Lo que mueve plata siempre pasa por tus reglas.</p>
        <Sheet>
          <dl className="divide-y divide-line">
            {CAPABILITIES.map((group) => (
              <div key={group.title} className="px-4 py-3.5">
                <dt className="flex items-center gap-2 text-[15px] font-medium text-ink">
                  <Tone tone={group.tone}>{group.title}</Tone>
                </dt>
                <dd className="mt-2">
                  <ul className="grid gap-1 text-sm leading-6 text-ink-2">
                    {group.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </dd>
              </div>
            ))}
          </dl>
        </Sheet>
      </section>
    </>
  );
}

/** One numbered step of connecting a real AI: number, title, and what to do. */
function ConnectStep({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="rounded-card border border-line bg-surface px-4 py-4">
      <h2 className="flex items-center gap-2.5 text-[17px] font-semibold text-ink">
        <span aria-hidden className="num grid size-7 shrink-0 place-items-center rounded-full bg-ink text-sm text-paper">
          {n}
        </span>
        <span>
          <span className="sr-only">Paso {n}: </span>
          {title}
        </span>
      </h2>
      <div className="mt-3">{children}</div>
    </li>
  );
}

function ConnectSkeleton() {
  return (
    <div className="mt-8" aria-busy="true" aria-label="Cargando tus agentes">
      <Skeleton className="h-5 w-44" />
      <Skeleton className="mt-4 h-24 w-full rounded-card" />
      <Skeleton className="mt-10 h-5 w-32" />
      <Skeleton className="mt-4 h-28 w-full rounded-card" />
    </div>
  );
}
