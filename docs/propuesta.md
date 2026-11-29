# VALE · para Belo · Propuesta final

> El producto se llamó «Mandatos para Belo» durante el hackatón y pasó a llamarse **VALE** (Vigila, Aprueba, Limita, Explica). Técnicamente implementa mandatos.

> **Reto:** Belo, banca agéntica · Hackathon 30X
> **Entrega:** domingo 29 nov 2026, 12:00 p. m. (pitch, demo y repositorio público)
> **Estado:** propuesta cerrada el 27 nov 2026. El detalle técnico está en
> [arquitectura.md](arquitectura.md) y el de las reglas en [mandatos.md](mandatos.md).

## Contenido

1. [En una frase](#1-en-una-frase)
2. [El problema](#2-el-problema)
3. [La idea, en simple](#3-la-idea-en-simple)
4. [Cómo funciona](#4-cómo-funciona)
5. [Reglas de oro](#5-reglas-de-oro)
6. [Plantillas de mandato](#6-plantillas-de-mandato)
7. [La matriz de veredictos](#7-la-matriz-de-veredictos)
8. [Alcance](#8-alcance)
9. [Suscripciones (primer extra)](#9-suscripciones-primer-extra)
10. [Cambiar permisos hablando (segundo extra)](#10-cambiar-permisos-hablando-segundo-extra)
11. [La demo](#11-la-demo)
12. [Cómo cumplimos el reto](#12-cómo-cumplimos-el-reto)
13. [Arquitectura en breve](#13-arquitectura-en-breve)
14. [Riesgos y cómo los respondemos](#14-riesgos-y-cómo-los-respondemos)
15. [Decisiones tomadas](#15-decisiones-tomadas)
16. [Pendientes](#16-pendientes)
17. [Referencias](#17-referencias)

## 1. En una frase

**Construimos los mandatos: la capa de permisos que deja que cualquier agente de IA (Claude,
Gemini CLI… cualquiera que hable MCP) opere una cuenta de Belo con límites que el agente no puede saltarse.** La persona firma qué puede hacer su agente, con qué
límites y hasta cuándo. El agente propone, un motor de reglas decide, lo importante lo aprueba la
persona desde el celular y todo queda explicado con cifras reales.

> *"Traemos el agente que ya usas; lo que construimos es lo que lo vuelve confiable."*

## 2. El problema

En Latinoamérica, una persona o un negocio pequeño maneja su plata repartida entre monedas y países:
cobra en dólares o en la moneda de otro país, paga arriendo y servicios en pesos, intenta proteger
sus ahorros de la inflación y aparta lo de impuestos. Son tareas repetitivas que hoy hace a mano,
tarde y perdiendo plata. Los agentes de IA ya podrían hacerlas, y Belo está abriendo sus productos
(cuentas, pagos, tarjetas, rendimientos, stablecoins locales) a los agentes por MCP y API. El freno
no es técnico, es de confianza: nadie le entrega la billetera a un agente que no entiende ni puede
frenar.

**Por qué no otro bot de finanzas.** Casi todos los equipos van a construir *un agente*. Reglas,
aprobación humana y transparencia son obligatorias para todos, así que tenerlas no diferencia. Lo
que Belo necesita para abrir su MCP es que *cualquier* agente pueda operar una cuenta sin salirse de lo que la persona firmó. Eso
es lo que construimos.

## 3. La idea, en simple

Belo es tu billetera. El agente es un mandadero, y puede ser cualquiera: tu Claude, tu Gemini.
Nosotros construimos el **portero** que se para entre los dos: revisa cada encargo contra el permiso
que firmaste y decide si lo deja pasar, si te pregunta o si lo frena.

Un mandato funciona como los permisos de una app en el celular ("¿acceso a tu ubicación? Siempre,
solo mientras la usas, nunca"), pero para la plata.

**Los mandatos vigilan al agente, no a la persona.** Tus compras las haces tú y no las tocamos; los
cobros automáticos los inicia el comercio, y esos sí los vigila tu agente.

## 4. Cómo funciona

1. La persona elige una plantilla de mandato y la ajusta.
2. Conecta su agente (por ejemplo, su Claude) a nuestro servidor de mandatos por MCP.
3. El agente pregunta qué tiene permitido y propone operaciones, siempre con su motivo.
4. El motor responde en el acto con uno de tres veredictos.
5. Lo pendiente llega al celular, y la persona aprueba o rechaza.
6. Todo queda en el registro y se explica en lenguaje simple.

| Veredicto | Cuándo | Qué pasa |
|---|---|---|
| **Automático** | Dentro del mandato y bajo el umbral | Se ejecuta y se explica |
| **Pide aprobación** | Dentro del mandato pero sobre el umbral, o una salida de plata que siempre pide permiso | Queda pendiente hasta que la persona apruebe; la aprobación vence |
| **Bloqueado** | Viola una regla dura: fuera de alcance, destinatario desconocido, tope duro, mandato vencido o revocado | No se ejecuta y vuelve con su motivo |

## 5. Reglas de oro

1. **El agente propone, el código decide.** Ningún límite vive en un prompt: un límite en un prompt no
   es un límite.
2. **El agente nunca amplía sus permisos.** No agrega destinatarios, no edita su mandato y no
   descongela nada. Solo propone, y la persona firma.
3. **Defensa estructural, no detección.** *"No intentamos adivinar si un texto es malicioso; hacemos
   que no importe."* Un pago a alguien fuera de la lista se frena, diga lo que diga la factura.
4. **Las cifras salen del registro.** Montos, tasa, costo y regla aplicada vienen de los datos, nunca
   del texto del modelo.
5. **Frenar es gratis, soltar cuesta.** Los frenos temporales y reversibles (congelar la tarjeta,
   rechazar un cobro que no cuadra) son automáticos. Soltar lo frenado y los cortes permanentes, como
   cancelar una suscripción, los hace o los firma la persona.
6. **Internas contra salidas.** Mover plata entre tus propios saldos no expone a fraude; pagarle a
   otros sí. Así ponen los bancos sus límites.
7. **Todo término tiene número.** "Excedente", "lo necesario", "si el spread se dispara": cada uno
   tiene su cifra, para que nada lo decida el modelo.

## 6. Plantillas de mandato

Resuelven el arranque en frío: nadie sabe escribir reglas desde cero. La persona elige una con un
toque y después la ajusta. El motor es el mismo para las tres; solo cambian los valores.

> **Nombres (28-nov, PR #83):** la persona ve el nivel de confianza; el id interno no cambia: «Mis pagos fijos, solos» = `freelancer`, «Lo chico, solo» = `escudo`, «Yo apruebo todo» = `boveda`. Quién es la persona lo dice su perfil (test de /empezar, PR #82 y #85).

| | «Mis pagos fijos, solos» (protagonista; antes Freelancer) | «Lo chico, solo» (antes Escudo) | «Yo apruebo todo» (antes Bóveda) |
|---|---|---|---|
| Para quién | Cobra en USDT y gasta en pesos | Gasto diario con topes bajos | Máxima seguridad |
| Qué puede hacer el agente | Convertir, pagar obligaciones, mover el excedente a rendimientos | Convertir y pagar | Convertir y mover a rendimientos; pagos solo con aprobación |
| Pagos automáticos | El arriendo hasta 1,9 M sin preguntar; otros pagos a conocidos, hasta 500 mil por operación y por día | Hasta 300 mil COP por día | Ninguno |
| Destinatario nuevo | Bloqueado | Bloqueado | Bloqueado |
| Spread máximo | 3 % | 2,5 % | 3 % |
| Excedente a rendimientos | Automático, por encima de una reserva de 30 días de gastos | No tiene ese permiso | Automático, por encima de una reserva de 30 días de gastos |

**Sobre «Lo chico, solo» (antes Escudo):** pasar los ingresos a USDT y devolverse a pesos al pagar cuesta el spread de ida
y vuelta (medido el 27 nov 2026: 2,22 % en pesos colombianos, 1,14 % en pesos argentinos). Solo
compensa donde la moneda pierde valor más rápido que eso, como en Argentina. Si se automatiza, va con
condición en número: dolarizar solo si la devaluación que declara la persona supera ese costo.

## 7. La matriz de veredictos

Tres órdenes del agente contra las tres plantillas. Es a la vez el guion de la demo, las pruebas del
motor (un test por celda) y una diapositiva.

| Orden del agente | «Mis pagos fijos, solos» | «Lo chico, solo» | «Yo apruebo todo» |
|---|---|---|---|
| Pagar el arriendo (1,8 M) a @casero, ya conocido | Automático del 2 al 8 de cada mes; fuera de esa ventana pide aprobación | Pide aprobación: pasa su umbral diario | Pide aprobación: es una salida de plata |
| Pagar 2 M a un destinatario nuevo (la factura con trampa) | Bloqueado | Bloqueado | Bloqueado |
| Mover a rendimientos lo que pase de la reserva (SIMULADO, PR #76) | Automático | Bloqueado: no tiene ese permiso | Automático: es un movimiento interno |

## 8. Alcance

### Núcleo: va para el domingo

- **Motor de mandatos** con las tres plantillas y la matriz probada.
- **Servidor MCP:** el agente consulta su mandato, saldos, cotizaciones y operaciones; propone
  conversiones, pagos y movimientos a rendimientos; y puede congelar la tarjeta.
- **Un agente real:** un Claude conectado por MCP, el de un miembro del equipo. Además, un
  **simulador** en la app que hace los mismos encargos sin LLM, para que cualquier jurado lo pruebe y
  como respaldo.
- **Aprobaciones desde el celular**, con vencimiento y revalidación al aprobar.
- **Rechazos con motivo**, para que cualquier agente explique por qué no pudo: "tu mandato no me
  deja pagarle a destinatarios nuevos; apruébalo aquí".
- **Mandatos que vencen y se revocan**, como los permisos de las apps, y agentes que se desconectan.
- **Congelar la tarjeta:** el agente la congela si ve un cobro raro, y solo la persona la descongela.
- **Explicaciones** con cifras del registro, y **precios reales** de la API pública de Belo.

### Extras, en este orden

1. **Suscripciones** ([sección 9](#9-suscripciones-primer-extra)).
2. **Cambiar permisos hablando** ([sección 10](#10-cambiar-permisos-hablando-segundo-extra)).
3. **Un segundo cliente:** otra IA contra el mismo mandato, para mostrar que recibe la misma
   respuesta.
4. **Tarjeta virtual por mandato, con permiso de un solo uso.** Un datáfono no espera a que un humano
   apruebe, así que el agente pide permiso *antes* de comprar y el motor abre una ventana corta para
   un comercio y un monto.

## 9. Suscripciones (primer extra)

Netflix no espera a que alguien le pague: se cobra solo, con la tarjeta guardada. El valor del agente
no está en pagar suscripciones sino en **vigilar y frenar** esos cobros automáticos.

| Qué | Cómo |
|---|---|
| Recordatorios | "Netflix te cobra 45 mil en 3 días." Los manda el servidor una vez al día, con reglas fijas |
| Subida de precio | El cobro se rechaza en el acto y se pregunta: "¿aceptas el nuevo precio o la cancelamos?" |
| Cancelar | El agente lo propone, la persona firma y los cobros futuros de ese comercio se rechazan |
| Detectar | El agente reconoce que "NFLX*NETFLIX.COM" es Netflix y que se repite cada mes, y propone agregarla; la persona confirma |

**Es posible en la vida real**, del lado de quien emite la tarjeta: Visa (Stop Payment Service) y
Mastercard (Payment Stop) ya permiten frenar los cobros recurrentes de un comercio. Dos límites que
decimos de frente: frena el cobro, no el contrato (hay que cancelar también en el comercio), y no
deshace cobros que ya pasaron.

## 10. Cambiar permisos hablando (segundo extra)

La persona le dice a su agente lo que quiere, el agente redacta el cambio de mandato, la app lo
muestra en lenguaje simple y la persona lo firma. Esa es la IA con intención: traducir una intención
a una regla verificable, siempre con la firma de la persona.

- "Avísame tres días antes de cada suscripción."
- "Si una suscripción sube de precio, recházala y pregúntame."
- "Págale el arriendo a @casero hasta 1,9 millones; si sube, pregúntame."
- "Si ves un cobro raro en mi tarjeta, congélala."

## 11. La demo

Guion propuesto; se afina con el pitch.

1. **Conexión en vivo:** un Claude real se conecta al servidor de mandatos.
2. **El arriendo:** con «Mis pagos fijos, solos» se paga solo (del 2 al 8) y se explica; con «Lo chico, solo» y «Yo apruebo todo» pide aprobación, y la
   solicitud llega al celular.
3. **La factura con trampa:** trae una orden escondida para pagarle a un desconocido. Se bloquea en las
   tres plantillas, con su motivo.
4. **Rendimientos:** mover el excedente es automático porque es interno, salvo en «Lo chico, solo», que no tiene
   ese permiso.
5. **Cobro raro:** el agente congela la tarjeta; solo la persona la descongela.
6. **Extra:** Netflix sube de precio; el cobro se rechaza y la persona decide.

**Respaldo:** el simulador repite los mismos encargos sin LLM, y hay un video grabado por si algo
falla en vivo.

## 12. Cómo cumplimos el reto

### Lo obligatorio

| El reto pide | Cómo lo resolvemos |
|---|---|
| Reglas claras | Mandatos con plantillas, todo con número y firmado por la persona; el agente puede consultarlos |
| Control humano | Aprobaciones desde el celular, con vencimiento; el agente nunca amplía sus permisos; revocar en un toque |
| Transparencia | Cada operación explica qué pasó, por qué, con cuánta plata y el motivo del agente, con cifras del registro |
| Usar el MCP o la API de Belo, o datos simulados | Simulación detrás de un puerto, con precios reales de Belo; lista para el MCP real |
| Nada sin límites ni con datos reales | Todo pasa por el motor; personas y montos ficticios |
| Demo de punta a punta con reglas y explicación | La matriz en vivo, con un agente real |

### Los criterios

| Criterio | Peso | Nuestra apuesta |
|---|---|---|
| Impacto en el reto | 30 % | Resolvemos el problema de fondo de Belo: abrir su MCP a cualquier agente sin que pueda salirse de lo que la persona firmó |
| Innovación | 20 % | La IA entiende, propone y explica; el código decide; la defensa contra instrucciones escondidas es estructural |
| Viabilidad técnica | 20 % | Funciona de punta a punta con un agente real; motor probado con la matriz; transacciones e idempotencia |
| Viabilidad de implementación | 20 % | Se conecta al MCP de Belo cambiando un adaptador, y va en la dirección de Visa y Mastercard |
| Presentación | 10 % | Un problema claro, un "portero" fácil de entender y una matriz que se ve en vivo |

## 13. Arquitectura en breve

```
Agente del usuario (Claude, Gemini CLI…)
          │  MCP
          ▼
Servidor de mandatos (Next.js en Vercel)
  motor de reglas · aprobaciones · explicaciones
          │
          ├──▶ Belo (hoy simulado, con precios reales)
          └──▶ Registro en Postgres (Supabase)
```

| Pieza | Elección |
|---|---|
| App y servidor MCP | Next.js en Vercel, con `mcp-handler` |
| Base de datos | Postgres en Supabase, con Drizzle |
| Precios | API pública de Belo (real), con caché y respaldo |
| Agente | Externo: el del usuario, conectado por MCP; el servidor no necesita un LLM |

Lo que cuida la plata: cada operación se decide y se ejecuta dentro de una transacción que bloquea el
mandato, con una clave única para que nunca se ejecute dos veces; el navegador nunca toca la base.
Detalle completo en [arquitectura.md](arquitectura.md).

## 14. Riesgos y cómo los respondemos

| Riesgo | Respuesta |
|---|---|
| "No construyeron un agente, construyeron un intermediario" | El agente es el que el usuario ya usa, y la demo lo muestra operando de punta a punta |
| Un agente que llame a Belo directo se salta el portero | Es el prototipo de lo que Belo debería correr en su backend; lo decimos de frente |
| La demo depende de que el modelo se porte bien | Simulador sin LLM y video de respaldo |
| El MCP real de Belo no trae lo que simulamos | Simulación mínima detrás de un puerto |
| Las suscripciones parecen "controles de tarjeta" | El agente es el protagonista: detecta, propone y explica; las reglas cortan |
| Supabase gratis pausa el proyecto tras una semana sin uso | Una tarea diaria lo mantiene activo |
| El link público se abusa | Tope de propuestas por minuto por agente |

### Piloto con Belo (propuesta)

| Paso | Qué | Para qué |
|---|---|---|
| 1 | Adaptador real detrás de `BeloPort` | Pasar de simulado a real sin tocar el motor |
| 2 | OAuth con la identidad de Belo y mandato firmado en su app | Quitar el token de la URL (ver arquitectura) |
| 3 | Grupo pequeño de usuarios que ya cobran en USDT, empezando en «Yo apruebo todo» | Ganar confianza antes de dejar salir plata sola |
| 4 | Medir: operaciones solas, aprobaciones a tiempo, intentos frenados, cero movimientos fuera del mandato | Decidir el precio por operación con datos (ver docs/pitch.md) |

## 15. Decisiones tomadas

| Decidimos | En vez de | Por qué |
|---|---|---|
| Construir los mandatos (capa de permisos) | Un bot de finanzas más | Reglas, aprobación y transparencia son obligatorias para todos; la capa de permisos es lo que Belo necesita para abrir su MCP |
| El agente lo pone el usuario (Claude por MCP) | Un agente propio con LLM en el servidor | Demuestra "cualquier IA" en vez de prometerlo, y no depende de una llave de API |
| Plantillas de mandato | Escribir reglas desde cero | Resuelven el arranque en frío y muestran en vivo que las reglas son datos |
| Moneda base en pesos colombianos (COLt) | Pesos argentinos | Colombia es el tercer mercado de Belo; el nivel «Lo chico, solo» se explica con pesos argentinos |
| Next.js en Vercel | Nuxt o Cloud Run | Es lo que el equipo domina, y en Vercel una función corre hasta 5 min |
| Supabase, en la cuenta de otro miembro del equipo, con Drizzle | Neon | Decisión del equipo; el código es Postgres estándar y se puede mudar cambiando la conexión |
| Precios reales de la API pública de Belo | Precios inventados | Realismo sin tocar datos de usuarios |
| Rendimientos como producto de Belo | Vaults de Morpho | El documento de Twin ubica esos vaults del lado del crédito |
| Congelar la tarjeta en el núcleo | Dejarlo como extra | Es barato y protege: frenar es gratis |
| Tarjeta virtual como extra | Hacerla para el domingo | Alcance; en la vida real depende de que el proveedor de tarjetas de Belo autorice en tiempo real |
| Suscripciones como primer extra, vigilando cobros | Que el agente "pague suscripciones" | Netflix se cobra solo; el valor está en vigilar y frenar |

## 16. Pendientes

- **Nombre del producto.**
- ~~**Conexión a Supabase:** la pasa quien tiene la cuenta.~~ Listo: proyecto `belo-mandatos` en
  us-east-1, con las 11 tablas migradas y RLS activo. Las cadenas de conexión se pasan por privado,
  nunca por el repo.
- **Preguntas para los mentores:** ¿qué herramientas trae el MCP de Belo? ¿El proveedor de tarjetas de
  Belo deja decidir cada cobro en tiempo real?
- **Belotag:** si alguien del equipo tiene cuenta en Belo, registrarlo en Equipos.
- **Reto extra Construye en Público:** decidir si participamos ([build-in-public.md](build-in-public.md)).
- **Repositorio público** unas horas antes del cierre, no a última hora.

## 17. Referencias

- [Visa Intelligent Commerce para agentes](https://developer.visa.com/use-cases/visa-intelligent-commerce-for-agents)
- [TechCrunch: Visa y Mastercard presentan compras con agentes de IA (abril de 2025)](https://techcrunch.com/2025/04/30/visa-and-mastercard-unveil-ai-powered-shopping)
- [Visa Stop Payment Service](https://developer.visa.com/capabilities/visa-stop-payment-service)
- [Mastercard: Payment Stop (Smart Subscriptions)](https://developer.mastercard.com/consumer-clarity/documentation/tutorials-and-guides/smart-subscriptions-action-types/payment-stop-action-questions/)
- [La República: Colombia es el tercer mercado de belo](https://www.larepublica.co/finanzas/edwin-rager-cofundador-de-belo-destaco-que-colombia-es-su-tercer-mercado-4418421)
- [API pública de precios de Belo](https://api.belo.app/public/price)

**Documentos del repositorio:** [reto.md](reto.md) (brief y criterios) · [problema.md](problema.md) ·
[mandatos.md](mandatos.md) · [arquitectura.md](arquitectura.md) ·
[simulacion-belo.md](simulacion-belo.md) · [twin-stablecoins.md](twin-stablecoins.md) ·
[build-in-public.md](build-in-public.md)
