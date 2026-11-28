# Simulación de Belo (mientras llega el MCP)

El reto permite "datos simulados que imiten sus productos". La simulación es temporal: cuando llegue
el MCP/API real de Belo, se cambia el adaptador y el resto del sistema no se entera.

## Dónde encaja

```
Agente externo (Claude, ChatGPT…) ──MCP──▶ Servidor de mandatos ──si el motor lo permite──▶ BeloPort
                                           (motor + registro)                               ├─ BeloSimulado (hoy)
                                                                                            └─ Belo MCP / API (cuando llegue)
```

El agente nunca habla con Belo directo, solo con nuestro servidor de mandatos. `BeloPort` es la única
interfaz que conoce el resto del código; nada fuera del adaptador importa detalles de Belo.

## Qué es real y qué es simulado

| Pieza | Real o simulado | Fuente |
|---|---|---|
| Precios y tasas de cambio | **Real** | `GET https://api.belo.app/public/price` (pública, sin auth) |
| Cuentas y saldos por moneda | Simulado | Tablas en Postgres (Supabase) |
| Cobros entrantes (clientes) | Simulado | Eventos sembrados o disparados desde el simulador |
| Conversión entre monedas | Simulado, **con precio real** | Usa bid/ask reales; el saldo se mueve en la base |
| Pagos y transferencias (belotag) | Simulado | Tablas en Postgres |
| Rendimientos | Simulado | Producto de rendimientos de Belo, con una tasa fija declarada como supuesto. No se usan los vaults de Morpho: el documento de Twin los ubica del lado del crédito |
| Tarjeta | Simulado | Estado (activa o congelada) y cobros disparados desde el simulador. La tarjeta virtual por mandato es un extra ([mandatos.md](mandatos.md)) |
| Cobros automáticos de comercios (suscripciones) | Simulado | Disparados desde el simulador; el motor los aprueba o rechaza en el acto (primer extra) |

Nunca datos reales de usuarios (regla del reto). Todos los nombres, belotags y montos son ficticios.

## Operaciones mínimas del puerto (ajustar al MCP real cuando llegue)

- `getBalances()` → saldos por moneda
- `getQuote(from, to, amount)` → tasa, monto resultante, spread (usa la API real)
- `convert(from, to, amount)` → ejecuta la conversión
- `send(toBelotag, currency, amount, concept)` → pago a otra cuenta
- `listTransactions(since)` → historial
- `depositToYield(currency, amount)` / `withdrawFromYield(currency, amount)`
- `freezeCard()` / `unfreezeCard()`

El puerto solo lo llama el motor, después de un veredicto `auto` o de una aprobación. El agente nunca
lo llama directo.

## Resiliencia de precios

La API de precios puede fallar en plena demo: caché de 60 s, una foto de precios guardada en el repo
como respaldo y la etiqueta "precio de hace X min" en la interfaz.
