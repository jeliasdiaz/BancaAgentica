# Plan del equipo

> **5 personas · del viernes 27 nov, 22:45, al domingo 29 nov, 12:00 (hora Colombia).**
> Qué construimos: [propuesta.md](propuesta.md). Cómo está hecho: [arquitectura.md](arquitectura.md).
> El estado vivo está en GitHub ([issues](https://github.com/jeliasdiaz/BancaAgentica/issues) y
> [milestones](https://github.com/jeliasdiaz/BancaAgentica/milestones)). Este archivo tiene las reglas;
> no se usa como checklist.

## Cómo empezar (cada persona)

1. Pídele a Jose acceso al repo y clónalo.
2. Lee [propuesta.md](propuesta.md) (10 min) y la parte de tu carril en [arquitectura.md](arquitectura.md).
3. Corre `npm install` y `npm test`; los tests deben pasar. Con `npm run dev` levantas la app en
   http://localhost:3000.
4. La base de datos ya está migrada en Supabase. Las cadenas de conexión se pasan por privado y van en
   `.env.local` (ver el [README](../README.md)), nunca en el repo ni en el grupo. Mientras llegan los
   servicios reales, la interfaz y el MCP trabajan contra un fake en memoria (`SERVICES=fake`, issue
   #5), que usa el motor real.
5. Si trabajas con un asistente de IA, pídele que lea primero `CLAUDE.md` y `docs/`.
6. Toma un issue de tu carril, asígnatelo, crea tu rama (`carril/tema`) y abre el PR con
   `Closes #N`.

## Calendario e hitos

| Hito | Cuándo | Listo cuando… |
|---|---|---|
| **M0 · Contratos** | Sáb 01:30 | El repo compila, el CI está verde, los contratos y el fake están fusionados, el motor y la matriz pasan, los issues están creados y el equipo tiene acceso |
| Arranque | Sáb 09:00 | Checkpoint de 10 min; cada carril toma sus issues |
| **M1 · Esqueleto de punta a punta** | Sáb 14:00 | En el deploy, un Claude real conectado por MCP propone el arriendo; con Escudo, la aprobación aparece en el celular; al aprobar queda ejecutada y en la actividad. Supabase conectado |
| **M2 · Núcleo completo** | Sáb 21:00 | Corre la matriz completa (3 plantillas); la factura con trampa se bloquea; funcionan rendimientos, congelar y descongelar, revocar y vencer, simulador, `/conectar` y explicaciones; capturas a 390 y 360 px |
| **M3 · Suscripciones** | Dom 01:00 | Solo si M2 pasó: Netflix normal, subida de precio, cancelar y recordatorio |
| Congelamiento | Dom 08:30 | Desde aquí solo se arreglan bloqueantes |
| **M4 · Entrega** | Dom 11:30 | Video, diapositivas, README, repo público y formulario enviado (cierre: 12:00) |
| Construye en Público | Hasta mar 1 dic | Publicaciones enviadas al grupo |

## Carriles (uno por persona)

Cada carril es dueño de sus carpetas; así casi no hay conflictos de git.

| Carril | Dueño | Carpetas | Responsabilidades | Respaldo |
|---|---|---|---|---|
| **Motor y dominio** | Willmar | `src/domain/**` | `evaluate()` y casos borde, `evaluateCardCharge()`, plantillas, `explain()`, dinero, tests | Datos |
| **Datos y servicios** | Yader | `src/db/**`, `src/services/**`, `src/adapters/**`, `drizzle/**` | Esquema, migraciones, semilla, operaciones con transacción e idempotencia, Belo simulado, precios, cron, cuentas de demo, suscripciones | Motor |
| **MCP, integración y despliegue** | Jose | `src/mcp/**`, `src/app/api/**`, `.github/**` | Servidor MCP y tokens, conectar Claude, deploy en Vercel, variables de entorno, mantener `main` sana, revisar PRs | Interfaz |
| **Interfaz móvil** | Eliud | `src/app/**` (páginas), `src/components/**` | Inicio, aprobar, mandato, simulador, conectar, suscripciones; capturas a 390 y 360 px en cada PR | MCP |
| **Producto, pitch y comunidad** | Eduardo | `docs/**`, `README.md` | Guion, diapositivas, video, README, Construye en Público, entrevista, preguntas a mentores, prueba del guion, mantener el tablero, textos | Todos |

## Contratos primero

Para que nadie espere a nadie:

- **`src/domain/engine/rules.ts`**: tipos del dominio (propuestas, contexto, veredictos) y esquema
  zod del mandato.
- **`src/services/contracts.ts`**: las funciones que llaman la interfaz y el MCP. Todas las que
  mueven plata devuelven un `OperationResult`.
- **`src/services/fake.ts`**: implementación en memoria que usa el motor real. Interfaz y MCP
  construyen contra el fake; el día que Datos termine, se cambia con `SERVICES=db`.
- **Cambiar un contrato** exige un PR con la etiqueta `contrato`, aviso en el grupo y revisión de los
  carriles que lo usan.

## Tablero

- **Issues por hito (milestone) y carril (etiqueta).** Etiquetas: `carril:motor`, `carril:datos`,
  `carril:mcp`, `carril:interfaz`, `carril:producto`; `debe`, `debería`, `podría`; `contrato`.
- **Columnas del Project:** Por hacer · En curso · En revisión · Bloqueado · Hecho.
- **Cada quien mueve sus tarjetas.** Una tarjeta bloqueada lleva un comentario: qué falta y quién lo
  resuelve. Producto revisa el tablero en cada checkpoint.
- **Cada issue cabe en 3 h o menos**; si no, se parte.

## Reglas de trabajo

- **`main` siempre desplegable.** Vercel publica `main`, y cada PR trae un link de vista previa para
  revisarlo en el celular.
- **Ramas y PRs:**
  - Una rama por issue (`carril/tema`, por ejemplo `ui/aprobar`), con PR pequeño y `Closes #N`.
  - Se fusiona con CI verde y una revisión rápida de otro carril. Si nadie revisa en 30 min y el CI
    está verde, fusiona el dueño.
- **Archivos con riesgo de conflicto:**
  - `package.json` y el lockfile: las dependencias nuevas van en un PR aparte, que se fusiona rápido.
  - `src/db/schema.ts`: solo lo toca Datos.
  - Contratos: PR con la etiqueta `contrato`.
- **Qué cuenta como "hecho":**
  - fusionado con CI verde;
  - con tests en motor y servicios;
  - revisado en la vista previa;
  - en interfaz, con capturas a 390 y 360 px en el PR (el juez final es un iPhone con Safari).
- **Commits en inglés y sin atribución a IA.**
- **Secretos solo en variables de entorno** (Vercel y `.env.local`), nunca en el repo: el repo se va a
  hacer público.

## Rituales

- **Checkpoints de 10 min** en el grupo del equipo: sáb 09:00, 14:00, 18:00 y 21:00; dom 07:00 y
  08:30. Cada quien responde Hecho / Sigue / Bloqueado.
- **Bloqueos:** se publican de inmediato, con @ a quien lo resuelve; respuesta en 30 min o menos.
- **Si `main` se rompe:** quien la rompió la arregla antes de seguir. Si no está, MCP revierte.

## Líneas de corte (decididas antes de la presión)

- **Sáb 15:00 sin M1:** todo el equipo a destrabar el esqueleto. Se recortan las cuentas por
  visitante (queda una sola) y `/conectar` con tokens (quedan instrucciones fijas).
- **Sáb 22:00 sin M2:** no hay extras; la noche es para pulir el núcleo.
- **Dom 08:30:** nada nuevo.
- **Orden de recorte dentro del núcleo** (primero lo menos crítico): cuentas por visitante → tokens
  en `/conectar` → tope por minuto → rendimientos → conversiones.
- **Nunca se recorta:** la matriz, la aprobación en el celular, la factura con trampa, congelar la
  tarjeta y las explicaciones.

## Construye en Público (dueño: Producto; todos aportan)

| Pts | Actividad | Quién y cuándo |
|---|---|---|
| 20 | Publicación: qué reto elegimos y por qué (etiquetando a 30X) | Producto, vie noche o sáb temprano |
| 10 | Imagen "Estoy participando" | Producto, sáb mañana |
| 30 | Entrevista a alguien que viva el problema (3 hallazgos) | Producto o quien conozca a un freelancer, sáb mañana; los hallazgos van al pitch |
| 20 | Videollamada con otro equipo + publicación | Cualquiera, sáb tarde |
| 20 | Probar la demo de otro equipo y comentar | Cualquiera, sáb noche |
| 20 | Antes y después del prototipo | Producto + Interfaz, dom |
| 10 c/u | Test de AI Builder, meme, prompt que nos salvó el día, resolver una duda en el canal, conectar con 5 personas de otros países | Repartidas entre todos |

Cada publicación etiqueta a 30X y a Makers, usa #Hackathon30X y su link se manda al grupo de
Construye en Público, hasta el martes 1 dic. Hay que confirmar en Recursos si los puntos son por
equipo o por persona. Detalle en [build-in-public.md](build-in-public.md).

## Riesgos

| Riesgo | Respuesta |
|---|---|
| La conexión a Supabase llega tarde | Datos arranca con PGlite local y el resto usa el fake; Supabase tiene que estar listo antes de las 12:00 del sábado |
| Cambios de contrato a mitad de camino | PR con la etiqueta `contrato`, aviso y revisión |
| Todo se integra al final y no encaja | El esqueleto de punta a punta a las 14:00 obliga a integrar temprano |
| Alguien se cae (sueño, imprevisto) | Cada carril tiene respaldo |
| Vercel Hobby no tiene equipos | El proyecto vive en la cuenta de Jose; los demás revisan por los links de vista previa |
| Claude.ai no se conecta | Plan B: Claude Code como cliente; plan C: el simulador |
| La demo en vivo falla | Video grabado el domingo por la mañana |
