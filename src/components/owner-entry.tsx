"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

async function enter(key: string): Promise<string | null> {
  try {
    const res = await fetch("/api/demo/owner", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key }),
    });
    if (res.ok) return null;
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    return body?.message ?? "No se pudo entrar. Vuelve a intentarlo.";
  } catch {
    return "No hay conexión. Vuelve a intentarlo.";
  }
}

/** Takes the key from the fragment (and wipes it from the address bar), or from the field. */
export function OwnerEntry() {
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const started = useRef(false);

  async function submit(key: string) {
    setSending(true);
    const failure = await enter(key);
    if (!failure) return window.location.replace("/");
    setError(failure);
    setSending(false);
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const key = decodeURIComponent(window.location.hash.slice(1));
    if (!key) return;
    window.history.replaceState(null, "", window.location.pathname);
    void enter(key).then((failure) => (failure ? setError(failure) : window.location.replace("/")));
  }, []);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const key = String(new FormData(event.currentTarget).get("key") ?? "").trim();
    if (key) void submit(key);
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 flex flex-col gap-3">
      <label htmlFor="owner-key" className="text-sm font-medium text-ink">
        Llave de dueño (si no entraste con el enlace)
      </label>
      <input
        id="owner-key"
        name="key"
        type="password"
        autoComplete="off"
        className="h-12 rounded-xl border border-line-strong bg-surface px-3 text-base text-ink"
      />
      {error ? (
        <p role="alert" className="rounded-lg bg-stop-tint px-3 py-2 text-sm text-stop">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={sending}
        className="btn-press h-12 rounded-full bg-accent text-base font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-60"
      >
        {sending ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}
