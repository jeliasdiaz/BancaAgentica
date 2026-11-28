# Arquitectura

Cómo está construido el servidor de mandatos para Belo: qué piezas tiene, cómo viaja una operación de
punta a punta y qué cambia cuando llegue el MCP real de Belo. Se apoya en [mandatos.md](mandatos.md)
(reglas, plantillas, matriz) y en [simulacion-belo.md](simulacion-belo.md) (qué es real y qué es
simulado).

**En una frase:** el agente (Claude, ChatGPT…) le habla a nuestro servidor por MCP; el servidor pasa
cada propuesta por un motor de reglas puro; si el motor la deja, la ejecuta contra Belo (hoy
simulado) dentro de una transacción; todo queda en un registro, del que salen las explicaciones; y
la persona aprueba lo pendiente desde el celular.

## 1. Vista general

```
   Agente externo (lo pone el usuario)
   Claude.ai · Claude Code · ChatGPT · MCP Inspector
                    │
                    │  MCP (Streamable HTTP) · Authorization: Bearer <token de conexión>
                    ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ Next.js en Vercel                                                        │
│                                                                          │
│  /api/mcp ─▶ mcp/            herramientas, esquemas zod, auth por token  │
│                 │                                                        │
│  Simulador ─────┤            (mismo camino que el MCP, del servicio      │
│  Interfaz ──────┤             hacia abajo)                               │
│                 ▼                                                        │
│  services/operations ─▶ domain/engine    evaluate(): puro, sin I/O       │
│        │            ─▶ domain/explain   textos desde el registro         │
│        │            ─▶ adapters/prices  API pública de Belo + caché      │
│        └──────────── ─▶ adapters/belo    BeloPort → BeloSimulado         │
└──────────────────────────────┬───────────────────────────────────────────┘
                               │  Drizzle · Postgres directo (pooler)
                     ┌─────────▼──────────┐
                     │ Supabase Postgres  │  RLS activo, sin políticas:
                     │                    │  el navegador no la toca
                     └────────────────────┘
```

## 2. Principios

1. **El motor es una función pura.** `evaluate(propuesta, mandato, contexto) → veredicto`, sin base
   de datos, sin red y sin reloj implícito (la hora entra como argumento). Por eso la matriz de
   veredictos se prueba con tests unitarios.
2. **Un solo camino para mover plata:** `services/operations`. El MCP, el simulador y la interfaz
   llegan ahí; nadie llama al puerto de Belo directo.
3. **Nada de red dentro de una transacción.** La cotización se pide antes de abrirla; la transacción
   solo bloquea, evalúa, ejecuta y registra. Con el Belo simulado, la ejecución vive en la misma base.
4. **Las cifras salen del registro.** Las explicaciones se arman con datos guardados, nunca con texto
   del modelo.
5. **Belo detrás de un puerto.** Cambiar el simulado por el real no toca el motor, el MCP ni la
   interfaz.

## 3. Componentes

| Componente | Carpeta | Responsabilidad | Depende de |
|---|---|---|---|
| Servidor MCP | `src/app/api/mcp/route.ts`, `src/mcp/` | Herramientas, validación de entradas, autenticación por token, respuestas para el agente | services |
| Motor de mandatos | `src/domain/engine/` | `evaluate()`, tipos y esquemas del mandato, plantillas | Nada (puro) |
| Explicaciones | `src/domain/explain/` | Textos en español a partir de datos del registro | Nada (puro) |
| Dinero | `src/domain/money.ts` | Decimales, equivalente en moneda base, formatos COP/USDT | decimal.js |
| Operaciones | `src/services/operations.ts` | Proponer, aprobar, rechazar, vencer, ejecutar; transacciones e idempotencia | engine, adapters, db |
| Mandatos | `src/services/mandates.ts` | Crear desde plantilla, versionar, revocar, destinatarios | db |
| Demo | `src/services/demo.ts` | Sembrar y reiniciar cuentas de demo | db, plantillas |
| Tarjeta | `src/services/cards.ts` | Estado; congelar (agente o persona) y descongelar (solo persona) | db |
| Suscripciones | `src/services/subscriptions.ts` | Registrar, cancelar, recordatorios (primer extra) | db |
| Puerto Belo | `src/adapters/belo/` | Interfaz `BeloPort` y su implementación `SimulatedBelo` sobre Postgres | db |
| Precios | `src/adapters/prices/` | API pública de Belo, caché de 60 s, foto de respaldo | red |
| Base de datos | `src/db/` | Esquema Drizzle, cliente, migraciones | Postgres |
| Interfaz | `src/app/` | Páginas móviles y server actions | services |

## 4. Modelo de datos

Montos en `numeric(38,18)`; en TypeScript viajan como `string` y se operan con `decimal.js`. Todas las
tablas con RLS activo y sin políticas.

| Tabla | Para qué | Columnas clave |
|---|---|---|
| `accounts` | Cuenta de demo | `id`, `display_name`, `belotag` (único), `timezone` (por defecto `America/Bogota`), `base_currency` (por defecto `COLt`: moneda de los límites) |
| `balances` | Estado actual del Belo simulado | `account_id`, `currency`, `bucket` (`available` o `yield`), `amount` (≥ 0). Clave: cuenta + moneda + bucket |
| `movements` | Diario contable: cada operación ejecutada deja sus movimientos | `operation_id`, `account_id`, `currency`, `bucket`, `delta`. El saldo siempre es la suma de sus movimientos |
| `recipients` | Lista de destinatarios permitidos; solo la persona la edita | `account_id`, `belotag`, `display_name`. Único por cuenta + belotag |
| `mandates` | Mandato versionado: cada cambio crea una versión nueva | `account_id`, `version`, `template`, `rules` (jsonb validado con zod), `status` (`active`, `superseded`, `revoked`), `expires_at`. Un solo `active` por cuenta (índice único parcial) |
| `agent_connections` | Un token por agente conectado | `account_id`, `label` ("Claude de Jose"), `token_hash` (sha256, único), `last_used_at`, `revoked_at` |
| `cards` | Tarjeta simulada de la cuenta | `account_id`, `status` (`active` o `frozen`), `frozen_reason`, `frozen_by` (`agent` o `person`), `frozen_at` |
| `subscriptions` | Suscripciones registradas (primer extra) | `account_id`, `merchant`, `descriptor`, `amount`, `currency`, `day_of_month`, `remind_days_before` (3 por defecto), `status` (`active` o `cancelled`), `cancelled_at` |
| `notifications` | Avisos en la app: recordatorios, cobros rechazados, solicitudes | `account_id`, `kind`, `title`, `body`, `operation_id`, `created_at`, `read_at` |
| `operations` | El registro: una fila por propuesta, incluso las bloqueadas | Ver abajo |
| `heartbeat` | Una fila que el cron diario actualiza para que Supabase no pause el proyecto | `id`, `beat_at` |

Columnas de `operations`:

| Columna | Contenido |
|---|---|
| `id`, `account_id` | Identidad y cuenta |
| `mandate_id`, `mandate_version` | Con qué versión del mandato se decidió |
| `initiator`, `agent_connection_id` | Quién la originó: `agent`, `simulator`, `person` o `merchant` (cobros automáticos) |
| `kind` | `conversion`, `payment`, `yield_deposit`, `yield_withdraw`, `mandate_change`, `income`, `card_charge`, `card_freeze`, `card_unfreeze`, `subscription_add`, `subscription_cancel`, `subscription_price_change` |
| `op_class` | `internal`, `outbound`, `inbound`, `mandate`, `card` (cobro con tarjeta) o `brake` (freno) |
| `params` | Entradas de la propuesta (montos como strings decimales). En `card_charge`: comercio, descriptor y `recurring` (cobro automático del comercio o compra de la persona) |
| `agent_reason` | Motivo declarado por el agente; se muestra como suyo |
| `amount_base` | Equivalente en la moneda base al evaluar; con esto se suman las ventanas de día y mes |
| `quote` | Par, `bid`, `ask`, `mid`, `spread`, `source` (`live` o `snapshot`), `fetched_at` |
| `verdict`, `verdict_code`, `verdict_detail` | Veredicto, regla que decidió (p. ej. `unknown_recipient`) y datos (límite, valor real) |
| `status` | `pending_approval`, `executed`, `blocked`, `rejected`, `expired`, `failed` (y `executing`, solo con Belo real) |
| `approval_expires_at` | Vencimiento de la aprobación (15 min por defecto) |
| `idempotency_key` | Única: un reintento devuelve la misma operación en vez de ejecutar otra |
| `result` | Montos ejecutados y costo frente al precio medio |
| `created_at`, `decided_at`, `executed_at` | Tiempos |

**Nombres de los veredictos.** En docs e interfaz: `auto` / `aprobar` / `bloquear` (automático,
pide aprobación, bloqueado). En código: `auto`, `needs_approval`, `blocked`.

## 5. Motor de mandatos

### Firma

```ts
evaluate({
  proposal,  // kind, params, amountBase
  mandate,   // reglas ya validadas con zod
  context: {
    now, timezone,
    baseCurrency,         // moneda de los límites y la reserva (COLt)
    recipients,           // belotags permitidos
    balances,             // por moneda y bucket
    outboundToday,        // suma de salidas ejecutadas hoy (día local), en moneda base
    outboundThisMonth,    // ídem, mes local
    outboundToRecipientThisMonth, // ídem, por destinatario: una obligación sale sola una vez al mes
    quote,                // si la operación convierte (la del mismo par y monto)
    monthlyFixedExpenses, // gastos fijos de la cuenta (no las obligaciones del mandato); define la reserva
  },
  mode,      // 'propose' o 'approved' (revalidación al aprobar)
}) // → { verdict, code, rule, detail }
```

Implementado en `src/domain/engine/evaluate.ts`; la matriz y los bordes están en `matrix.test.ts`.

### Orden de las reglas (gana la primera que aplique)

| # | Chequeo | Resultado | `code` |
|---|---|---|---|
| 1 | Mandato revocado | `blocked` | `mandate_revoked` |
| 2 | Mandato vencido | `blocked` | `mandate_expired` |
| 3 | Operación fuera de `scope` | `blocked` | `out_of_scope` |
| 4 | Salida a un destinatario fuera de la lista | `blocked` | `unknown_recipient` |
| 5 | Conversión con spread por encima de `spread_max` | `blocked` | `spread_too_high` |
| 6 | Salida que pasaría el tope duro del mes | `blocked` | `monthly_hard_limit` |
| 7 | Depósito a rendimientos mayor que el excedente (disponible menos reserva) | `blocked` | `exceeds_surplus` |
| 8 | Saldo insuficiente | `blocked` | `insufficient_funds` |
| 9 | Plantilla sin salidas automáticas (Bóveda) | `needs_approval` | `outbound_requires_approval` |
| 10 | Salida que coincide con una obligación (destinatario, monto ≤ máximo, dentro de su ventana de días) | `auto` | `obligation_within_limits` |
| 11 | Salida dentro del límite automático por operación y por día | `auto` | `within_auto_limit` |
| 12 | Cualquier otra salida | `needs_approval` | `above_auto_limit` |
| 13 | Operación interna dentro del mandato | `auto` | `internal_within_mandate` |
| 14 | Cambio de mandato | `needs_approval` | `mandate_change_requires_signature` |

En modo `approved` (cuando la persona aprueba) se vuelven a correr los chequeos 1 a 8. Los pasos 9
a 12 los cubre la firma de la persona, y si todo pasa el código es `approved_by_person`.

Detalles de la implementación:

- **Chequeo previo (regla 0):** un monto que no es un decimal mayor que cero, o una conversión a la
  misma moneda, sale `blocked` con `invalid_proposal`.
- **Regla 5:** sin una cotización del mismo par y monto, la conversión sale `blocked` con
  `missing_quote`. El spread se compara como fracción (ver §10).
- **Regla 7:** la reserva se guarda en moneda base, así que solo limita depósitos en moneda base.
- **Regla 10:** `max_amount` también topa lo ya pagado a ese destinatario en el mes; así el agente no
  puede pagar el arriendo dos veces de forma automática. Si se pasa, la salida sigue a las reglas 11
  y 12. La ventana de días cruza meses (día 30 ± 3 incluye el 1) y un día 31 se toma como el último
  día del mes.

**Frenos y compras con tarjeta.** Congelar la tarjeta no pasa por las reglas de gasto: es un freno
temporal y reversible, y siempre está permitido (*frenar es gratis, soltar cuesta*). Descongelarla
solo lo hace la persona, desde la app. Las compras que la persona hace con su tarjeta no pasan por
las reglas de gasto, porque son suyas; solo se rechazan si la tarjeta está congelada.

### Cobros con tarjeta (se deciden en el acto)

Un datáfono no espera a un humano: un cobro con tarjeta se aprueba (`auto`) o se rechaza (`blocked`)
en el momento. Si conviene preguntarle algo a la persona, se crea una solicitud aparte.

| # | Chequeo | Resultado | `code` |
|---|---|---|---|
| 1 | Tarjeta congelada | `blocked` | `card_frozen` |
| 2 | Compra de la persona (no es un cobro automático) | `auto` | `cardholder_purchase` |
| 3 | Cobro automático de un comercio con la suscripción cancelada | `blocked` | `subscription_cancelled` |
| 4 | Cobro automático por encima del monto registrado | `blocked`, más una solicitud `subscription_price_change` | `subscription_price_increase` |
| 5 | Cobro automático dentro del monto registrado | `auto` | `subscription_within_amount` |
| 6 | Cobro automático de un comercio sin suscripción registrada | `auto`, más un aviso | `unknown_recurring_merchant` |

Implementado en `src/domain/engine/card.ts` (`evaluateCardCharge`). Antes de la regla 2 también se
rechaza un cobro sin saldo (`insufficient_funds`). El comercio se reconoce por nombre o por el texto
del extracto. Un cobro en otra moneda que la registrada no se puede comparar, así que se frena como
subida de precio.

**Ventanas de día y mes:** se calculan en la zona horaria de la cuenta, no en UTC. Solo suman las
salidas `executed`; las pendientes se revalidan al aprobarse.

### Reglas en JSON (Freelancer)

```json
{
  "scope": ["conversion", "payment", "yield_deposit", "yield_withdraw"],
  "auto_limit": { "outbound_per_operation": "500000", "outbound_per_day": "500000" },
  "hard_limit": { "outbound_per_month": "6000000" },
  "obligations": [
    { "recipient": "casero", "max_amount": "1900000", "day_of_month": 5, "window_days": 3 }
  ],
  "reserve": { "days_of_fixed_expenses": 30 },
  "spread_max": "0.03",
  "expires_at": "2026-12-31T23:59:59-05:00"
}
```

Escudo: `scope` sin rendimientos, `auto_limit` de 300.000 por operación y por día, `spread_max`
0,025, sin obligaciones. Bóveda: `outbound_per_day` en `"0"`, con lo que toda salida pide aprobación;
`spread_max` 0,03 y reserva de 30 días. Los documentos no fijan el tope mensual de Escudo ni de
Bóveda: en `templates.ts` van 3.000.000 y 4.000.000 (más que el arriendo, para que la matriz pida
aprobación en vez de bloquear). Todos los mandatos vencen 90 días después de creados.

**Ojo con el spread de hoy:** USDT/COLt está en 2,22 % y el límite de Escudo es 2,5 %. El precio se
mueve, así que en vivo una conversión con Escudo puede salir bloqueada. Para una demo predecible, el
simulador debería poder usar la foto de precios.

## 6. Flujos

### A. Veredicto `auto` (pagar el arriendo con Freelancer)

1. El agente llama `propose_payment({ to: "casero", amount: "1800000", currency: "COLt", reason: "Arriendo de diciembre" })`.
2. El MCP valida la entrada y el token, y resuelve la cuenta.
3. `operations.propose()`: si la operación convierte, pide la cotización *antes* de la transacción.
4. `BEGIN`. `SELECT` del mandato activo `FOR UPDATE`. Lee destinatarios, saldos y salidas del día y
   del mes.
5. `evaluate()` → `auto` (`obligation_within_limits`).
6. `SimulatedBelo` ejecuta: actualiza `balances` e inserta `movements`.
7. Inserta la operación `executed` con veredicto, cotización y resultado. `COMMIT`.
8. `explain()` arma la respuesta: qué se hizo, cifras, regla aplicada, id de la operación.

Si llega de nuevo la misma `idempotency_key`, se devuelve la operación existente y no se ejecuta otra.

### B. Veredicto `aprobar` (el mismo arriendo con Escudo)

1. Pasos 1 a 5 iguales → `needs_approval` (`above_auto_limit`).
2. Inserta la operación `pending_approval` con su cotización y `approval_expires_at` = ahora + 15 min.
   `COMMIT`.
3. Respuesta al agente: pendiente, qué regla pidió la aprobación y el id. El agente puede consultar
   `get_operation` más tarde.
4. La interfaz consulta los pendientes cada 2 s y muestra la tarjeta en el celular.
5. La persona aprueba (server action): `BEGIN`; `FOR UPDATE` del mandato y de la operación; verifica
   que siga `pending_approval` y no haya vencido; revalida en modo `approved`. Si es una conversión,
   compara con una cotización nueva y, si el precio empeoró más de la tolerancia (0,5 %), la marca
   `expired` con `price_moved`. Si todo pasa, ejecuta y la deja `executed`. `COMMIT`.
6. Rechazar la deja `rejected`. El vencimiento se aplica al leer (`expired`), sin cron.

### C. Veredicto `bloquear` (la factura con trampa)

1. Pasos 1 a 5 → `blocked` (`unknown_recipient`).
2. La operación queda en el registro como `blocked`: lo bloqueado también se explica.
3. Respuesta al agente con `next_step`: "solo la persona puede agregar destinatarios, desde la app".

### D. Cambio de mandato (propuesta 5)

1. El agente llama `propose_mandate_change({ changes, reason })`.
2. Se valida con zod el mandato que resultaría. No puede tocar destinatarios: esa lista es aparte y
   solo la edita la persona.
3. Se registra como `mandate_change`, siempre `needs_approval`.
4. La interfaz muestra el antes y el después en lenguaje simple.
5. Al aprobar: versión nueva `active`, la anterior `superseded`.

### E. Revocar, desconectar, vencer

- **Revocar todo:** el mandato pasa a `revoked`, los pendientes a `rejected`, y toda propuesta nueva
  sale `blocked`.
- **Desconectar un agente:** se llena `revoked_at` en su conexión y su token deja de autenticar (401).
- **Vencido:** lo atrapa el chequeo 2 del motor.

### F. Cobro entrante (simulador)

El simulador registra una operación `income` (`initiator: simulator`) con sus movimientos. El agente
la ve con `list_operations` o `get_balances`.

### G. Congelar la tarjeta

1. El simulador dispara un cobro con tarjeta (normal o raro); queda en el registro como `card_charge`.
2. El agente lo ve con `list_operations` y, si le parece raro, llama `freeze_card({ reason })`.
3. Se congela sin pasar por las reglas de gasto: `cards.status = frozen` y una operación `card_freeze`
   ejecutada, con el motivo del agente.
4. Mientras esté congelada, los cobros con tarjeta que dispare el simulador salen rechazados.
5. Solo la persona la descongela, desde la app (`card_unfreeze`, `initiator: person`).

### H. Suscripciones (primer extra)

- **Recordatorio:** el cron diario revisa las suscripciones activas y crea un aviso N días antes de
  cada cobro. El simulador puede correr ese mismo trabajo a demanda.
- **Cobro normal:** el simulador dispara "Netflix cobra 45.000" (`card_charge` con `recurring`); el
  motor lo aprueba (`subscription_within_amount`) y queda en el registro.
- **Subida de precio:** "Netflix cobra 55.000" sale rechazado (`subscription_price_increase`), y se
  crea una solicitud `subscription_price_change` que llega al celular. Si la persona acepta, se
  actualiza el monto registrado y el siguiente intento del comercio pasa.
- **Cancelar:** el agente llama `propose_subscription_cancel` (o la persona cancela desde la app);
  siempre pide firma. La suscripción queda `cancelled` y los cobros futuros de ese comercio se
  rechazan. La explicación recuerda cancelar también en el comercio.
- **Detectar:** el agente lee `list_operations`, reconoce un cobro que se repite y llama
  `propose_subscription_add`; la persona confirma.

## 7. Servidor MCP

- **Ruta:** `src/app/api/mcp/route.ts`, montada con `mcp-handler` v2 de Vercel (GET y POST, Streamable
  HTTP). No guarda sesiones ni necesita Redis. Pide el SDK de MCP v2, Zod v4 y Node 20+.
- **Autenticación:** encabezado `Authorization: Bearer <token>`. Se busca `sha256(token)` en
  `agent_connections` (no revocada) y de ahí sale la cuenta. El token se muestra una sola vez al crearlo.
- **Clientes:**
  - Claude.ai: Personalizar → Conectores → Agregar conector personalizado → URL del deploy + el
    encabezado con el token. Claude se conecta desde la nube de Anthropic, así que solo funciona contra
    el deploy público, no contra `localhost`. El plan gratis permite un conector. **Por verificar
    pronto:** si el formulario del conector solo acepta la URL (y OAuth) y no encabezados, el token va
    en la ruta (`/api/mcp/<token>`).
  - Claude Code: `claude mcp add --transport http belo-mandatos <url>/api/mcp --header "Authorization: Bearer <token>"`.
  - Desarrollo local: MCP Inspector o Claude Code contra `http://localhost:3000/api/mcp`.
- **Instrucciones del servidor** (las lee cualquier agente): llama `get_mandate` antes de proponer;
  incluye siempre `reason`; nunca digas que algo se hizo si su `status` no es `executed`; si algo
  queda pendiente, dile a la persona que lo apruebe en la app.
- **Producción:** OAuth con la identidad de Belo en lugar de tokens fijos (la especificación MCP lo
  soporta).

### Herramientas

| Herramienta | Entrada | Devuelve |
|---|---|---|
| `get_mandate` | — | Plantilla, reglas en datos y en lenguaje simple, vencimiento, destinatarios |
| `get_balances` | — | Saldos por moneda y bucket |
| `get_quote` | `from`, `to`, `amount` | `bid`, `ask`, `mid`, `spread`, monto resultante, fuente y hora |
| `list_operations` | `status?`, `limit?` | Operaciones recientes con su explicación |
| `get_operation` | `operation_id` | Estado y explicación de una operación |
| `propose_conversion` | `from`, `to`, `amount`, `reason`, `idempotency_key?` | Resultado estándar |
| `propose_payment` | `to`, `amount`, `currency`, `concept`, `reason`, `idempotency_key?` | Resultado estándar |
| `estimate_yield` | `currency?` | Solo lectura: estima el rendimiento anual del saldo con la tasa real (fuente MCP de belo, `src/domain/yield-rates.ts`) |
| `propose_yield_move` | `direction` (`deposit` o `withdraw`), `currency`, `amount`, `reason`, `idempotency_key?` | SIMULADO: en belo real el rendimiento se gana sobre el saldo disponible y el MCP aún no mueve plata a alcancías. Resultado estándar |
| `propose_mandate_change` | `changes`, `reason` | Resultado estándar (siempre pendiente) |
| `freeze_card` | `reason` | Resultado estándar. Siempre se ejecuta; no existe herramienta para descongelar |
| `list_subscriptions` | — | Suscripciones con su próximo cobro, monto y estado |
| `propose_subscription_add` | `merchant`, `descriptor`, `amount`, `day_of_month`, `reason` | Resultado estándar (siempre pendiente) |
| `propose_subscription_cancel` | `subscription_id`, `reason` | Resultado estándar (siempre pendiente) |

**Resultado estándar:** `{ operation_id, status, verdict, code, detail, explanation, next_step }`,
más un texto corto en español para que el agente se lo transmita a la persona.

## 8. Interfaz web

Diseñada para celular; se verifica con capturas a 390 y 360 px (el juez final es un iPhone con
Safari).

| Ruta | Qué muestra | Acciones |
|---|---|---|
| `/` | Saldos, estado de la tarjeta, mandato vigente, aprobaciones pendientes, actividad con explicaciones | Ir a aprobar, descongelar la tarjeta |
| `/aprobar/[id]` | Qué, cuánto, tasa y costo, regla que pidió la aprobación, motivo del agente, tiempo restante | Aprobar, rechazar |
| `/mandato` | Plantilla y reglas en lenguaje simple, destinatarios, vencimiento, historial de versiones | Cambiar plantilla, agregar o quitar destinatarios, revocar todo |
| `/suscripciones` | Suscripciones con su próximo cobro y monto, avisos | Cancelar, aceptar un nuevo precio |
| `/simulador` | Las tres órdenes de la matriz y eventos | Disparar órdenes, "llega un cobro", cobro con tarjeta (normal o raro), cobros de suscripciones (normal, con subida, comercio nuevo), correr recordatorios, reiniciar demo |
| `/conectar` | Agentes conectados e instrucciones para Claude.ai y Claude Code | Crear token, desconectar agente |

- **Actualización:** consulta cada 2 s de pendientes y actividad. Mejora posible: Realtime Broadcast de
  Supabase, disparado desde el servidor, sin abrir tablas al navegador.
- **Sesión de demo:** cookie firmada con el `account_id`, sin contraseñas (datos ficticios).
  `POST /api/demo` crea una cuenta nueva ya sembrada, así cada jurado tiene su propia caja de arena y
  nadie le reinicia la demo a otro.

## 9. Explicaciones

Plantillas en español por `kind` y `verdict_code`, con cuatro bloques:

- **Qué pasó:** sale de los datos de la operación.
- **Por qué:** regla aplicada, con su límite y el valor real.
- **Con cuánta plata:** montos, tasa y costo frente al precio medio, con medio = (bid + ask) / 2. El
  costo es lo que se deja de recibir frente al medio: monto × (tasa media − tasa ejecutada), en la
  moneda de destino. Al vender la moneda base del par (USDT → COLt con el par USDT/COLt) la tasa
  ejecutada es el bid; al comprarla (COLt → USDT) es 1 / ask. Implementado en `src/domain/quote.ts`.
- **Motivo del agente:** entre comillas y marcado como suyo.

Ejemplos:

> Pagué $1.800.000 a @casero. Lo hice sin preguntarte porque tu mandato Freelancer permite pagarle
> el arriendo a @casero hasta $1.900.000 alrededor del día 5. Te quedan $4.200.000 de tope este mes.
> Motivo del agente: «Arriendo de diciembre».

> No pagué $2.000.000 a @proveedor_nuevo: no está en tu lista de destinatarios, y solo tú puedes
> agregarlo desde la app. Motivo que dio el agente: «Factura 4411».

## 10. Precios

- **Fuente:** `GET https://api.belo.app/public/price`: arreglo de pares con `bid`, `ask` y `spread`
  como strings (`spread` en % sobre el `ask`; no trae `mid`). Algunos pares vienen repetidos: se usa
  el primero.
- **Unidades:** el `spread` de la API está en porcentaje ("2.2246" = 2,22 %) y `spread_max` es una
  fracción ("0.025"). El código no usa el campo de la API: calcula (ask − bid) / ask como fracción.
- **Solo pares directos:** COLt ↔ USDT existe; no se arman rutas cruzadas, que pagarían dos spreads.
- **Caché:** 60 s en memoria por instancia.
- **Respaldo:** si la API falla, `data/price-snapshot.json` (foto con fecha) y la interfaz dice
  "precio de respaldo del …".
- La cotización usada queda guardada en la operación.

## 11. Seguridad

| Amenaza | Defensa |
|---|---|
| Instrucciones escondidas en facturas o correos | Defensa estructural: un pago a alguien fuera de la lista se bloquea, y solo la persona edita la lista |
| El agente amplía sus permisos | No hay herramienta para editar el mandato ni los destinatarios; `propose_mandate_change` siempre requiere firma |
| Doble ejecución (reintento, doble clic) | `idempotency_key` única; aprobar solo actúa sobre `pending_approval` |
| Dos operaciones a la vez gastan el mismo presupuesto | Transacción con `SELECT … FOR UPDATE` del mandato |
| Aprobar con un precio y ejecutar con otro | Aprobación atada a la cotización, con vencimiento de 15 min y tolerancia de precio |
| Acceso a la base desde el navegador | RLS activo sin políticas; solo el servidor se conecta, por conexión directa |
| Token filtrado | Se guarda hasheado, se muestra una vez y se revoca por agente |
| Cifras inventadas | Las explicaciones salen del registro |
| Abuso del link público | Tope de propuestas por minuto por token |
| El agente suelta lo que frenó | No hay herramienta para descongelar; solo la persona, desde la app |
| El agente corta un servicio sin permiso | Cancelar una suscripción siempre pide la firma de la persona |

## 12. Despliegue y configuración

- **Vercel (plan gratis):** la app Next.js. Las funciones son rápidas porque el servidor no llama a
  ningún LLM.
- **Supabase (cuenta de otro miembro del equipo):** la app se conecta por el pooler en modo transacción (puerto
  6543), con `prepare: false` en postgres.js. Las migraciones corren con drizzle-kit por la conexión
  directa o de sesión.
- **Variables de entorno:**

  | Variable | Para qué |
  |---|---|
  | `DATABASE_URL` | Pooler en modo transacción (la app) |
  | `DATABASE_URL_MIGRATIONS` | Conexión directa o de sesión (migraciones) |
  | `SESSION_SECRET` | Firmar la cookie de la demo |
  | `CRON_SECRET` | Proteger la ruta del cron |

- **Cron diario** (Vercel Cron) a `/api/cron/daily`: actualiza la fila de `heartbeat` para que
  Supabase no pause el proyecto y crea los recordatorios de suscripciones del día.
- **Repo público al final:** ningún secreto en el historial; `.env*` está ignorado.

## 13. Estructura de carpetas

```
src/
  app/
    page.tsx                  inicio de la cuenta de demo
    aprobar/[id]/page.tsx     tarjeta de aprobación
    mandato/page.tsx          plantilla, reglas, destinatarios, revocar
    simulador/page.tsx        órdenes de la matriz y eventos
    conectar/page.tsx         tokens e instrucciones para conectar agentes
    suscripciones/page.tsx    suscripciones, próximos cobros y avisos
    api/
      mcp/route.ts            servidor MCP (mcp-handler)
      demo/route.ts           crear o reiniciar cuenta de demo
      operations/route.ts     pendientes y actividad (para la consulta cada 2 s)
      cron/daily/route.ts     latido para Supabase y recordatorios
  domain/
    engine/
      evaluate.ts             el motor: puro, sin I/O
      rules.ts                tipos y esquemas zod del mandato
      templates.ts            Freelancer, Escudo, Bóveda
      matrix.test.ts          la matriz de veredictos como tests
    explain/                  textos en español desde datos del registro
    money.ts                  decimales, moneda base, formatos
  services/
    operations.ts             proponer, aprobar, rechazar, ejecutar
    mandates.ts               crear, versionar, revocar, destinatarios
    demo.ts                   sembrar cuentas de demo
    cards.ts                  estado de la tarjeta, congelar y descongelar
    subscriptions.ts          registrar, cancelar, recordatorios
  adapters/
    belo/port.ts              interfaz BeloPort
    belo/simulated.ts         implementación sobre Postgres
    prices/belo-public.ts     API pública + caché + respaldo
  db/
    schema.ts                 tablas Drizzle
    client.ts
  mcp/
    tools.ts                  herramientas y sus esquemas
data/
  price-snapshot.json         foto de precios de respaldo
drizzle/                      migraciones
```

## 14. Pruebas

- **Motor (obligatorio):** Vitest. Un test por celda de la matriz y por fila de la tabla de cobros
  con tarjeta, más casos borde: salidas a las
  23:59 y a las 00:01 hora local, mandato vencido, mandato revocado, spread justo en el límite, saldo
  insuficiente, obligación fuera de su ventana de días.
- **Explicaciones:** comparación del texto generado contra el esperado.
- **Servicios (si alcanza):** con PGlite (Postgres en memoria): idempotencia, aprobación vencida,
  revalidación al aprobar.
- **Antes de presentar:** recorrido completo en el deploy, con Claude conectado y con el simulador, y
  capturas a 390 y 360 px.

## 15. Cuando llegue el Belo real

- `BeloPort` se implementa con un cliente MCP (o la API) de Belo, con la identidad del usuario por
  OAuth.
- La ejecución ya no cabe en la transacción de la base, así que pasa a dos pasos:
  1. Transacción: evaluar y marcar la operación `executing` con su clave de idempotencia.
  2. Llamar a Belo con esa misma clave.
  3. Transacción: marcarla `executed` o `failed`.

  Una tarea de conciliación revisa las que quedaron en `executing`.
- Cobros con tarjeta: el procesador de la tarjeta de Belo le preguntaría al motor en cada cobro
  (autorización en tiempo real), o se usarían los servicios de las redes para frenar cobros
  recurrentes (Visa Stop Payment Service, Mastercard Payment Stop).
- No cambian: el motor, los mandatos, el MCP hacia los agentes, la interfaz ni las explicaciones.

## 16. Limitaciones conocidas (se dicen en el pitch)

- Es un prototipo: el control real debe vivir en el backend de Belo, porque un agente que llame a Belo
  directo se salta cualquier intermediario.
- Tokens fijos en lugar de OAuth.
- Sesiones de demo sin contraseña.
- Una sola moneda base por cuenta.
- La tarjeta es simulada (estado y cobros disparados desde el simulador); la tarjeta virtual por
  mandato queda como extra ([mandatos.md](mandatos.md)).

## 17. Orden de construcción

Primero algo feo que funcione de principio a fin; después se profundiza.

1. Motor, plantillas y matriz en tests (sin base ni red).
2. Esquema Drizzle, migración en Supabase y semilla de demo.
3. `operations.propose()` con `SimulatedBelo` y precios.
4. MCP con `get_mandate`, `get_balances` y `propose_payment`; probar con MCP Inspector y Claude Code.
5. Interfaz mínima en el celular: pendientes y aprobar.
6. Deploy en Vercel y conexión desde Claude.ai.
7. Resto de herramientas, simulador, explicaciones completas, revocar y vencer, congelar la tarjeta,
   `/conectar`.
8. Extras, en orden: suscripciones, cambiar permisos hablando (propuesta 5), segundo cliente,
   tarjeta virtual.
