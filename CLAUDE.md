# BancaAgentica — Reto Belo, Hackathon 30X

**Mandatos para el MCP de Belo:** la capa de permisos que deja que cualquier agente de IA (Claude,
ChatGPT…) opere una cuenta de Belo sin riesgo. La persona firma un mandato (qué puede hacer el
agente, con qué límites y hasta cuándo); el agente propone; el motor decide; las operaciones
importantes las aprueba la persona; todo queda explicado. **Entrega: domingo 29 nov 2026, 12:00 p. m.**
Repositorio público.

## Lee primero

| Qué | Dónde |
|---|---|
| **Propuesta final: todo lo decidido, en un solo lugar** | [docs/propuesta.md](docs/propuesta.md) |
| **Plan del equipo: hitos, carriles, reglas de trabajo** | [docs/plan.md](docs/plan.md) |
| Brief del reto y criterios de evaluación | [docs/reto.md](docs/reto.md) |
| El problema y el reencuadre a mandatos | [docs/problema.md](docs/problema.md) |
| Diseño de los mandatos: reglas, plantillas, matriz, herramientas MCP | [docs/mandatos.md](docs/mandatos.md) |
| Arquitectura: componentes, datos, motor, flujos, MCP, seguridad, despliegue | [docs/arquitectura.md](docs/arquitectura.md) |
| Cómo se simula Belo mientras llega el MCP | [docs/simulacion-belo.md](docs/simulacion-belo.md) |
| Twin Stablecoins: contratos, pools, vaults, bridge, API de precios | [docs/twin-stablecoins.md](docs/twin-stablecoins.md) |
| Reto extra Construye en Público | [docs/build-in-public.md](docs/build-in-public.md) |

## Reglas no negociables

1. **El agente propone, el código decide.** Ninguna operación que mueva plata se ejecuta sin pasar
   por el motor de mandatos determinístico (`auto` / `aprobar` / `bloquear`). Los límites nunca
   viven en un prompt.
2. **Control humano:** toda operación que el mandato marque como `aprobar` queda pendiente hasta la
   aprobación explícita de la persona.
3. **El agente nunca amplía sus permisos:** no agrega destinatarios, no edita su mandato y no
   reactiva nada. Solo puede *proponer* cambios, y todo cambio lo firma la persona.
4. **Defensa estructural, no detección:** no intentamos adivinar si un texto es malicioso. Un pago a
   un destinatario que no está en la lista se frena por la regla, diga lo que diga la factura.
5. **Transparencia con cifras del registro:** montos, tasa, costo y regla aplicada salen del registro
   de operaciones, nunca del texto del modelo. El agente solo aporta su motivo, marcado como suyo.
   La interfaz muestra como hecho solo lo que está en el registro.
6. **Cero datos reales de usuarios.** Personas, belotags y montos son ficticios. Los precios sí son
   reales (`api.belo.app/public/price`).
7. **Belo detrás de un puerto.** Solo el adaptador conoce Belo; cambiar simulado → MCP real no toca
   nada más.
8. **Dinero en decimal, nunca float.** La API de precios devuelve strings; 18 decimals on-chain.
9. **Rendimientos con aviso:** las Twin Stablecoins no rinden. Los rendimientos se modelan como el
   producto de rendimientos de Belo, y la explicación dice de dónde salen y que tienen riesgo.

## Alcance para el domingo

Una cuenta de demo, tres plantillas de mandato (Freelancer, Escudo, Bóveda) y la matriz de
veredictos funcionando de punta a punta: el Claude de Jose conectado por MCP, aprobaciones desde el
celular, explicaciones y congelar la tarjeta (*frenar es gratis, soltar cuesta*).

Prioridad: propuestas 1 a 4 de [docs/mandatos.md](docs/mandatos.md). Extras, en orden: suscripciones,
cambiar permisos hablando, segundo cliente y tarjeta virtual.

## Stack

| Capa | Elección | Por qué |
|---|---|---|
| App (interfaz + servidor) | Next.js (App Router) en Vercel | Lo que Jose domina; en el plan gratis una función corre hasta 5 min |
| Servidor MCP | Dentro de la misma app Next.js | Es la puerta de los agentes al motor de mandatos |
| Base de datos | Postgres en Supabase, en la cuenta de otro miembro del equipo | El equipo ya lo conoce y trae tiempo real para las aprobaciones. Cuidado: el plan gratis pausa el proyecto tras ~1 semana con poca actividad; una consulta diaria programada lo mantiene despierto |
| Acceso a datos | Drizzle ORM con conexión Postgres directa (pooler de Supabase) | SQL tipado y transacciones reales. `supabase-js` no se usa para mover plata porque no hace transacciones de varios pasos |
| Precios | `api.belo.app/public/price` (real) | Con caché y una foto de respaldo en el repo |
| Agente (LLM) | Externo: el Claude de Jose u otro cliente MCP | El servidor no necesita LLM en el camino principal. Si luego hace falta un agente dentro de la app: Gemini gratis o créditos de Anthropic (no hay llave hoy) |

**Dinero en la base:** toda operación se registra dentro de una transacción con la fila del mandato
bloqueada (`SELECT … FOR UPDATE`) y con una clave única de idempotencia. Así nunca se gasta dos veces
el mismo presupuesto ni se ejecuta dos veces la misma operación.

**Una sola puerta a la plata:** RLS activo en todas las tablas y el navegador nunca escribe en la
base. Solo el servidor (el motor de mandatos) toca los datos, así que la API automática de Supabase
queda cerrada.

## Trabajo en equipo (5 personas)

- **Carriles con dueño de carpetas** (detalle en [docs/plan.md](docs/plan.md)):
  - Motor: `src/domain/**`
  - Datos: `src/db/**`, `src/services/**`, `src/adapters/**`, `drizzle/**`
  - MCP: `src/mcp/**`, `src/app/api/**`, `.github/**`
  - Interfaz: páginas de `src/app/**` y `src/components/**`
  - Producto: `docs/**` y `README.md`

  Antes de tocar la carpeta de otro carril, avisa.
- **Contratos:** `src/domain/engine/rules.ts` (tipos y esquema del motor) y
  `src/services/contracts.ts`. Cambiarlos exige un PR con la etiqueta `contrato` y revisión de los
  carriles que los usan.
- **Fake:** `SERVICES=fake` usa `src/services/fake.ts`, en memoria y con el motor real (issue #5).
  Así la interfaz y el MCP avanzan sin esperar a los servicios reales.
- **Flujo de git:** una rama por issue (`carril/tema`), PR pequeño con `Closes #N`, CI verde y una
  revisión rápida. Nadie empuja directo a `main`.

## Convenciones

- Idioma: docs y UI en español; código, nombres e identificadores en inglés; commits en inglés.
- Commits sin atribución a IA.
- Interfaz: verificar con capturas a 390 y 360 px antes de dar algo por terminado.
