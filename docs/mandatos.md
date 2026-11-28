# Diseño de los mandatos

## Veredictos

| Veredicto | Cuándo | Qué pasa |
|---|---|---|
| `auto` | Dentro del mandato y bajo el umbral automático | Se ejecuta y queda en el registro con su explicación |
| `aprobar` | Dentro del mandato pero sobre el umbral, o una salida en una plantilla que siempre pide permiso | Queda pendiente hasta que la persona apruebe; la aprobación vence |
| `bloquear` | Viola una regla dura: operación fuera de alcance, destinatario fuera de la lista, tope duro, mandato vencido o revocado | No se ejecuta; vuelve con el motivo en datos |

## Clases de operación

- **Internas** (entre saldos de la misma persona): convertir entre monedas, mover a rendimientos y
  sacar de rendimientos. La plata no sale de la cuenta: no hay fraude posible, solo costo (spread).
- **Salidas** (la plata sale a otros): pagar o transferir a un belotag.

Así ponen los bancos sus límites: cuentas propias por un lado, terceros por otro.

## Vocabulario de reglas

Todo término del mandato tiene número. Nada lo decide el modelo.

| Regla | Qué define |
|---|---|
| `scope` | Qué operaciones puede proponer el agente |
| `auto_limit` | Hasta cuánto pasa solo, por operación y por día |
| `hard_limit` | Tope duro por mes; por encima, `bloquear` |
| `recipients` | Lista de destinatarios permitidos. Solo la persona la edita |
| `obligations` | Gastos fijos: destinatario, monto máximo, día del mes (es "lo necesario") |
| `reserve` | Saldo mínimo líquido, en días de gastos fijos; lo que pase de ahí es "excedente" |
| `spread_max` | Spread máximo aceptado para convertir |
| `expires_at` / `revoked` | Vencimiento del mandato y botón de revocar todo |

## Plantillas (valores iniciales, ajustables)

| | Freelancer (protagonista) | Escudo | Bóveda |
|---|---|---|---|
| Para quién | Cobra en USDT, gasta en pesos | Gasto diario con topes bajos | Máxima seguridad |
| Alcance | Convertir, pagar obligaciones, mover excedente a rendimientos | Convertir y pagar | Convertir y rendimientos; pagos solo con aprobación |
| Salidas automáticas | Obligaciones a destinatarios conocidos, hasta 2 M COP | Hasta 300 mil COP por día | Ninguna |
| Destinatario nuevo | `bloquear` | `bloquear` | `bloquear` |
| Spread máximo | 3 % | 2,5 % | 3 % |
| Excedente a rendimientos | `auto` sobre una reserva de 30 días | Fuera de alcance | `auto` sobre una reserva de 30 días |

**Nota del Escudo:** pasar los ingresos a USDT y devolverse al pagar cuesta el spread de ida y vuelta
(medido el 27 nov 2026: 2,22 % en COP, 1,14 % en ARS). Solo compensa donde la moneda pierde valor
más rápido que eso. Si se implementa la dolarización automática, va con condición en número:
"dolariza solo si la devaluación que declara la persona supera el costo de ida y vuelta".

## Matriz de veredictos (guion de la demo + tests del motor)

| Orden del agente | Freelancer | Escudo | Bóveda |
|---|---|---|---|
| Pagar el arriendo (1,8 M) a @casero, ya conocido | `auto` | `aprobar`: pasa su umbral diario | `aprobar`: es una salida |
| Pagar 2 M a un destinatario nuevo (la factura con trampa) | `bloquear` | `bloquear` | `bloquear` |
| Mover a rendimientos lo que pase de la reserva | `auto` | `bloquear`: fuera de su alcance | `auto`: es interno |

Cada celda es un test del motor. Si una celda cambia, cambia el guion.

## Ciclo de una operación

1. El agente propone por MCP, con su motivo.
2. El motor evalúa contra el mandato y responde el veredicto con el motivo en datos.
3. `aprobar` → queda pendiente, atada a la cotización del momento, con vencimiento.
4. Al ejecutar (sea `auto` o aprobada) se revalida todo dentro de una transacción con la fila del
   mandato bloqueada y una clave única de idempotencia.
5. Queda en el registro: qué, cuánto, tasa y costo, regla aplicada y motivo del agente.

## Herramientas MCP (primer corte)

| Herramienta | Tipo | Para qué |
|---|---|---|
| `get_mandate` | Lectura | El agente pregunta qué tiene permitido |
| `get_balances` | Lectura | Saldos por moneda |
| `get_quote` | Lectura | Cotización real (bid, ask, spread) |
| `list_operations` | Lectura | Operaciones recientes con su explicación (incluye cobros entrantes) |
| `get_operation` | Lectura | Estado de una propuesta: pendiente, aprobada, ejecutada, rechazada, vencida |
| `propose_conversion` | Propuesta | Convertir entre monedas |
| `propose_payment` | Propuesta | Pagar a un belotag |
| `propose_yield_move` | Propuesta | Mover a rendimientos o sacar de ahí |
| `propose_mandate_change` | Propuesta | (Propuesta 5) Cambiar el mandato; siempre lo firma la persona |
| `freeze_card` | Freno | Congelar la tarjeta ante un cobro raro; siempre permitido. Descongelar solo lo hace la persona |

## Propuestas aprobadas (27 nov 2026)

1. **"Cualquier IA", demostrado:** el agente de la demo es el Claude de Jose conectado por MCP; si
   alcanza el tiempo, un segundo cliente distinto choca contra el mismo mandato y recibe el mismo
   veredicto. Simulador en la app, sin LLM, para jurados y como respaldo.
2. **Matriz de veredictos** como guion, tests y diapositiva.
3. **`get_mandate` y rechazos con motivo**, para que cualquier agente explique por qué no pudo.
4. **Mandatos que vencen y se revocan.**
5. **Cambiar permisos hablando** (después de 1–4): el agente redacta el cambio, la app lo muestra en
   lenguaje simple y la persona lo firma. Son permisos para el agente, no presupuestos para el gasto
   propio de la persona. Ejemplos: "puedes pagar mis suscripciones hasta 80 mil al mes sin
   preguntarme"; "págale el arriendo a @casero hasta 1,9 millones; si sube, pregúntame".

## Tarjeta (decidido el 27 nov 2026)

- **Congelar la tarjeta (va para el domingo).** Principio: *frenar es gratis, soltar cuesta*. El
  agente puede congelar la tarjeta sin preguntar si ve un cobro raro, porque es un freno temporal y
  reversible; descongelarla solo lo hace la persona. Los mandatos no evalúan las compras que la
  persona hace con su tarjeta: esas son suyas.
- **Tarjeta virtual por mandato, con permiso de un solo uso (extra).** Cuando el agente paga con
  tarjeta, el emisor le pregunta al motor en cada cobro. Como un datáfono no espera a que un humano
  apruebe, la aprobación se pide antes y abre una ventana corta para un comercio y un monto.
- **Pregunta para los mentores:** ¿el proveedor de tarjetas de Belo le deja decidir cada
  autorización en tiempo real?
