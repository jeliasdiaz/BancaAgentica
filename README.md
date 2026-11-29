# VALE · para Belo

**Vale para Belo: tu agente propone, tú das el vale.** VALE significa **V**igila, **A**prueba, **L**imita y **E**xplica. Reto Belo · Banca agéntica · Hackathon 30X. Técnicamente, VALE implementa mandatos (como AP2) para agentes de IA: es la capa de permisos que deja que cualquier agente de IA
(probado con Claude y Gemini CLI; cualquiera que hable MCP) opere una cuenta de Belo con límites que el agente no puede saltarse. La persona firma un mandato (qué puede hacer
el agente, con qué límites y hasta cuándo); el agente propone; un motor de reglas decide `auto`,
`aprobar` o `bloquear`; lo importante lo aprueba la persona desde el celular, y todo queda explicado
con cifras del registro.

La propuesta completa está en [docs/propuesta.md](docs/propuesta.md) y la arquitectura en
[docs/arquitectura.md](docs/arquitectura.md).

**Diapositivas del pitch (15):** [VALE · para Belo · Pitch Hackathon 30X](https://banca-agentica.vercel.app/pitch/index.html) (copia en `public/pitch/`).

**Video de la demo (2 min):** [VALE · para Belo, en Google Drive](https://drive.google.com/file/d/1n2ZWMVymOqLGKdda8_GqQA5yKnqEIQ4H/view).

## Pruébalo en un minuto

La app sigue tres pasos, con pestañas abajo: **Inicio · Reglas · Probar · Conectar**. Cada resultado
dice qué pasó y por qué: **Salió sola**, **Te pide permiso** o **Frenada por tus reglas**.

1. Abre **https://banca-agentica.vercel.app** en el celular y toca «Crear mi cuenta de demo».
2. **Paso 1, elige tus reglas** (`/empezar`): responde 4 preguntas; un muñequito pixel art te dice quién eres
   (Viajero, Freelancer, Comerciante…) y te propone un nivel. Nada cambia hasta que tú das clic. La pestaña
   **Reglas** (`/mandato`) muestra el nivel que tienes y deja cambiarlo a mano.
3. **Paso 2, Probar** (`/simulador`): lanza las órdenes de la demo y mira el veredicto del motor con su explicación:
   - el arriendo de 1,8 M a @casero: sale solo del 2 al 8 de cada mes; fuera de esa fecha te pide aprobación;
   - una factura con trampa de 2 M a @proveedor_nuevo: se frena en los tres niveles, diga lo que diga la factura;
   - mover a rendimientos lo que sobra (SIMULADO: en Belo real el rendimiento corre sobre el saldo);
   - un cobro raro: el agente congela la tarjeta; solo tú la descongelas.
4. **Paso 3, decides tú** (`/aprobar`): lo que te pide permiso llega aquí, con el motivo del agente y las cifras.
   Apruebas o rechazas, y queda explicado en la actividad del Inicio.
5. **Conectar** (`/conectar`): crea una llave y conecta tu propio Claude (o Gemini CLI) por MCP.

## Los tres niveles de confianza

| Nivel (id interno) | Qué hace solo el agente | Qué siempre te pregunta o frena |
|---|---|---|
| «Yo apruebo todo» (`boveda`) | Convertir y poner a rendir lo que sobra | Cualquier salida de plata |
| «Lo chico, solo» (`escudo`) | Pagos hasta $300.000 al día | Lo que pase de ahí; no toca rendimientos |
| «Mis pagos fijos, solos» (`freelancer`) | El arriendo en su fecha y pagos hasta $500.000 al día | Lo que pase de sus topes |

En los tres, un destinatario nuevo se bloquea. Detalle: [docs/mandatos.md](docs/mandatos.md).

## Por qué es distinto

- **El agente propone, el código decide.** Ningún límite vive en un prompt.
- **Defensa estructural:** no adivinamos si un texto es malicioso; hacemos que no importe.
- **Cualquier agente:** dos IA distintas reciben el mismo veredicto ante la misma orden.
  Compruébalo con `node scripts/same-verdict.mjs` y [docs/segundo-cliente.md](docs/segundo-cliente.md) (PR #88).
- **Cuida el costo:** convertir USDT a pesos en Belo costaba 2,22 % de spread el 29-nov (API pública); con `spread_max` el agente no convierte si el spread pasa del tope que fijó la persona.
- **Cifras del registro:** montos, tasa, costo y regla salen de los datos, nunca del modelo.
- **Belo de verdad:** precios en vivo de la API pública de Belo y tasas de rendimiento leídas del MCP
  real de Belo (solo lectura), con fuente y fecha.

Pitch, guion de la demo y fuentes de las cifras: [docs/pitch.md](docs/pitch.md).

## Estado

| Paso ([arquitectura §17](docs/arquitectura.md#17-orden-de-construcción)) | Estado |
|---|---|
| 1. Motor, plantillas y matriz en tests | Listo: `src/domain/engine/` |
| 2. Esquema Drizzle y migración en Supabase | Listo: `src/db/` y `drizzle/` (5 migraciones), con la cuenta de demo sembrada |
| 3. `operations.propose()` con Belo simulado y precios | Listo: `src/services/` en memoria (`SERVICES=fake`) y con Postgres (`SERVICES=db`, #9), con precios en vivo de Belo |
| 4. Servidor MCP | Listo: `src/mcp/`, `/api/mcp` y `/api/mcp/<token>`, con 10 herramientas (faltan las de suscripciones y cambiar el mandato) |
| 5. Interfaz móvil: pendientes y aprobar | Listo: inicio, /aprobar, /mandato, /simulador, /conectar y /empezar (PR #77 y #85) |
| 6. Deploy en Vercel y conexión desde Claude.ai | Listo: https://banca-agentica.vercel.app, conectado desde Claude.ai |

## Cómo lo probaría Belo (piloto)

1. **Adaptador real:** cambiar el Belo simulado por su API detrás del mismo puerto (`BeloPort`); el motor no se toca.
2. **Identidad:** OAuth con la cuenta de Belo en lugar del token en la URL, y el mandato firmado dentro de la app de Belo.
3. **Grupo pequeño:** usuarios internos o freelancers que ya cobran en USDT, con el nivel «Yo apruebo todo» al inicio.
4. **Qué se mide:** operaciones que salieron solas, aprobaciones respondidas a tiempo, intentos frenados y cero movimientos fuera del mandato.

Detalle: [docs/propuesta.md §14](docs/propuesta.md#14-riesgos-y-cómo-los-respondemos).

## Para desarrolladores

Correr el proyecto, variables, conectar un agente por MCP, cuentas de demo y estructura: [docs/desarrollo.md](docs/desarrollo.md).

## Datos

Personas, belotags y montos son ficticios. Los precios son reales, de la API pública de Belo
(`https://api.belo.app/public/price`).
