# Simulación de Belo (mientras llega el MCP)

El reto permite "datos simulados que imiten sus productos". La simulación es temporal: cuando llegue
el MCP/API real, se cambia el adaptador y el resto del sistema no se entera.

## Principio: un puerto, dos adaptadores

```
Agente (LLM) ──propone──▶ Motor de reglas ──si pasa──▶ BeloPort
                                                       ├─ BeloSimulado  (hoy)
                                                       └─ BeloMCP / API (cuando llegue)
```

`BeloPort` es la única interfaz que conoce el resto del código. Nada fuera del adaptador importa
detalles de Belo.

## Qué es real y qué es simulado

| Pieza | Real o simulado | Fuente |
|---|---|---|
| Precios y tasas de cambio | **Real** | `GET https://api.belo.app/public/price` (pública, sin auth) |
| Cuentas y saldos por moneda | Simulado | Estado local (JSON/SQLite) |
| Cobros entrantes (clientes) | Simulado | Eventos sembrados o disparados desde la demo |
| Conversión entre monedas | Simulado, **con precio real** | Usa bid/ask reales; el saldo se mueve en local |
| Pagos y transferencias (belotag) | Simulado | Estado local |
| Tarjeta (congelar / descongelar, cobros) | Simulado | Estado local |
| Rendimiento (vault) | Simulado | Tasa fija declarada como supuesto; se aclara que viene de terceros |

Nunca datos reales de usuarios (regla del reto). Todos los nombres, belotags y montos son ficticios.

## Operaciones mínimas del puerto (propuesta, ajustar al MCP real)

- `getBalances()` → saldos por moneda
- `getQuote(from, to, amount)` → tasa, monto resultante, spread (usa API real)
- `convert(from, to, amount)` → ejecuta la conversión
- `send(toBelotag, currency, amount, concept)` → pago a otra cuenta
- `listTransactions(since)` → historial
- `freezeCard()` / `unfreezeCard()`
- `depositToYield(currency, amount)` / `withdrawFromYield(...)`

Toda operación que mueve plata pasa primero por el motor de reglas; el adaptador no se llama directo
desde el LLM.
