# El problema

En Latinoamérica, una persona o un negocio pequeño maneja su plata repartida entre monedas y
países: cobra en dólares o en la moneda de otro país, paga arriendo y servicios en pesos, intenta
proteger sus ahorros de la inflación y tiene que apartar lo de impuestos. Son decisiones repetitivas
que hoy hace a mano, tarde y perdiendo plata: tasas de cambio malas, dinero quieto que se devalúa,
cobros raros que nadie revisa. Un agente de IA ya podría hacer ese trabajo, y Belo ya expone por MCP
y API los productos para hacerlo: cuentas, pagos, tarjetas, rendimientos y stablecoins locales. El
freno no es técnico, es de confianza: nadie le entrega la billetera a un agente que no entiende ni
puede frenar. Lo que pide Belo, entonces, es diseñar un agente financiero al que una persona le
pueda delegar dinero real sin perder el control: que opere solo dentro de las reglas y el
presupuesto que ella definió, que le pida permiso antes de las operaciones importantes y que después
le explique en palabras simples qué hizo, por qué y con cuánta plata. **Gana el agente al que más se
le puede delegar, no el más autónomo.**

## Tesis de diseño

**El LLM propone, el código decide.** El modelo interpreta, planea y explica; un motor de reglas
determinístico valida cada operación propuesta contra la política del usuario y devuelve uno de tres
veredictos:

| Veredicto | Cuándo | Qué pasa |
|---|---|---|
| `auto` | Dentro de reglas y bajo el umbral de aprobación | Se ejecuta y se registra con su explicación |
| `aprobar` | Dentro de reglas pero sobre el umbral, o primera vez con un destinatario | Queda pendiente hasta que la persona apruebe |
| `bloquear` | Viola una regla dura (presupuesto, destinatario, tipo de operación) | No se ejecuta; se explica qué regla lo frenó |

Por qué así: un límite que vive en un prompt no es un límite (prompt injection, alucinación). Un
banco solo puede adoptar límites auditables en código. Esto es lo que responde "viabilidad de
implementación" y "usa la IA con intención".

## Persona y flujo

**Pendiente de decidir.** Hipótesis de trabajo: freelancer colombiano que cobra en USD a clientes
del exterior (cobro → conversión USDT→COLt → apartar impuestos → pagar fijos → ahorrar el resto).
Validar con al menos una entrevista real antes de cerrar.

## Supuestos abiertos

- El MCP/API de Belo llega pronto; mientras tanto se simula (ver `docs/simulacion-belo.md`).
- La forma real de las herramientas del MCP puede diferir de la simulada: el adaptador debe ser una
  sola capa reemplazable.
