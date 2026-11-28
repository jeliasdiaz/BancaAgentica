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
| 3. `operations.propose()` con Belo simulado y precios | Pendiente |
| 4. Servidor MCP | Pendiente |
| 5. Interfaz móvil: pendientes y aprobar | Pendiente |
| 6. Deploy en Vercel y conexión desde Claude.ai | Pendiente |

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
