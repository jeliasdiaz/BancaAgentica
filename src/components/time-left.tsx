"use client";

import { useEffect, useState } from "react";

/** "quedan 12 minutos" until an approval expires, updated every 15 s. */
export function TimeLeft({ until }: { until: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);
  const ms = Date.parse(until) - now;
  const minutes = Math.ceil(ms / 60_000);
  const text = ms <= 0 ? "venció" : minutes === 1 ? "queda 1 minuto" : `quedan ${minutes} minutos`;
  return (
    <span className="num" suppressHydrationWarning>
      {text}
    </span>
  );
}
