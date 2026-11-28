import type { Metadata } from "next";
import { Suspense } from "react";
import { ConnectAgent, DisconnectAgent } from "@/components/connect-agent";
import { PageShell, Sheet } from "@/components/page-shell";
import { SectionTitle, Skeleton, Tone } from "@/components/ui";
import { timeOf } from "@/lib/present";
import { currentAccount } from "@/server/current-account";
import { getServices } from "@/services";

// /conectar (docs/arquitectura.md §8): the agents connected to this account and how to connect one.
// Tokens are created and revoked through /api/connections (rate limited, shown once).

export const metadata: Metadata = { title: "Conectar un agente · Mandatos para Belo" };

export default function ConnectPage() {
  return (
    <PageShell
      title="Conecta tu agente"
      lead="Dale a Claude (u otro agente) una llave para proponer operaciones en esta cuenta. Siempre dentro de tu mandato, y la quitas cuando quieras."
    >
      <Suspense fallback={<ConnectSkeleton />}>
        <ConnectContent />
      </Suspense>
    </PageShell>
  );
}

async function ConnectContent() {
  const { accountId, shared } = await currentAccount();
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
            Ningún agente tiene llave todavía. Crea una abajo y pégala en Claude.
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
                  <DisconnectAgent connectionId={c.id} label={c.label} />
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
        {shared ? (
          <p className="mb-3 max-w-prose text-sm leading-6 text-wait">
            Estás en la cuenta de demo compartida: la llave sirve para la cuenta de todos.
          </p>
        ) : null}
        {/* TODO Eliud: decide with the MCP lane whether the shared account may mint tokens from here. */}
        <ConnectAgent />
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
        {/* TODO Eliud: short "qué puede hacer tu agente" list from the MCP tools (docs/mandatos.md). */}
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
