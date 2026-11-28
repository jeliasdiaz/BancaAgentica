# BancaAgentica — Reto Belo, Hackathon 30X

Agente financiero delegable para Latinoamérica sobre los productos de Belo (MCP/API), con reglas,
aprobación humana y explicaciones en lenguaje simple. **Entrega: domingo 29 nov 2026, 12:00 p. m.**
Repositorio público.

## Lee primero

| Qué | Dónde |
|---|---|
| Brief del reto y criterios de evaluación | [docs/reto.md](docs/reto.md) |
| El problema, la tesis de diseño y la persona | [docs/problema.md](docs/problema.md) |
| Cómo se simula Belo mientras llega el MCP | [docs/simulacion-belo.md](docs/simulacion-belo.md) |
| Twin Stablecoins: contratos, pools, vaults, bridge, API de precios | [docs/twin-stablecoins.md](docs/twin-stablecoins.md) |
| Reto extra Construye en Público | [docs/build-in-public.md](docs/build-in-public.md) |

## Reglas no negociables

1. **El LLM propone, el código decide.** Ninguna operación que mueva plata se ejecuta sin pasar por
   el motor de reglas determinístico (`auto` / `aprobar` / `bloquear`). Los límites nunca viven en
   un prompt.
2. **Control humano:** toda operación sobre el umbral del usuario queda pendiente hasta su
   aprobación explícita.
3. **Transparencia:** cada operación deja un registro con qué, por qué, cuánto y qué regla aplicó,
   en español simple.
4. **Cero datos reales de usuarios.** Personas, belotags y montos son ficticios. Los precios sí son
   reales (`api.belo.app/public/price`).
5. **Belo detrás de un puerto.** Solo el adaptador conoce Belo; cambiar simulado → MCP real no toca
   nada más.
6. **Dinero en decimal, nunca float.** La API de precios devuelve strings; 18 decimals on-chain.
7. **Rendimiento con aviso:** las Twin Stablecoins no rinden; si el agente usa un vault, la
   explicación dice que es de un protocolo de terceros y tiene riesgo.

## Alcance

Una persona, un flujo de punta a punta que funcione de verdad, antes que cuatro a medias. La demo
debe mostrar al menos una operación completa con su regla y su explicación.

## Stack

| Capa | Elección | Por qué |
|---|---|---|
| App (interfaz + servidor) | Next.js (App Router) en Vercel | Lo que Jose domina; en el plan gratis una función corre hasta 5 min |
| Base de datos | Postgres en Supabase, en la cuenta de otro miembro del equipo | El equipo ya lo conoce y trae tiempo real para las aprobaciones. Cuidado: el plan gratis pausa el proyecto tras ~1 semana con poca actividad; una consulta diaria programada lo mantiene despierto |
| Acceso a datos | Drizzle ORM con conexión Postgres directa (pooler de Supabase) | SQL tipado y transacciones reales. `supabase-js` no se usa para mover plata porque no hace transacciones de varios pasos |
| Precios | `api.belo.app/public/price` (real) | Con caché y una foto de respaldo en el repo |
| LLM | Pendiente | No hay llave de API de Anthropic |

**Dinero en la base:** toda operación se registra dentro de una transacción con la fila del mandato
bloqueada (`SELECT … FOR UPDATE`) y con una clave única de idempotencia. Así nunca se gasta dos veces
el mismo presupuesto ni se ejecuta dos veces la misma operación.

**Una sola puerta a la plata:** RLS activo en todas las tablas y el navegador nunca escribe en la
base. Solo el servidor (el motor de mandatos) toca los datos, así que la API automática de Supabase
queda cerrada.

## Convenciones

- Idioma: docs y UI en español; código, nombres e identificadores en inglés; commits en inglés.
- Commits en `main` al cerrar cada paso funcional, sin atribución a Claude.
- Push solo cuando Jose lo pida.
