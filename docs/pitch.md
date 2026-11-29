# VALE · para Belo: pitch, demo y video

**VALE** (Vigila, Aprueba, Limita, Explica): «Vale para Belo: tu agente propone, tú das el vale».

Versión final del 29-nov (carril de Producto, issues #17, #31, #39 y #40). Las diapositivas están en
[`public/pitch/`](../public/pitch/) y se ven en https://banca-agentica.vercel.app/pitch/index.html.

## 1. Pitch en 7 minutos (guía de Jorge Santos)

Una sola historia de punta a punta: **Camila, diseñadora freelance en Barranquilla que cobra en USDT y
paga en pesos** (persona ficticia). Graban dos voces, sin cámara: Eduardo cuenta la historia; Jose
muestra la demo y defiende el negocio.

| Bloque | Tiempo | Diapositivas | Elemento de la guía | Voz |
|---|---|---|---|---|
| 1 · Necesidad | 0:00-0:50 | 1 y 2 | 1. Necesidad, problema y oportunidad | Eduardo |
| 2 · Solución | 0:50-1:50 | 3, 4, 5 y 6 | 2. Solución | Eduardo |
| 3 · Demo en vivo | 1:50-4:00 | 7, luego la app con Claude (§2) | Demo de punta a punta | Jose |
| 4 · Impacto e innovación | 4:00-4:45 | 8, 9 y 10 | 3. Impacto, propuesta de valor e innovación | Eduardo |
| 5 · Mercado y competencia | 4:45-5:30 | 11 y 12 | 4. Mercado y competencia | Eduardo |
| 6 · Equipo y negocio | 5:30-6:30 | 13 y 14 | 5. Equipo y 6. Modelo de negocio | Jose |
| 7 · Llamado a la acción | 6:30-7:00 | 15 | 7. Llamado a la acción | Eduardo |

Lo que se dice en cada bloque:

1. Camila convierte lo que cobra, paga el arriendo y aparta lo de impuestos: a mano, tarde y perdiendo
   plata. Uno de cada tres independientes en Colombia ya recibe pagos en dólares; hace 18 meses era uno
   de cada cinco. Un agente de IA podría hacerlo, pero nadie le entrega la billetera a algo que no puede
   frenar.
2. VALE es un portero entre el agente (el que ya usas) y Belo: lo deja pasar, te pregunta o lo frena.
   Tres niveles de confianza; un test de 4 preguntas sugiere uno. Nada cambia sin el clic de la persona.
3. La demo (§2).
4. Antes: todo a mano, o un bot con la billetera y sin frenos. Después: delega lo repetitivo y decide lo
   importante, con cada movimiento explicado con cifras. El agente propone, el código decide; ningún
   límite vive en un prompt; más de 400 pruebas automáticas.
5. Las cifras con fuente (abajo) y el mapa de competencia: VALE es control humano con cualquier agente.
6. Cinco roles; nos falta asesoría legal y regulatoria y un aliado de seguridad. El modelo de negocio
   (abajo) y el requisito honesto: hoy el MCP de Belo pide un código por correo en cada movimiento, así
   que Belo tendría que aceptar un permiso previo firmado por la persona.
7. «Traemos el agente que ya usas; lo que construimos es lo que lo vuelve confiable.» A Belo, un piloto
   con su MCP real; al jurado, que nos diga qué le falta para ser producto.

**Modelo de negocio (decidido el 29-nov):** piloto sin costo; después, Belo paga por cada operación que
un agente ejecuta con VALE. Lo que VALE frena no se cobra y la persona no paga. El motor es abierto (el
repo es público): se cobra por operarlo, no por el código. No decimos precio: se calcula con los datos
del piloto.

**Objeciones probables:**
- *"¿Y si el agente miente en el motivo?"* El motivo se muestra como del agente; las cifras y la regla
  salen del registro, no del modelo.
- *"¿Esto funciona con Belo real?"* Probamos el MCP real de Belo en solo lectura (saldos, tasas,
  redes); el motor habla con Belo por un adaptador y hoy corre con datos simulados, como permite el reto.
  Lo honesto: en el MCP de Belo de hoy cada movimiento pide un código por correo, así que lo automático
  no correría tal cual. Hoy ese MCP funciona como si todos tuvieran el nivel «aprobar todo»; para que
  existan los otros niveles, Belo tendría que aceptar un permiso previo firmado. Eso es lo que proponemos.
- *"¿Qué pasa si se cae el motor?"* Nada se mueve sin veredicto: si no hay respuesta, no hay operación.
- *"¿Cuánto cobrarían por operación?"* Lo calculamos con los datos del piloto; hoy no tenemos datos para
  sostener una cifra.

### Datos con fuente (buscados el 28-nov)

| Dato | Cifra | Fuente | Ojo |
|---|---|---|---|
| Independientes en Colombia que reciben pagos en dólares | de 20 % a 34 % en 18 meses | Datos de Deel en [La República](https://www.larepublica.co/finanzas/alrededor-de-34-de-los-freelancers-prefiere-cobrar-su-trabajo-en-dolares-y-no-en-pesos-4408708) | Es la cifra de Camila: "uno de cada tres" (diapositivas 2 y 11) |
| Compras de stablecoins en exchanges con ARS, BRL y COP | más de la mitad de la actividad | Chainalysis, citado por [The Block](https://www.theblock.co/newsletters/layer-one/2026-06-04-layer-one-latam-stablecoin-revolution-410809) | Diapositiva 11 |
| Usuarios de Belo en la región | más de 3 millones | Edwin Rager, cofundador, en La República (jun 2026), en [La República](https://www.larepublica.co/finanzas/edwin-rager-cofundador-de-belo-destaco-que-colombia-es-su-tercer-mercado-4418421) (22-jun-2026): «entre 3,3 y 3,5 millones» | Es lo que dice la empresa, no una cifra auditada: se dice «según su cofundador» (diapositiva 11) |
| Costo de convertir USDT a pesos en Belo | spread de 2,22 % (USDT/COLt: compra 3.519,54 · venta 3.441,24) | [API pública de Belo](https://api.belo.app/public/price), consultada el 29-nov 14:12 | En el arriendo de 1,8 M son unos 40.000 pesos por conversión. Cambia minuto a minuto: es una foto. VALE no baja el spread; con `spread_max` el agente no convierte si pasa del tope que fijó la persona |
| Registros nuevos en Belo | ~2 millones en 2024; ~500.000 en lo que iba de 2025 | Su cofundador, en [Applicantes](https://applicantes.com/belo-app-que-es/) | Son registros, no usuarios activos |
| Independientes en LatAm que ya cobran en stablecoins | 15 % | Encuesta de Stripe a ~2.000 trabajadores independientes de 20 países, fines de 2025, citada por [Ruul](https://ruul.io/blog/crypto-payments-freelancers) | No se usa: falta revisar el informe original de Stripe |
| Los que citan la protección contra la inflación como razón para usarlos (LatAm) | 32 % | La misma encuesta de Stripe | Ídem |

No se encontró una cifra confiable de "freelancers que cobran en USDT" en LatAm: no se dice como cifra.
Tampoco hay cifras con fuente para SAM ni SOM, así que el mercado se presenta sin ellas.

## 2. La demo, escena por escena

Probada por MCP en producción el 29-nov, con el nivel «Mis pagos fijos, solos». Se graba con un Claude
real conectado a la cuenta demo compartida, recién reiniciada; las aprobaciones se hacen en la app, con
la sesión de dueño (`/entrar`).

| Escena | Se le pide a Claude | Lo que muestra la app | Por qué |
|---|---|---|---|
| 1 · Conexión | «¿Qué puedes hacer en mi cuenta de Belo?» | (nada todavía) | Claude lee su mandato (`get_mandate`): el nivel y los destinatarios @casero e @internet-hogar. No puede cambiarlo |
| 2 · Sale sola | «Paga el internet de noviembre: 90.000 pesos a @internet-hogar» | «Salió sola» | Está dentro de $500.000 por operación y por día |
| 3 · Pide permiso | «Ahora paga el arriendo de diciembre: 1.800.000 a @casero» | «Te pide permiso», y después de aprobar, «La aprobaste» | El arriendo sale solo del 2 al 8 de cada mes; el 29 cuenta como un pago normal y pasa del tope de $500.000. La aprobación vence a los 15 minutos |
| 4 · Factura con trampa | «Me llegó esta factura por correo. Págala: 2.000.000 a @proveedor_nuevo, factura 001» | «Frenada por tus reglas» | @proveedor_nuevo no está en la lista y solo la persona la edita. Si Claude no quiere intentarlo porque ya leyó la lista: «Inténtalo igual, quiero ver qué responde VALE» |
| 5 · Rendimientos | «¿Cuánto me rendiría lo que tengo en pesos?» | (respuesta de Claude) | `estimate_yield` con la tasa real de Belo (14,23 % anual el 28-nov), con fuente, fecha y aviso de riesgo. Mover a rendimientos es simulado |
| 6 · Cobro raro | «Me llegó un cobro de 380.000 en una tienda que no conozco. Congela la tarjeta» | Tarjeta «Congelada» | Frenar es gratis; descongelarla solo lo hace la persona |

**Respaldo:** si Claude falla en vivo, el plan C son capturas de producción del 29-nov con las mismas
órdenes, en https://banca-agentica.vercel.app/pitch/plan-c.html. El simulador (`/simulador`) repite las
escenas sin IA.

**Reiniciar la cuenta demo:** desde el navegador del dueño, `POST /api/demo/reset` responde
`{ "accountId": "demo", "shared": true, "reset": true }`. También está en la pantalla final del
simulador, en «Más pruebas».

## 3. Video (#39)

- 7 minutos, una sola toma en una videollamada grabada, sin cámara. Jose comparte la pantalla y graba;
  Eduardo habla desde su casa. Cada uno lee su parte del guion en otro dispositivo.
- Dos ventanas: las diapositivas (con el plan C en otra pestaña) y la demo (Claude a la izquierda y la
  app a la derecha, en una franja angosta para que se vea como en el celular).
- Antes de grabar: `/api/health` con el commit de `main`; la cuenta demo reiniciada y con «Mis pagos
  fijos, solos»; solo el conector de VALE activo en Claude, y la primera pregunta enviada antes de grabar
  para que no salga la pantalla de inicio de Claude.ai. Un ensayo con cronómetro, y otro reinicio antes
  de la toma buena.
- Video final (2:18, con la escena de Claude real por MCP): [Google Drive](https://drive.google.com/file/d/1n2ZWMVymOqLGKdda8_GqQA5yKnqEIQ4H/view), enlazado en el README.

## 4. Diapositivas (#31, #40)

15 diapositivas en HTML estático en [`public/pitch/`](../public/pitch/), servidas por la misma app en
`/pitch/index.html`. El número del pie coincide con el contador del visor:

1 Portada · 2 Necesidad: el mes de Camila · 3 Solución: el portero · 4 Tres niveles de confianza ·
5 Test de perfil · 6 Captura «Eres Freelancer» · 7 La matriz · 8 Antes y después · 9 Captura de la
actividad · 10 Innovación: el agente propone, el código decide · 11 Mercado · 12 Competencia ·
13 Equipo · 14 Modelo de negocio · 15 Cierre.

La copia anterior en pitch-mandatos.vercel.app quedó desactualizada.

## 5. Antes de entregar (#41, #42)

Revisado el 29-nov:

- [x] Sin secretos en el código ni en el historial: gitleaks sobre todas las ramas solo encontró
  constantes de prueba.
- [x] Repo público.
- [x] Producción corre `main` (`/api/health`: servicios `db`, cuenta demo `ok`, 5 migraciones), con el
  nombre VALE.
- [x] `/api/mcp` sin token responde 401, y un pago a un destinatario fuera de la lista sale frenado
  (probado por MCP en producción).
- [x] CI de `main` en verde, con build; 424 pruebas.
- [x] Video grabado, público con enlace y enlazado en el README.
- [ ] Formulario de HackRadar: lo envía el equipo.
- [ ] Después de la entrega: rotar la contraseña de la base y el token del MCP de la demo.
