"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { buttonClass } from "@/components/action-form";

// Creating a token goes through POST /api/connections (rate limited, builds the MCP URL from the
// request origin). The token lives only in this component's state: it is shown once and never stored.

type Created = { label: string; mcpUrl: string; claudeCode: string };

export function ConnectAgent() {
  const router = useRouter();
  const [created, setCreated] = useState<Created | null>(null);
  const [state, setState] = useState<"idle" | "creating">("idle");
  const [error, setError] = useState<string | null>(null);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const label = String(new FormData(event.currentTarget).get("label") ?? "").trim() || "Mi agente";
    setState("creating");
    setError(null);
    try {
      const res = await fetch("/api/connections", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label }),
      });
      if (res.status === 429) throw new Error("Creaste varias llaves seguidas. Espera un minuto.");
      if (!res.ok) throw new Error("No pudimos crear la llave. Vuelve a intentarlo.");
      const body = (await res.json()) as { connection: { label: string }; mcpUrl: string; claudeCode: string };
      setCreated({ label: body.connection.label, mcpUrl: body.mcpUrl, claudeCode: body.claudeCode });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos crear la llave.");
    } finally {
      setState("idle");
    }
  }

  if (created) {
    return (
      <div className="rounded-2xl border border-accent/40 bg-accent-tint px-4 py-4">
        <p className="text-[15px] font-semibold text-ink">Llave lista para «{created.label}»</p>
        <p className="mt-1 text-sm leading-6 text-ink-2">Cópiala ahora y pégala en tu IA (paso 2): no la guardamos y no la vas a volver a ver.</p>
        <Copyable label="Dirección del conector (para Claude.ai)" value={created.mcpUrl} />
        <Copyable label="Comando (para Claude Code)" value={created.claudeCode} />
        <button type="button" onClick={() => setCreated(null)} className={buttonClass("secondary", "mt-4 w-full")}>
          Ya la copié
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={create}>
      <label className="block">
        <span className="text-sm font-medium text-ink-2">Nombre del agente</span>
        <input
          name="label"
          maxLength={60}
          autoComplete="off"
          placeholder="Claude de la demo"
          className="mt-1 h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-ink-2/70"
        />
      </label>
      <button type="submit" disabled={state === "creating"} className={buttonClass("primary", "mt-3 w-full")}>
        {state === "creating" ? "Creando la llave…" : "Crear llave"}
      </button>
      <div aria-live="polite">
        {error ? (
          <p role="alert" className="mt-2 rounded-lg bg-stop-tint px-3 py-2 text-sm text-stop">
            {error}
          </p>
        ) : null}
      </div>
    </form>
  );
}

function Copyable({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="mt-3">
      <p className="text-sm font-medium text-ink-2">{label}</p>
      <div className="mt-1 flex items-stretch gap-2">
        <code className="min-w-0 flex-1 overflow-x-auto rounded-lg border border-line bg-surface px-3 py-2.5 text-[13px] whitespace-nowrap text-ink">
          {value}
        </code>
        <button type="button" onClick={copy} className={buttonClass("secondary", "h-auto shrink-0 px-3 text-sm")}>
          {copied ? "Copiada" : "Copiar"}
        </button>
      </div>
      <span aria-live="polite" className="sr-only">
        {copied ? `${label} copiada` : ""}
      </span>
    </div>
  );
}

export function DisconnectAgent({ connectionId, label }: { connectionId: string; label: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function revoke() {
    setBusy(true);
    setError(false);
    try {
      const res = await fetch(`/api/connections/${encodeURIComponent(connectionId)}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) throw new Error(String(res.status));
      router.refresh();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className={buttonClass("secondary", "h-10 shrink-0 px-3 text-sm")}
        aria-label={`Desconectar ${label}`}
      >
        {error ? "Reintentar" : "Desconectar"}
      </button>
    );
  }
  return (
    <span className="flex shrink-0 gap-2">
      <button type="button" onClick={() => setConfirming(false)} className={buttonClass("secondary", "h-10 px-3 text-sm")}>
        No
      </button>
      <button type="button" onClick={revoke} disabled={busy} className={buttonClass("danger", "h-10 px-3 text-sm")}>
        {busy ? "Quitando…" : "Sí, quitar"}
      </button>
    </span>
  );
}
