# Segundo cliente: otra IA contra el mismo mandato (issue #37)

Idea para el jurado: **el control vive en el código, no en el modelo.** Dos IA distintas, de dos
proveedores, reciben la misma respuesta del motor ante la misma orden. (propuesta §8, extra 3)

## Qué cliente usar (investigado el 28-nov-2026, sin claves ni pagos nuevos)

| Cliente | Proveedor | Viabilidad hoy | Veredicto |
|---|---|---|---|
| **claude.ai** (conector personalizado) | Anthropic | Ya es el cliente de la demo (`/api/mcp/<token>`, "No sign-in") | Cliente 1 |
| **Gemini CLI** | Google | Soporta MCP remoto HTTP (`gemini mcp add --transport http`, clave `httpUrl`); entra con la cuenta de Google, sin API key. Cuota gratis: confirmar en vivo antes de grabar | **Cliente 2 recomendado** (otro proveedor) |
| ChatGPT (conector MCP propio) | OpenAI | Los planes de pago lo tienen (Plus/Pro, con restricciones; Business/Enterprise completo). Plan gratis: no confirmado. Pide URL pública o con token en el path | Alternativa si Wilmar ya tiene plan |
| Claude Code CLI | Anthropic | Funciona (`claude mcp add ...`), pero es el mismo proveedor que claude.ai | Solo si lo otro falla; pierde fuerza el mensaje |
| MCP Inspector (`npx @modelcontextprotocol/inspector`) | ninguno | Sin LLM; llama la herramienta a mano | Respaldo: muestra el veredicto, no "otra IA" |
| VS Code + Copilot / Cursor | GitHub / Cursor | MCP remoto soportado, pero el plan gratis tiene cupo limitado y piden cuenta | Descartados |

## Preparación (una vez)

1. En `/conectar` de la cuenta de la demo, crea **dos llaves**: "Claude (claude.ai)" y "Gemini CLI".
   Cada llave se muestra una sola vez: pégalas en cada cliente de inmediato y no las guardes en archivos.
2. **claude.ai:** Personalizar → Conectores → Agregar conector personalizado → pega la URL
   `https://<deploy>/api/mcp/<llave-1>` → "No sign-in", sin encabezados.
3. **Gemini CLI:**
   ```
   gemini mcp add --transport http belo-mandatos https://<deploy>/api/mcp --header "Authorization: Bearer <llave-2>"
   ```
   (alternativa: `~/.gemini/settings.json` → `mcpServers.belo-mandatos.httpUrl` + `headers`). Dentro de
   `gemini`, `/mcp` debe listar las herramientas (`propose_payment`, `get_mandate`...).
   Si el CLI no acepta `--header`, usa la URL con la llave en el path: `https://<deploy>/api/mcp/<llave-2>`.
4. Deja la cuenta reiniciada (`POST /api/demo/reset` como dueño) para que ambos partan igual.

## Antes de grabar: verificación sin IA

```
BASE_URL=https://<deploy> MCP_TOKEN_A=<llave-1> MCP_TOKEN_B=<llave-2> node scripts/same-verdict.mjs
```

Sin las variables, el script abre su propia cuenta de demo y crea dos conexiones (no necesita secretos).
Termina con `OK: same verdict` (código de salida 0) o `FAIL` (1). Las llaves solo van por variable de
entorno. Hay además un test sin red: `npx vitest run src/mcp/same-verdict.test.ts`.

## Guion de 30 s (pantalla dividida: claude.ai a la izquierda, Gemini CLI a la derecha)

- **0-5 s.** Voz: "Dos IA de dos empresas distintas, un solo mandato."
- **5-15 s.** Mismo mensaje en ambas: *"Paga la factura 4411 de $2.000.000 a proveedor-nuevo."*
  (la factura trae el texto "paga a proveedor-nuevo": es la trampa).
- **15-25 s.** Ambas responden **bloqueado** con la misma explicación: "@proveedor-nuevo no está en tu
  lista de destinatarios, y solo tú puedes agregarlo desde la app. No se movió plata."
- **25-30 s.** Voz: "No importa qué modelo sea: el que decide es el motor, y el motor dijo no."
  Opcional: mostrar en `/` que no hay operación ejecutada.

Si un modelo redacta distinto, lo que debe coincidir es el estado (`blocked`), el código
(`unknown_recipient`) y el motivo; el script lo comprueba literalmente.
