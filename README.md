# Mandatos para Belo

**Reto Belo · Banca agéntica · Hackathon 30X.** La capa de permisos que deja que cualquier agente de IA
(Claude, ChatGPT…) opere una cuenta de Belo sin riesgo. La persona firma un mandato (qué puede hacer
el agente, con qué límites y hasta cuándo); el agente propone; un motor de reglas decide `auto`,
`aprobar` o `bloquear`; lo importante lo aprueba la persona desde el celular, y todo queda explicado
con cifras del registro.

La propuesta completa está en [docs/propuesta.md](docs/propuesta.md) y la arquitectura en
[docs/arquitectura.md](docs/arquitectura.md).

## Estado

| Paso ([arquitectura §17](docs/arquitectura.md#17-orden-de-construcción)) | Estado |
|---|---|
| 1. Motor, plantillas y matriz en tests | Listo: `src/domain/engine/` |
| 2. Esquema Drizzle y migración en Supabase | Listo (falta la semilla de demo): `src/db/`, `drizzle/` |
| 3. `operations.propose()` con Belo simulado y precios | Listo: `src/services/` en memoria (`SERVICES=fake`) y con Postgres (`SERVICES=db`, #9), con precios en vivo de Belo |
| 4. Servidor MCP | Listo: `src/mcp/`, `/api/mcp` y `/api/mcp/<token>`, con las 9 herramientas del núcleo (faltan las de suscripciones y cambiar el mandato) |
| 5. Interfaz móvil: pendientes y aprobar | Pendiente |
| 6. Deploy en Vercel y conexión desde Claude.ai | Listo: https://banca-agentica.vercel.app, conectado desde Claude.ai |

## Correr el proyecto

Requiere Node 20 o superior.

```bash
npm install
cp .env.example .env.local   # y llena las variables (ver abajo)
npm test                     # motor, matriz, precios y fechas
npm run db:migrate           # crea las tablas en Supabase
npm run db:check             # verifica tablas, RLS y migraciones
npm run dev                  # http://localhost:3000
```

| Variable | Para qué |
|---|---|
| `DATABASE_URL` | Pooler de Supabase en modo transacción (puerto 6543): la app |
| `DATABASE_URL_MIGRATIONS` | Pooler en modo sesión (puerto 5432): migraciones |
| `SESSION_SECRET` | Firmar la cookie de la demo |
| `CRON_SECRET` | Proteger la ruta del cron |
| `OWNER_KEY` | Llave del dueño de la cuenta demo compartida (24 caracteres o más). Cambiarla anula las cookies de dueño anteriores |
| `SERVICES` | `fake` (por defecto, en memoria: una copia por instancia) o `db` (Postgres: la misma cuenta en todas las instancias; es lo que va en Vercel) |
| `MCP_DEMO_TOKEN` | Token fijo (24 caracteres o más) para conectar un agente a la cuenta demo compartida, como el conector de Claude.ai de la demo. Funciona con `fake` y con `db` |
| `MCP_PROPOSALS_PER_MINUTE` | Tope de propuestas por minuto por agente (por defecto 10). Congelar la tarjeta no cuenta |

## Conectar un agente por MCP

El servidor MCP está en `/api/mcp`, con `Authorization: Bearer <token>`. También está en
`/api/mcp/<token>`, para clientes que no pueden mandar ese encabezado.

- **Claude Code:** `claude mcp add --transport http belo-mandatos http://localhost:3000/api/mcp --header "Authorization: Bearer $MCP_DEMO_TOKEN"`
- **Claude.ai:** Personalizar → Conectores → Agregar conector personalizado.
  - URL: `https://banca-agentica.vercel.app/api/mcp/<token>`
  - Elegir "No sign-in" y no agregar encabezados.
  - Va así porque Claude.ai reserva `Authorization` para OAuth y los nombres de encabezado propios necesitan aprobación de Anthropic.
- **MCP Inspector:** `npx @modelcontextprotocol/inspector`, transporte Streamable HTTP, con cualquiera de las dos formas.

## Cuentas de demo y tokens (para la interfaz)

Cada navegador ve su propia cuenta de demo o, si no tiene, la compartida (`demo`). La cuenta sale siempre
de una cookie firmada con `SESSION_SECRET` (`bm_session`), nunca del cuerpo de la petición.

| Ruta | Qué hace |
|---|---|
| `POST /api/demo` | Crea una cuenta sembrada (`{ "template": "escudo" }` es opcional) y deja la cookie |
| `GET /api/demo` | Qué cuenta ve este navegador: `{ accountId, shared }` |
| `POST /api/demo/reset` | Reinicia la cuenta propia. La compartida, solo su dueño o `Authorization: Bearer <CRON_SECRET>` |
| `POST /api/demo/owner` | `{ "key": "<OWNER_KEY>" }` deja la cookie de dueño de la cuenta compartida. La usa `/entrar#<OWNER_KEY>` |
| `DELETE /api/demo/owner` | Olvida la cookie de este navegador |
| `GET /api/connections` | Agentes conectados a la cuenta |
| `POST /api/connections` | Token nuevo (`{ "label": "Claude de Ana" }` es opcional), que se muestra una sola vez, con `mcpUrl` para Claude.ai y `claudeCode` |
| `DELETE /api/connections/<id>` | Desconecta un agente: su token deja de servir al instante |

En la cuenta compartida cualquiera puede mirar, pero solo decide su dueño (aprobar, rechazar, descongelar, tokens y
reinicio). Sin `OWNER_KEY` no decide nadie.

En páginas y server actions, `currentAccount()` (`src/server/current-account.ts`) devuelve la misma cuenta y
`canDecide`. Toda server action que actúe como la persona tiene que revisarlo.
Con `SERVICES=fake`, cada instancia de Vercel guarda sus cuentas en memoria: una cuenta propia puede
desaparecer en un arranque en frío y el navegador vuelve a la compartida. Con `SERVICES=db` eso no pasa.

El token en la URL puede quedar en los registros del servidor. Para la demo, con datos ficticios, sirve; en
producción iría OAuth con la identidad de Belo.

Si la contraseña de la base tiene caracteres especiales (`@ # : / ? %`), va codificada en la URL
(`@` → `%40`, `#` → `%23`).

## Estructura

```
src/domain/engine/   motor de mandatos (puro): evaluate(), cobros con tarjeta, reglas y plantillas
src/domain/          dinero en decimal, cotizaciones, fechas en hora local
src/db/              esquema Drizzle y cliente Postgres
drizzle/             migraciones SQL
data/                foto de precios de respaldo (API pública de Belo)
docs/                propuesta, reto, mandatos, arquitectura, simulación de Belo
```

## Datos

Personas, belotags y montos son ficticios. Los precios son reales, de la API pública de Belo
(`https://api.belo.app/public/price`).
