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

> **Nombres (28-nov, PR #83):** la persona ve el nivel de confianza; el id interno no cambia: «Mis pagos fijos, solos» = `freelancer`, «Lo chico, solo» = `escudo`, «Yo apruebo todo» = `boveda`. Quién es la persona lo dice su perfil (test de /empezar, PR #82 y #85).

| | «Mis pagos fijos, solos» (protagonista; antes Freelancer) | «Lo chico, solo» (antes Escudo) | «Yo apruebo todo» (antes Bóveda) |
|---|---|---|---|
| Para quién | Cobra en USDT, gasta en pesos | Gasto diario con topes bajos | Máxima seguridad |
| Alcance | Convertir, pagar obligaciones, mover excedente a rendimientos | Convertir y pagar | Convertir y rendimientos; pagos solo con aprobación |
| Salidas automáticas | El arriendo hasta 1,9 M sin preguntar; otros pagos a conocidos, hasta 500 mil por operación y por día | Hasta 300 mil COP por día | Ninguna |
| Destinatario nuevo | `bloquear` | `bloquear` | `bloquear` |
| Spread máximo | 3 % | 2,5 % | 3 % |
| Excedente a rendimientos | `auto` sobre una reserva de 30 días | Fuera de alcance | `auto` sobre una reserva de 30 días |

**Nota de «Lo chico, solo» (antes Escudo):** pasar los ingresos a USDT y devolverse al pagar cuesta el spread de ida y vuelta
(medido el 27 nov 2026: 2,22 % en COP, 1,14 % en ARS). Solo compensa donde la moneda pierde valor
más rápido que eso. Si se implementa la dolarización automática, va con condición en número:
"dolariza solo si la devaluación que declara la persona supera el costo de ida y vuelta".

## Matriz de veredictos (guion de la demo + tests del motor)

| Orden del agente | «Mis pagos fijos, solos» | «Lo chico, solo» | «Yo apruebo todo» |
|---|---|---|---|
| Pagar el arriendo (1,8 M) a @casero, ya conocido | `auto` del 2 al 8; fuera de la ventana `aprobar` | `aprobar`: pasa su umbral diario | `aprobar`: es una salida |
| Pagar 2 M a un destinatario nuevo (la factura con trampa) | `bloquear` | `bloquear` | `bloquear` |
| Mover a rendimientos lo que pase de la reserva (SIMULADO) | `auto` | `bloquear`: fuera de su alcance | `auto`: es interno |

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
| `estimate_yield` | Lectura | Estima cuánto rinde el saldo al año con la tasa real |
| `propose_yield_move` | Propuesta (simulada) | Mover a rendimientos o sacar de ahí; simulado, belo real aún no mueve plata a alcancías |
| `propose_mandate_change` | Propuesta | (Propuesta 5) Cambiar el mandato; siempre lo firma la persona |
| `freeze_card` | Freno | Congelar la tarjeta ante un cobro raro; siempre permitido. Descongelar solo lo hace la persona |
| `list_subscriptions` | Lectura | Suscripciones con su próximo cobro, monto y estado (primer extra) |
| `propose_subscription_add` | Propuesta | Agregar una suscripción detectada; siempre la confirma la persona |
| `propose_subscription_cancel` | Propuesta | Cancelar una suscripción; siempre la firma la persona |

## Propuestas aprobadas (27 nov 2026)

1. **"Cualquier IA", demostrado:** el agente de la demo es el Claude de Jose conectado por MCP; si
   alcanza el tiempo, un segundo cliente distinto choca contra el mismo mandato y recibe el mismo
   veredicto. Simulador en la app, sin LLM, para jurados y como respaldo.
2. **Matriz de veredictos** como guion, tests y diapositiva.
3. **`get_mandate` y rechazos con motivo**, para que cualquier agente explique por qué no pudo.
4. **Mandatos que vencen y se revocan.**
5. **Cambiar permisos hablando** (segundo extra, después de las suscripciones): el agente redacta el
   cambio, la app lo muestra en lenguaje simple y la persona lo firma. Son permisos para el agente, no
   presupuestos para el gasto propio de la persona. Ejemplos: "avísame tres días antes de cada
   suscripción"; "si una suscripción sube de precio, recházala y pregúntame"; "págale el arriendo a
   @casero hasta 1,9 millones; si sube, pregúntame"; "si ves un cobro raro en mi tarjeta, congélala".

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

## Suscripciones (primer extra, decidido el 27 nov 2026)

Netflix no espera a que alguien le pague: se cobra solo, con la tarjeta guardada. El valor del agente
no está en pagar suscripciones sino en **vigilar y frenar** esos cobros automáticos. La regla que lo
ordena: *tus compras las haces tú y no las tocamos; los cobros automáticos los inicia el comercio, y
esos sí los vigila tu agente.*

| Qué | Cómo |
|---|---|
| Recordatorios | El servidor avisa N días antes de cada cobro (3 por defecto), una vez al día y con reglas fijas, porque el agente no se activa solo |
| Subida de precio | Si el comercio intenta cobrar más de lo registrado, el cobro se rechaza en el acto y se le pregunta a la persona si acepta el nuevo precio. Si acepta, el siguiente intento del comercio pasa |
| Cancelar | El agente lo propone y la persona firma; los cobros futuros de ese comercio se rechazan. Frena el cobro, no el contrato: la explicación recuerda cancelar también en el comercio. No deshace cobros que ya pasaron |
| Detectar | El agente lee los cobros, reconoce el comercio detrás de un texto como "NFLX*NETFLIX.COM" y que se repite cada mes, y propone agregarlo a la lista; la persona confirma |
| Comercio desconocido | Un cobro automático de un comercio sin suscripción registrada pasa, pero se avisa, y el agente puede proponer agregarlo o cancelarlo |

**Matiz al principio de "frenar es gratis":** los frenos temporales y reversibles (congelar la
tarjeta, rechazar un cobro que no cuadra con lo registrado) son automáticos; los cortes permanentes
(cancelar una suscripción) piden firma, porque también cuestan: le quitan el servicio a la persona.

**En la vida real** lo hace el emisor de la tarjeta: Visa (Stop Payment Service) y Mastercard
(Payment Stop) ya permiten frenar los cobros recurrentes de un comercio. En producción, lo más limpio
es una tarjeta virtual por suscripción, que solo ese comercio puede usar. En la demo basta con
bloquear al comercio en la tarjeta simulada.

**Riesgo de pitch:** esto se parece a "controles de tarjeta", algo que Belo podría hacer sin agentes.
El agente sigue siendo el protagonista: detecta, propone y explica; las reglas cortan.
