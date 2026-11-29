import type { Metadata } from "next";
import { Suspense } from "react";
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
    items: ["Tu mandato y sus límites", "Tus saldos", "Cotizaciones para convertir", "Tus operaciones y su explicación"],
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

export default function ConnectPage() {
  return (
    <PageShell
      step="Paso 2 de 3, con una IA real (opcional)"
      title="Conecta tu agente"
      lead="Dale a Claude (u otra IA) una llave para pedir operaciones en esta cuenta. Siempre dentro de tus reglas, y la quitas cuando quieras. Sin IA a mano, usa el simulador."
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
      <section className="mt-8">
        <SectionTitle aside={`${active.length}`}>Agentes conectados</SectionTitle>
        {active.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line-strong px-4 py-4 text-[15px] leading-6 text-ink-2">
            Ningún agente tiene llave todavía. Crea una abajo, pégala en Claude y pídele que pague algo: lo que tus reglas no dejen pasar solo te llega al inicio para aprobar.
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
        <SectionTitle>Nueva llave</SectionTitle>
        {readOnly ? (
          <OwnDemoNotice why="Las llaves de esta cuenta solo las crea su dueño. Crea tu propia cuenta y conecta tu agente ahí." />
        ) : (
          <>
            {shared ? (
              <p className="mb-3 max-w-prose text-sm leading-6 text-wait">
                Eres el dueño de la cuenta compartida: la llave sirve para la demo en vivo.
              </p>
            ) : null}
            <ConnectAgent />
          </>
        )}
      </section>

      <section className="mt-10">
        <SectionTitle>Cómo pegarla</SectionTitle>
        <Sheet>
          <ol className="divide-y divide-line text-[15px] leading-6 text-ink">
            <li className="px-4 py-3.5">
              <p className="font-medium">En Claude.ai</p>
              <p className="mt-1 text-sm text-ink-2">
                Personalizar → Conectores → Agregar conector personalizado. Pega la URL del conector, elige «No sign-in» y no agregues
                encabezados.
              </p>
            </li>
            <li className="px-4 py-3.5">
              <p className="font-medium">En Claude Code</p>
              <p className="mt-1 text-sm text-ink-2">Copia el comando de la llave y córrelo en tu terminal.</p>
            </li>
          </ol>
        </Sheet>
      </section>

      <section className="mt-10">
        <SectionTitle>Qué puede hacer tu agente</SectionTitle>
        <p className="mb-3 max-w-prose text-sm leading-6 text-ink-2">
          Con la llave, tu agente usa estas herramientas. Lo que mueve plata siempre pasa por tu mandato.
        </p>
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

function ConnectSkeleton() {
  return (
    <div className="mt-8" aria-busy="true" aria-label="Cargando tus agentes">
      <Skeleton className="h-5 w-44" />
      <Skeleton className="mt-4 h-24 w-full rounded-2xl" />
      <Skeleton className="mt-10 h-5 w-32" />
      <Skeleton className="mt-4 h-28 w-full rounded-2xl" />
    </div>
  );
}
