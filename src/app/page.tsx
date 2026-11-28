// Inicio provisional. La cuenta de demo (saldos, tarjeta, mandato, pendientes y actividad)
// llega con el paso 5 de docs/arquitectura.md §17.
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-6 py-16">
      <p className="text-sm font-medium uppercase tracking-wide text-zinc-500">Reto Belo · Hackathon 30X</p>
      <h1 className="text-3xl font-semibold tracking-tight">Mandatos para Belo</h1>
      <p className="text-lg leading-7 text-zinc-600 dark:text-zinc-400">
        La capa de permisos que deja que cualquier agente de IA opere una cuenta de Belo sin riesgo: el
        agente propone, el motor decide y lo importante lo apruebas tú.
      </p>
    </main>
  );
}
