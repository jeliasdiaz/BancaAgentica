# El problema

En Latinoamérica, una persona o un negocio pequeño maneja su plata repartida entre monedas y
países: cobra en dólares o en la moneda de otro país, paga arriendo y servicios en pesos, intenta
proteger sus ahorros de la inflación y aparta lo de impuestos. Son tareas repetitivas que hoy hace a
mano, tarde y perdiendo plata. Los agentes de IA ya podrían hacerlas, y Belo está abriendo sus
productos (cuentas, pagos, tarjetas, rendimientos, stablecoins locales) a los agentes por MCP y API.
El freno no es técnico, es de confianza: nadie le entrega la billetera a un agente que no entiende
ni puede frenar.

## El reencuadre: mandatos, no otro bot de finanzas

Casi todos los equipos del reto van a construir *un agente*. Reglas, aprobación humana y
transparencia son obligatorias para todos, así que tenerlas no diferencia. Nosotros construimos lo
que Belo necesita para que **cualquier** agente pueda operar una cuenta sin salirse de lo que la persona firmó: **los mandatos**.

Un mandato es un permiso firmado, como los permisos de una app en el celular ("¿acceso a tu
ubicación? Siempre, solo mientras la usas, nunca"): qué operaciones puede proponer el agente, con
qué límites, a quién le puede pagar y hasta cuándo. El agente lo pone el usuario (su Claude, su
Gemini); lo que construimos es lo que lo vuelve confiable.

> Pitch: *"Traemos el agente que ya usas; lo que construimos es lo que lo vuelve confiable."*

## A quién le sirve

- **A la persona:** delega tareas de plata a la IA que ya usa, sin perder el control.
- **A Belo:** es la capa de permisos que su MCP necesita para abrirse a cualquier agente. Va en la
  dirección de la industria: en 2025 Visa (Intelligent Commerce) y Mastercard (Agent Pay) lanzaron
  credenciales atadas a cada agente, con límites que pone el usuario.

## Tesis de diseño

**El agente propone, el código decide.** El motor de mandatos es determinístico y responde a cada
propuesta con uno de tres veredictos: `auto`, `aprobar` o `bloquear` (detalle en
[mandatos.md](mandatos.md)). Un límite que vive en un prompt no es un límite: un banco solo puede
adoptar límites auditables en código.

Los mandatos vigilan al **agente**, no a la persona. Lo que la persona hace por su cuenta (por
ejemplo, pagar con su tarjeta) no pasa por el motor.

## Riesgos conocidos y cómo se responden

| Riesgo | Respuesta |
|---|---|
| "No construyeron un agente, construyeron un intermediario" | El agente es el que el usuario ya usa, y la demo lo muestra operando de punta a punta |
| Un agente que llame a Belo directo se salta cualquier intermediario | Esto es el prototipo de lo que Belo debería correr en su backend; lo decimos de frente |
| La demo depende de que el modelo se porte bien | Simulador en la app: botones que envían las mismas solicitudes que un agente, sin LLM |
| El MCP real de Belo no trae lo que simulamos | Simulación mínima detrás de un puerto ([simulacion-belo.md](simulacion-belo.md)) |
