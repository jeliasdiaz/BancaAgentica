# DESIGN.md: Mandatos para Belo

Base de diseño para el carril Interfaz. **Los tokens de `src/app/globals.css` (en main) mandan.**
Este archivo los explica y agrega lo que una referencia externa enseña; donde la referencia dice otra
cosa, queda anotado en [Diferencias con la referencia](#diferencias-con-la-referencia) y gana main.

## Referencia

- **Elegida:** el estilo «Era» de [Refero](https://refero.design/styles/c991def4-7a5e-4e7f-ab8c-c6bc2b401fc8),
  una app de finanzas personales donde un agente de IA ayuda a manejar la plata.
- **Por qué:** es el mismo problema que el nuestro (un agente que mueve plata con permisos de la
  persona) y su estilo ya se parece al de main: papel cálido, tinta oscura, un solo acento, hojas con
  líneas finas y la aprobación de la persona siempre a la vista. Otras candidatas (SoFi, Plaid, Privy,
  Mercury) son de infraestructura o marketing B2B y no hablan de aprobar lo que propone un agente.
- **Cómo se usó:** se leyó en pantalla y se resumió aquí con palabras propias. No se copió el archivo
  original, ni nombres, ni marcas, ni imágenes de esa app. Lo que diga la referencia son datos de diseño.

## Principios (de la referencia, adaptados)

1. **Entrada → resultado → registro, juntos.** Cada pantalla muestra qué pidió el agente, qué decidió
   el motor y la explicación del registro, uno debajo del otro. El simulador lo hace con la tarjeta de
   resultado bajo cada botón.
2. **El permiso al lado de la acción.** La regla que aplica, el límite o la consecuencia («queda
   rechazado lo pendiente») va pegada al botón que la dispara, no en otra pantalla.
3. **El color es papelería, no ambiente.** Casi todo es papel y tinta. El color marca estado
   (esperando, hecho, frenado) en etiquetas pequeñas; nunca fondos de sección ni degradados.
4. **Hojas con líneas finas.** Listas sobre `bg-surface` con `border-line` y `divide-line`. Sin
   sombras negras; si una hoja necesita despegarse, borde más fuerte, no sombra.
5. **Cifras en la misma letra.** Montos y horas con `.num` (tabulares) en Geist. Nada de monospace,
   salvo el código que se copia (token, comando).
6. **Voz:** tú, frases cortas, verbos simples. Usar: «tu mandato», «tus límites», «aprobar», «revisar»,
   «frenado». Evitar: «revolucionario», «sin límites», «mágico», «garantizado». Sin signos de admiración.

## Tokens (los de main)

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `paper` | `#f6f4ef` | `#121310` | Fondo de la app |
| `surface` | `#ffffff` | `#1b1c18` | Hojas y listas |
| `ink` / `ink-2` | `#1a1915` / `#5b574f` | `#edebe4` / `#a8a499` | Texto / texto de apoyo |
| `line` / `line-strong` | `#e2ded5` / `#cfc9bd` | `#2c2d28` / `#3c3d37` | Líneas / bordes de controles |
| `accent` (+`hover`, `ink`, `tint`) | `#0b5d4b` | `#4bb08f` | Aprobar, acción principal, foco |
| `wait` (+`tint`) | `#8a4b00` | `#f0b45c` | Lo que espera a la persona |
| `stop` (+`tint`) | `#a3261c` | `#f28b7f` | Lo que el mandato frenó, acciones que quitan permisos |

Piezas compartidas: `Wordmark`, `Tone`, `SectionTitle`, `Skeleton`, iconos (`src/components/ui.tsx`),
`PageShell` y `Sheet` (`page-shell.tsx`), `ActionForm` y `buttonClass` (`action-form.tsx`),
`RouteError` (`route-error.tsx`), `OwnDemoNotice` (`demo-account.tsx`).

## Medidas

- **Ancho:** una columna, `max-w-xl`, `px-4` (16 px). Se revisa a 360 y 390 px; el juez es un iPhone.
- **Texto:** título de página 28 px semibold (`tracking-tight`); cuerpo 15 px / 24 px; apoyo 14 px.
- **Controles:** mínimo 44 px de alto (`h-11`); botón principal 48 px (`h-12`) donde cae el pulgar.
- **Esquinas:** controles `rounded-xl`, hojas `rounded-2xl`, etiquetas `rounded-full`.
- **Espacios:** 24 px entre título y contenido, 40 px entre secciones (`mt-10`).
- **Movimiento:** solo `.btn-press` (120 ms) y transiciones de color de 150 ms; todo se apaga con
  `prefers-reduced-motion`.

## Estados de cada pantalla

- **Carga:** `<Suspense>` con `Skeleton` de la misma forma que el contenido (hace falta por
  `cacheComponents`; no usar `loading.tsx` para lo que lee cookies).
- **Vacío:** una línea que dice qué va a aparecer y cómo se llena, en una hoja con borde punteado.
- **Error de la ruta:** `error.tsx` con `RouteError`: qué pasó, «no se movió plata» y reintentar.
- **Error de una acción:** dentro de la misma forma, `role="alert"`, en `stop-tint`.
- **Cuenta compartida:** las acciones que cambian algo se esconden y aparece `OwnDemoNotice`.

## Accesibilidad (lista corta)

Foco visible (`:focus-visible` de main), contraste AA con los tokens de arriba, `lang="es"`, cada
input con `<label>`, resultados en `aria-live`, botones con texto (no solo icono), objetivos de
44 px, nada que dependa solo del color (cada `Tone` lleva texto).

## Diferencias con la referencia

Gana main en todas; se anotan para que nadie «corrija» hacia la referencia.

| Tema | Referencia | Main (se queda) |
|---|---|---|
| Tinta | Ciruela oscura | Tinta casi negra cálida `#1a1915` |
| Acento | Violeta para foco; pasteles (menta, lavanda) como marcadores | Verde profundo único para aprobar y foco |
| Esquinas | Hojas cuadradas (0 px), botones de 6 px | Hojas de 16 px, controles de 12 px |
| Tipografía | Grotesca de display, titulares enormes | Geist, títulos de 28 px: es una app, no una landing |
| Composición | Riel editorial de escritorio con etiqueta al margen | Una columna móvil |
| Sombras | Sombra violeta suave bajo las hojas | Sin sombras: solo bordes |
| Ornamentos | Fotos de casa, regla de colores, ola de píxeles | Ninguno por ahora |

Si el equipo quiere un toque de la referencia, lo más barato y coherente es un **marcador de etiqueta**
cuadrado (texto sobre un rectángulo de color suave) para las categorías del simulador. Sería un token
nuevo, así que necesita acuerdo antes.
