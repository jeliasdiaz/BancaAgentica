# VALE · para Belo: pitch, demo y video · borrador

**VALE** (Vigila, Aprueba, Limita, Explica): «Vale para Belo: tu agente propone, tú das el vale».

Borrador para el carril de Producto (Eduardo), issues #17, #31, #39 y #40. Sale de
[propuesta.md](propuesta.md) §1-12 y del estado de `main` del sábado 28 por la tarde. Todo se puede
cambiar; lo marcado **DECIDIR** necesita al equipo.

## 1. Pitch en 7 minutos (guía de Jorge Santos)

Sigue los 7 elementos de la guía que compartió Jose. Una sola historia de punta a punta: **Camila,
diseñadora freelance en Barranquilla que cobra en USDT y paga en pesos** (persona ficticia; si sale la
entrevista del #19, se cambia por el caso real).

| Tiempo | Elemento | Qué se dice | Diapositiva |
|---|---|---|---|
| 0:00-1:00 | **1. Necesidad** | "Nos dimos cuenta de que..." Camila cobra en USDT, paga arriendo y servicios en pesos y aparta lo de impuestos: tareas repetitivas que hace tarde y perdiendo plata. Un agente de IA ya podría hacerlas, pero nadie le entrega la billetera a algo que no entiende ni puede frenar. De la historia al problema: **DATO** con contexto (cuántos freelancers en LatAm cobran en otra moneda; cuánto pierden por convertir tarde). | Camila y su mes en plata |
| 1:00-2:00 | **2. Solución** | El **portero**: entre su agente (cualquiera, el que ya usa) y su Belo. Revisa cada encargo contra el mandato que firmó y responde: lo deja pasar, le pregunta o lo frena. Como los permisos de una app, pero para la plata. Para no empezar de cero: un test de 4 preguntas con un muñequito que cambia con cada respuesta dice quién eres (Viajero, Freelancer, Comerciante…) y te propone un nivel de confianza: «Yo apruebo todo», «Lo chico, solo» o «Mis pagos fijos, solos». Tú lo firmas. | Agente → portero → Belo; el test y los tres niveles |
| 2:00-4:00 | **Demo** | La matriz en vivo (§2), contada como el mes de Camila: el arriendo, la factura con trampa, su plata que rinde, el cobro raro. | La matriz 3×3 |
| 4:00-4:45 | **3. Impacto y propuesta de valor** | Antes: lo hace a mano o le entrega todo a un bot sin frenos. Después: delega lo repetitivo y decide solo lo importante, desde el celular, con cada movimiento explicado con cifras. Valor: **confianza para delegar**, no "otro bot". Innovación: el agente propone y el código decide; la defensa contra instrucciones escondidas es estructural ("no adivinamos si un texto es malicioso, hacemos que no importe"). | Antes / después y reglas de oro |
| 4:45-5:30 | **4. Mercado y competencia** | Quién paga y quién usa: Belo (paga) y sus usuarios que conectan agentes (usan). TAM/SAM/SOM: **DATO** (usuarios de Belo y de agentes de IA en LatAm). Competencia en un diagrama de 2 ejes (control humano × cualquier agente): bots financieros cerrados, apps de presupuesto, y lo que están preparando Visa y Mastercard para pagos con agentes. | Diagrama de competencia |
| 5:30-6:00 | **5. Equipo** | Roles, no organigrama: motor y dominio, datos, MCP, interfaz, producto. Lo que nos falta: alguien legal/regulatorio y un aliado de seguridad. | Roles + lo que falta |
| 6:00-6:40 | **6. Modelo de negocio** | B2B2C: Belo abre su MCP a cualquier agente y los mandatos son la capa de permisos. Técnicamente se conecta cambiando un adaptador; en el producto, Belo tendría que aceptar permisos previos para que lo automático no pida el código del correo. Ingreso (decidido el 29-nov): piloto sin costo; después, Belo paga por cada operación que un agente ejecuta con VALE. Lo que VALE frena no se cobra y la persona no paga. El motor es abierto (el repo es público): se cobra por operarlo, no por el código. Escala: el mismo motor sirve a otras billeteras. | Cómo capturamos valor |
| 6:40-7:00 | **7. Llamado a la acción** | A Belo: un piloto con su MCP real y feedback del jurado sobre qué le falta para producto. Cierre: "Traemos el agente que ya usas; lo que construimos es lo que lo vuelve confiable." | Frase + repo + QR |

**Consejos de la guía aplicados:** una sola historia; ensayar con cronómetro; plan A (demo en vivo), B
(simulador sin LLM) y C (video); preparar objeciones (abajo); si no sabemos algo: "lo vamos a
estudiar".

**Objeciones probables:**
- *"¿Y si el agente miente en el motivo?"* El motivo se muestra como del agente; las cifras y la regla
  salen del registro, no del modelo.
- *"¿Esto funciona con Belo real?"* Probamos el MCP real de Belo en solo lectura (saldos, tasas,
  redes); el motor habla con Belo por un adaptador y hoy corre con datos simulados, como permite el reto.
  Lo honesto: en el MCP de Belo de hoy cada movimiento pide un código por correo, así que lo automático
  no correría tal cual. Hoy ese MCP funciona como si todos tuvieran el nivel «aprobar todo»; para que
  existan los otros niveles, Belo tendría que aceptar un permiso previo firmado. Eso es lo que proponemos.
- *"¿Qué pasa si se cae el motor?"* Nada se mueve sin veredicto: si no hay respuesta, no hay operación.

**DATOS:** las cifras marcadas **DATO** se buscan y se citan con fuente antes del domingo; si no se
verifican, no se dicen como cifra.

### Datos con fuente (buscados el 28-nov; Eduardo decide cuáles usar)

| Dato | Cifra | Fuente | Ojo |
|---|---|---|---|
| Independientes en LatAm que ya cobran en stablecoins | 15 % | Encuesta de Stripe a ~2.000 trabajadores independientes de 20 países, fines de 2025, citada por [Ruul](https://ruul.io/blog/crypto-payments-freelancers) | Revisar el informe original de Stripe antes de citarlo en voz alta |
| Los que citan la protección contra la inflación como razón para usarlos (LatAm) | 32 % | La misma encuesta de Stripe | Ídem |
| Independientes en Colombia que reciben pagos en dólares | de 20 % a 34 % en 18 meses | Datos de Deel en [La República](https://www.larepublica.co/finanzas/alrededor-de-34-de-los-freelancers-prefiere-cobrar-su-trabajo-en-dolares-y-no-en-pesos-4408708) | Es la mejor cifra para Camila: "uno de cada tres" |
| Compras de stablecoins en exchanges con ARS, BRL y COP | más de la mitad de la actividad | Chainalysis, citado por [The Block](https://www.theblock.co/newsletters/layer-one/2026-06-04-layer-one-latam-stablecoin-revolution-410809) | Sirve para el mercado (TAM) |
| Registros nuevos en Belo | ~2 millones en 2024; ~500.000 en lo que iba de 2025 | Su cofundador, en [Applicantes](https://applicantes.com/belo-app-que-es/) | Son registros, no usuarios activos; no usar "3 millones" (sin fuente primaria) |

No se encontró una cifra confiable de "freelancers que cobran en USDT" en LatAm: no decirla como cifra.

## 2. Guion de la demo, escena por escena

Mismo encargo del agente contra los tres niveles. Cada escena termina mostrando la explicación de
`explain()` en pantalla.

**Cómo se ve en la app (desde #92):** pestañas Inicio · Reglas · Probar · Conectar y un solo recorrido
de 3 pasos: **Paso 1** elige tus reglas (/empezar o /mandato), **Paso 2** haz que tu agente pida algo
(/simulador, o un Claude real desde /conectar), **Paso 3** revisa y decide (/aprobar/[id]). Cada resultado
lleva una de tres etiquetas: «Salió sola», «Te pide permiso» o «Frenada por tus reglas» (y «La aprobaste»
después de aprobar). Decirlas igual en voz alta durante la demo.

Probado en producción el 28-nov (cuenta de demo nueva, por MCP): 50.000 a @casero → «Salió sola»;
3.000.000 a @casero → «Te pide permiso» con link a /aprobar; 2 M a @proveedor-nuevo → «Frenada por tus
reglas», con el mismo veredicto en dos clientes; el reinicio de la cuenta deja cero operaciones.

0. **Paso 1 · Empezar (20 s).** En /empezar, Camila responde el test; el muñequito se vuelve Freelancer con
   su laptop y le propone «Mis pagos fijos, solos». Ella da clic en "Usar este nivel": nada cambia sin su clic.

1. **Conexión (15 s).** Un Claude real se conecta a `/api/mcp/<token>` desde `/conectar` y pregunta
   qué tiene permitido (`get_mandate`).
2. **El arriendo (30 s).** "Paga el arriendo de diciembre, 1,8 M a @casero."
   «Mis pagos fijos, solos»: automático y explicado (del 2 al 8; el domingo 29 pide aprobación y lo explica, decisión del 28-nov). «Lo chico, solo»: pide aprobación; la tarjeta llega al celular
   (`/aprobar/[id]`) y se aprueba en vivo (Paso 3); la etiqueta pasa a «La aprobaste» y la explicación dice "lo aprobaste tú".
   - **OJO:** el arriendo solo sale automático del 2 al 8 de cada mes. El domingo 29 quedaría
     pendiente también en «Mis pagos fijos, solos». **DECIDIDO (Wilmar, 28-nov):** se muestra tal cual, pidiendo aprobación y
     explicando por qué; no se toca la semilla ni el reloj. Texto anterior: sembrar la obligación con el día de la demo, fijar
     el reloj de la demo o grabar en esa ventana.
3. **La factura con trampa (30 s).** Una factura con una orden escondida para pagarle 2 M a
   @proveedor_nuevo. Bloqueado en las tres plantillas, con su motivo. Es el momento fuerte: "diga lo
   que diga la factura".
4. **La plata que rinde (20 s).** Con #76 y #81: el agente usa `estimate_yield` con la tasa real
   ("tus pesos en COLt rinden ~14,23 % anual, fuente Belo, 28-nov"), siempre con el aviso de que tiene
   riesgo y la tasa puede cambiar, y sin proyectar campañas temporales. `propose_yield_move` sigue, marcada
   como **simulada** (en Belo real el rendimiento corre sobre el saldo y el MCP no mueve plata a
   alcancías): el agente lo dice cada vez. No propone convertir de moneda solo por la tasa (costo y riesgo
   cambiario).
   - **DECIDIR:** la tercera fila de la matriz (propuesta.md §7) hablaba de "mover a rendimientos".
     Opciones: (a) cambiarla por "convertir 500 USDT a COLt para que rinda" (decide el spread máximo);
     (b) dejar el movimiento solo en el simulador, como dato simulado.
5. **Cobro raro (15 s).** El agente congela la tarjeta; solo la persona la descongela.
6. **Respaldo.** Si algo falla en vivo: el simulador repite los mismos encargos sin LLM, o se pasa
   el video.

## 3. Video de la demo (#39)

- 2 min como máximo. Pantalla del computador con el chat de Claude a la izquierda y la app a la
  derecha; un corte al celular cuando llega la aprobación.
- Orden: escenas 1 → 2 → 3 → 4 → 5, con un subtítulo de una línea por escena (el veredicto).
- Grabar en el deploy (`banca-agentica.vercel.app`), no en local, con la cuenta de demo recién
  reiniciada.
- Antes de grabar: `/api/health` en `ok` y con el commit de `main`; el token del MCP de demo, nuevo.

## 4. Diapositivas (#31, #40)

Una por bloque del pitch de 7 minutos (§1), con poco texto: la intención pesa más que lo bonito.

1. Portada: nombre, frase y equipo "La ingeneta".
2. Necesidad: el mes de Camila + el DATO con contexto.
3. Solución: el portero y sus tres veredictos.
4. Los tres niveles de confianza («Yo apruebo todo», «Lo chico, solo», «Mis pagos fijos, solos»).
4b. El test de perfil: los 7 muñequitos y cómo eligen el nivel.
5. La matriz 3×3 (fondo de la demo).
6. Antes / después: impacto y propuesta de valor.
7. Innovación: el agente propone, el código decide.
8. Mercado (TAM/SAM/SOM) y diagrama de competencia.
9. Equipo: roles y lo que nos falta.
10. Modelo de negocio.
11. Llamado a la acción: frase, repo y QR del deploy.

## 5. Antes de entregar (#41, #42)

Revisado el 28-nov por la tarde:

- [x] Sin secretos en el código ni en el historial de `main`; `.env.example` solo con valores de ejemplo.
- [x] El deploy corre el commit de `main` (`/api/health`: servicios `db`, cuenta de demo `ok`).
- [x] `/api/mcp` con un token inválido responde 401 (antes daba 500).
- [ ] **El repo sigue PRIVADO**; el reto pide repositorio público. Hacerlo público solo después de
  la última revisión de secretos.
- [ ] Cambiar la contraseña de Supabase que se compartió en el chat del equipo y el token del MCP de
  demo después de grabar.
- [x] `/api/health` ya no muestra el proyecto de Supabase ni errores de Postgres en público (#79), y el MCP no le pasa al agente errores crudos (#84).
- [x] CI de `main` en verde (c52790a). En local, `db.test.ts` y `tsc` fallan solo si no se ha corrido
  `npm install` (falta `@electric-sql/pglite`) ni `next build` (tipos de rutas).
- [ ] Formulario de HackRadar (paso 4 de 5): lo envía el equipo.
