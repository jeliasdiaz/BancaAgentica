# DESIGN.md: Mandatos, prototipo para Belo

Base de diseño de la interfaz. **Los tokens de `src/app/globals.css` (en main) mandan**; este archivo los
explica. Mandatos es un **prototipo para el reto de Belo en la Hackatón 30X**: se parece a Belo para que
el jurado lo sienta cercano a su app, pero no es la app oficial. Nunca se usan el logo, la marca gráfica,
las fotos ni las ilustraciones de Belo; la app tiene su propia marca (un escudo con un check) y dice
«prototipo» en cada pantalla (`PrototypeBadge`, `Wordmark`).

## Referencias

- **Belo (sitio público, leído como datos):** lienzo blanco o gris muy claro, tinta casi negra, un violeta
  eléctrico como único color de marca, tarjetas muy redondeadas (18 a 40 px), botones en píldora, letra
  Inter, textos cortos que hablan de tú a tú («tu dinero», «simple y sin burocracia»). De ahí salen la
  paleta, la forma y la voz; los valores se eligieron aquí, no se copiaron.
- **Refero, estilo «Phantom»** ([styles.refero.design](https://styles.refero.design/style/6144c3ae-fc57-4efe-b6ed-2b5eab2dc108)):
  billetera cripto con violeta sobre casi blanco. Se eligió entre las billeteras violetas (Phantom,
  Kraken, Rainbow, Slush) porque es la más cercana a Belo: un solo morado, tarjetas de 24 px sin ruido,
  píldoras en botones y etiquetas, un solo brillo suave en la acción principal. Se resumió con palabras
  propias; no se copió el archivo.
- **Antes:** el estilo «Era» de Refero (papel cálido y verde). Queda reemplazado por pedido del equipo:
  seguir la estética de Belo.

## Principios

1. **Una idea por pantalla.** Título que dice qué haces aquí, una línea de para qué, y una sola acción
   principal (violeta, en píldora, donde cae el pulgar).
2. **Una tarjeta violeta por pantalla, como mucho.** `BrandCard` resume lo importante (tu mandato, el paso
   en que vas, el saldo de prueba). El resto son tarjetas blancas.
3. **El color de estado es pequeño y con texto.** Verde `ok` = salió sola; ámbar `wait` = te pide
   permiso; rojo `stop` = frenada por tus reglas. Siempre en `Tone` (punto + palabra), nunca solo color.
4. **El violeta es de la marca y de la acción principal**, no de un estado. «Aprobar» es violeta porque es
   la acción; lo aprobado se muestra en verde.
5. **Filas como en una billetera:** `IconBubble` redonda, dos líneas (qué y detalle), chevron a la derecha.
6. **Cifras en la misma letra:** `.num` (cifras tabulares de Inter). Monospace solo para lo que se copia.

## Tokens

| Token (clase Tailwind) | Claro | Oscuro | Uso |
|---|---|---|---|
| `paper` | `#f4f4f7` | `#0b0a10` | Fondo de la app |
| `surface` | `#ffffff` | `#16141d` | Tarjetas, listas, barra inferior |
| `ink` / `ink-2` | `#0f0e13` / `#5c5967` | `#f3f2f7` / `#aaa6b6` | Texto / apoyo |
| `line` / `line-strong` | `#e7e6ec` / `#d3d1db` | `#26232f` / `#3a3645` | Líneas / bordes de controles |
| `accent` (+`hover`, `ink`, `tint`) | `#5d18d1` | `#a88dff` | Marca, acción principal, foco, pestaña activa |
| `ok` (+`tint`) **nuevo** | `#067a52` | `#4fd1a1` | Salió sola, aprobado, hecho |
| `wait` (+`tint`) | `#8f4c00` | `#f0b45c` | Te pide permiso |
| `stop` (+`tint`) | `#b42318` | `#f28b7f` | Frenada por tus reglas, quitar permisos |
| `brand-deep` (+`-ink`, `-ink-2`) **nuevo** | `#1c0d40` | `#221448` | Fondo de `BrandCard` / texto y apoyo encima |
| `brand-glow`, `brand-mint` **nuevo** | `#8b5cf6`, `#34e0a8` | igual | Brillo de la tarjeta violeta; detalle sobre fondo violeta |
| `rounded-card` **nuevo** | 24 px | | Tarjetas y hojas |
| `rounded-control` **nuevo** | 16 px | | Inputs, selects, filas tocables |
| `rounded-pill` / `rounded-full` | 9999 px | | Botones, etiquetas, pestañas |
| `shadow-card` / `shadow-pop` **nuevo** | sombra violeta suave | casi nada | Tarjetas / `BrandCard` y hojas flotantes |
| `.brand-card` **nuevo** | | | Fondo violeta profundo con brillo en la esquina |

Contraste (AA): `ink-2` sobre `paper` 6,2:1; `accent` sobre blanco 8,3:1; `ok` sobre `ok-tint` 4,7:1.

## Componentes (`src/components/ui.tsx`, `page-shell.tsx`, `app-nav.tsx`)

- **`Wordmark`**: `Mark` (escudo propio en cuadro violeta) + «Mandatos» + «prototipo para Belo».
- **`PrototypeBadge`**: píldora «Prototipo · reto Belo, Hackatón 30X». `PageShell` ya la pone arriba a
  la derecha; en Inicio va junto al `Wordmark`.
- **`Tone`**: `wait | done | stop | quiet | brand` (`done` ahora es verde `ok`; `brand` es violeta).
- **`Card`** y **`Sheet`**: blancas, `rounded-card`, `border-line`, `shadow-card`. `Sheet` mantiene su API.
- **`BrandCard`**: violeta profundo, texto blanco (`text-brand-deep-ink`, apoyo `text-brand-deep-ink-2`).
- **`IconBubble`**: círculo de 40 px con el tinte del tono.
- **`SectionTitle`**, **`Skeleton`**, **`ChevronRight`**, **`ArrowLeft`**: misma API.
- **Botón principal** (lo define `buttonClass` en `action-form.tsx`): `h-12 rounded-full bg-accent
  text-accent-ink font-semibold hover:bg-accent-hover`. Secundario: `rounded-full border-line-strong
  bg-surface text-ink`. Peligro: `rounded-full bg-stop-tint text-stop`.
- **Barra inferior**: blanca translúcida; la pestaña activa lleva el icono dentro de una píldora
  `accent-tint` y el texto en violeta.
- **`PageShell`**: «Inicio» como píldora blanca, `PrototypeBadge`, título de 30 px, apoyo de 16 px.

## Medidas

- **Ancho:** una columna, `max-w-xl`, `px-4` (16 px). Se revisa a 360 y 390 px; el juez es un iPhone.
- **Texto (Inter):** título 30 px semibold, interlineado 1,1; sección 17 px; cuerpo 16/24 px; apoyo 14 px;
  etiqueta 12-13 px. Pesos 400, 500 y 600; nada más grueso.
- **Controles:** mínimo 44 px (`h-11`); principal 48 px (`h-12`).
- **Espacios:** 24 px entre título y contenido, 40 px entre secciones, 20 px de relleno en tarjetas.
- **Movimiento:** `.btn-press` (120 ms) y colores de 150 ms; todo se apaga con `prefers-reduced-motion`.

## Voz

Como Belo: de tú, frases cortas, verbos simples, cero tecnicismo en lo que ve la persona.
Usar: «tu cuenta», «tus reglas», «tu agente», «te pide permiso», «salió sola», «frenada por tus reglas»,
«aprobar», «rechazar», «no se movió plata». Evitar: «sin riesgo», «garantizado», «revolucionario»,
«mágico», siglas (API, MCP, token) fuera de la pantalla Conectar, signos de admiración y emojis en la
interfaz. Nunca decir que es la app de Belo: es «un prototipo para Belo».

## Estados de cada pantalla

- **Carga:** `<Suspense>` con `Skeleton` de la misma forma (hace falta por `cacheComponents`).
- **Vacío:** una línea que dice qué va a aparecer y cómo se llena, en tarjeta con borde punteado.
- **Error de la ruta:** `RouteError`: qué pasó, «no se movió plata» y reintentar.
- **Error de una acción:** en la misma forma, `role="alert"`, en `stop-tint`.
- **Cuenta compartida:** se esconden las acciones que cambian algo y aparece `OwnDemoNotice`.

## Accesibilidad

Foco visible (`:focus-visible`, violeta), contraste AA, `lang="es"`, cada input con `<label>`,
resultados en `aria-live`, botones con texto, objetivos de 44 px, estados con palabra además del color,
`inputmode="decimal"` en montos.
