# BancaAgentica — Reto Belo, Hackathon 30X

Agente financiero delegable para Latinoamérica sobre los productos de Belo (MCP/API), con reglas,
aprobación humana y explicaciones en lenguaje simple. **Entrega: domingo 29 nov 2026, 12:00 p. m.**
Repositorio público.

## Lee primero

| Qué | Dónde |
|---|---|
| Brief del reto y criterios de evaluación | [docs/reto.md](docs/reto.md) |
| El problema, la tesis de diseño y la persona | [docs/problema.md](docs/problema.md) |
| Cómo se simula Belo mientras llega el MCP | [docs/simulacion-belo.md](docs/simulacion-belo.md) |
| Twin Stablecoins: contratos, pools, vaults, bridge, API de precios | [docs/twin-stablecoins.md](docs/twin-stablecoins.md) |
| Reto extra Construye en Público | [docs/build-in-public.md](docs/build-in-public.md) |

## Reglas no negociables

1. **El LLM propone, el código decide.** Ninguna operación que mueva plata se ejecuta sin pasar por
   el motor de reglas determinístico (`auto` / `aprobar` / `bloquear`). Los límites nunca viven en
   un prompt.
2. **Control humano:** toda operación sobre el umbral del usuario queda pendiente hasta su
   aprobación explícita.
3. **Transparencia:** cada operación deja un registro con qué, por qué, cuánto y qué regla aplicó,
   en español simple.
4. **Cero datos reales de usuarios.** Personas, belotags y montos son ficticios. Los precios sí son
   reales (`api.belo.app/public/price`).
5. **Belo detrás de un puerto.** Solo el adaptador conoce Belo; cambiar simulado → MCP real no toca
   nada más.
6. **Dinero en decimal, nunca float.** La API de precios devuelve strings; 18 decimals on-chain.
7. **Rendimiento con aviso:** las Twin Stablecoins no rinden; si el agente usa un vault, la
   explicación dice que es de un protocolo de terceros y tiene riesgo.

## Alcance

Una persona, un flujo de punta a punta que funcione de verdad, antes que cuatro a medias. La demo
debe mostrar al menos una operación completa con su regla y su explicación.

## Convenciones

- Idioma: docs y UI en español; código, nombres e identificadores en inglés; commits en inglés.
- Commits en `main` al cerrar cada paso funcional, sin atribución a Claude.
- Push solo cuando Jose lo pida.
