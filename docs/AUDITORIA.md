# Auditoria de Manicuba

Fecha: 23 de diciembre de 2026. Cubre el proyecto desde el primer commit (1 de mayo de 2026)
hasta el estado actual de la rama `claude/nail-salon-management-app-DE0PX`.

## 1. Veredicto

**La aplicacion sirve para un piloto con salones reales de confianza; todavia no para abrir
el registro al publico.**

- **Lo que esta solido:** el recorrido principal (la clienta pide, la manicuri cotiza, la
  clienta acepta y elige hora, se cobra) funciona de punta a punta, esta cubierto por pruebas
  automaticas y aguanta una simulacion de 40 clientas sin un solo error. El aislamiento entre
  salones se comprobo.
- **Lo que cambio con esta auditoria:** se encontraron 7 fallos graves y se corrigieron
  todos (seccion 4). Los mas serios: dos clientas podian quedarse con la misma hora, las
  fotos tenian nombres adivinables, y el chat en tiempo real nunca habia funcionado.
- **Lo que falta para produccion abierta:** nunca se ha desplegado en un servidor real ni se
  ha probado en un telefono real; no hay copias de seguridad programadas ni monitoreo de
  errores; el registro crea un salon sin verificar el correo; y quedan pendientes medianos
  (seccion 5).

## 2. Como se hizo

La auditoria combina tres fuentes, para no depender de una sola lectura:

1. **Dos revisiones independientes del codigo**, una del servidor y otra de la web, hechas
   por revisores que no participaron en escribirlo y con instrucciones de reportar solo
   defectos confirmados leyendo el codigo.
2. **Verificacion propia de cada hallazgo grave** antes de tocarlo, y una prueba que lo
   demuestra corregido.
3. **Ejecucion real:** 32 pruebas automaticas contra la API con dos salones de prueba,
   simulacion de 40 clientas (dos pasadas), dos recorridos en navegador con tamano de
   telefono, conexiones WebSocket reales, y una prueba de carrera con cuatro clientas
   aceptando la misma hora a la vez.

Lo que **no** se pudo comprobar esta en la seccion 7.

## 3. Recorrido del proyecto

| Etapa | Que se hizo |
|---|---|
| 1. Primera version | App en NestJS + Prisma + Next.js: clientas, solicitudes con fotos, cotizacion, chat, multi-moneda CUP/MLC/USD. |
| 2. Mejoras y rediseno | Primera auditoria, aspecto mas moderno, modo oscuro, pruebas. |
| 3. Migracion a Django | Reescritura completa del servidor en Django + DRF con un esquema de base de datos por salon (django-tenants), Celery y Redis. La web Next.js se conservo. |
| 4. Avisos y capacidad | Sistema de notificaciones (campana, correo, push), y estudio de cuantas clientas aguanta un servidor (`docs/CAPACITY.md`). |
| 5. App instalable | PWA con modo sin conexion: lo que la manicuri hace sin senal se guarda y se envia solo. |
| 6. App de la clienta | Cada salon con su app y sus colores, "Mis citas" sin contrasena, puntos, cumpleanos, lista de espera, diario de unas, invitar a una amiga. |
| 7. Suscripcion | Mes de prueba, pago manual e "invita a otra manicuri". |
| 8. Generador de ideas | Juego que dibuja combinaciones de unas segun los gustos de la clienta. |
| 9. Uso local y arreglos | Puesta en marcha en Windows; cada salon en su propia direccion; seleccion de servicios. |
| 10. Simulacion | 40 clientas inventadas revelaron que aceptar una cotizacion fallaba en 23 de 28 casos. Se rehizo la reserva con horas libres. |
| 11. Esta ronda | 10 mejoras elegidas entre 50 ideas (anexo A) y esta auditoria con sus correcciones. |

Tamano actual: unas 6 200 lineas de Python y 10 600 de TypeScript, 32 commits.

El despliegue de prueba en alwaysdata se abandono a peticion tuya y no forma parte de esta
rama. Siguen existiendo en GitHub las ramas `claude/pruebas-alwaysdata` y
`claude/pruebas-alwaysdata-web`, que no pude borrar: hay que eliminarlas a mano.

## 4. Fallos encontrados y corregidos en esta ronda

### Graves

| # | Fallo | Que podia pasar | Correccion | Como se comprobo |
|---|---|---|---|---|
| 1 | **Citas dobles.** Comprobar que la hora esta libre y crear la cita eran dos pasos sin candado. | Dos clientas que aceptan a la vez obtenian la misma hora. | Candado por salon durante la reserva; reactivar una cita cancelada vuelve a comprobar la hora. | Cuatro aceptaciones simultaneas de la misma hora, 5 rondas: siempre 1 de 4. |
| 2 | **Fotos adivinables.** Se guardaban con el nombre original (`IMG_0001.webp`) en una carpeta comun a todos los salones, servida sin sesion. | Cualquiera podia ir probando nombres y ver fotos de clientas de cualquier salon. | Nombre al azar dentro de la carpeta de cada salon. | Prueba automatica; archivo real `requests/<salon>/<32 caracteres>.webp`. |
| 3 | **Telefono ajeno.** El formulario publico acepta cualquier telefono. Si era de una clienta existente, quien lo escribia veia su nombre completo y su correo, y podia dejar su propio correo en esa ficha. | Los avisos de esa clienta (con enlaces para aceptar cotizaciones) llegaban al correo de otra persona. | No se escribe nada en una ficha existente; la pagina de la solicitud solo muestra el primer nombre. | Prueba automatica. |
| 4 | **Nombre del salon como direccion.** La web usaba el texto de la URL (`/m/<algo>`) para armar la direccion del servidor sin validarlo. | Un enlace trucado hacia que la web pidiera datos a un servidor ajeno y los mostrara como un salon de Manicuba. | Solo letras, numeros y guiones; lo demas da 404. | `/m/evil.com%23` → 404. |
| 5 | **Sesion por enlace.** `/entrar` instalaba cualquier sesion que viniera en el enlace. | Con un enlace fabricado se podia meter a una manicuri en la cuenta de otra persona sin que lo notara. | Solo acepta la sesion de ese salon, comprobada con el servidor, y nunca pisa otra cuenta abierta. | Sesion fabricada → rechazada. |
| 6 | **Tiempo real roto.** El chat y la campana "al instante" no resolvian a que salon pertenecia la conexion. | Nunca funcionaron: todo llegaba con hasta 30 segundos de retraso por el sondeo de respaldo. Ademas, de funcionar, los hilos de distintos salones con el mismo numero se habrian cruzado. | Cada conexion resuelve su salon, valida la sesion contra ese salon y usa grupos separados por salon. | Conexiones reales: el mensaje de la clienta llega a la manicuri y a su campana; sesion de otro salon, rechazada. |
| 7 | **Limites de peticiones burlables.** El contador usaba una cabecera que el visitante puede inventar, cada proceso llevaba su cuenta, y entrar/registrarse no tenia limite propio. | Probar contrasenas sin freno. | Limite de 10 por minuto para entrar, registrarse y recuperar clave; contadores compartidos y cabecera de confianza en produccion. | Prueba automatica: el intento 12 recibe 429. |

### Medianos

| Fallo | Correccion |
|---|---|
| Los avisos se encolaban antes de terminar de guardar: con fotos, el correo o push de "solicitud nueva" se perdia. | Se encolan al confirmar la transaccion. |
| Avisos y recordatorios de citas con la hora en UTC y el dia en ingles ("Thursday... 19:30" para una cita de las 2:30 p.m.). | Hora del salon y en espanol. |
| La clienta podia rechazar una cotizacion ya aceptada: la solicitud quedaba rechazada y la cita seguia confirmada. | Solo se rechaza una cotizacion abierta. |
| Un archivo que no era imagen daba error 500 y una imagen gigante podia agotar la memoria. | Limite de 12 MB y de pixeles; respuesta clara. |
| Las metricas internas del servidor eran publicas y cada consulta frenaba la API. | En produccion solo con llave. |
| Marcar una notificacion como leida y enviar adjuntos por el chat del panel fallaban siempre. | Corregidos; el primero con prueba. |
| Un corte de red al renovar la sesion cerraba la sesion y borraba lo guardado para usar sin conexion. | Solo se cierra si el servidor la rechaza. |
| Las fechas elegidas por dia se tomaban en UTC: una cotizacion "valida hasta el 28" vencia la tarde del 27, y la caja empezaba a contar la tarde anterior. | Dias en hora de Cuba. |
| Abrir `/m/<salon>` desde el dominio principal dejaba enviar la solicitud y luego daba 404. | Se redirige al subdominio del salon. |
| El formulario de entrar traia escritas las credenciales de la cuenta demo tambien en produccion. | Solo al desarrollar. |
| Al cambiar de hora en "Mis citas", la fila de dias ensanchaba la pantalla del telefono (encontrado por las pruebas de esta ronda). | Corregido. |
| Un dia sin horario contaba como abierto todo el dia (cita en domingo). | Cerrado si el salon tiene horario. |
| La agenda pedia el detalle de todas las citas en cada carga; el inicio descargaba las solicitudes dos veces; la campana sondeaba con la pantalla apagada. | Reducidos. |

Tambien: nombres de salon reservados (`www`, `api`, `admin`...) y sin guion bajo; cabeceras
basicas de seguridad en la web; al salir, el telefono deja de recibir los avisos del salon;
paginas de error en espanol; se elimino codigo que ya no se usaba.

## 5. Pendientes

Nada de esto impide un piloto con salones conocidos. Esta ordenado por lo que haria primero.

### Antes de abrir el registro al publico

1. **Registro sin verificar correo.** Cualquiera puede crear salones; cada uno crea un
   esquema completo en la base de datos en el momento. Ahora hay un limite de 10 por minuto,
   pero conviene verificar el correo o aprobar los salones a mano.
2. **Copias de seguridad.** Existe el respaldo manual por salon desde Ajustes, pero no hay
   una copia programada de toda la base de datos. Hay que configurarla en el servidor.
3. **Monitoreo.** Si algo falla en produccion, hoy nadie se entera. Falta un servicio de
   errores y alertas.
4. **Recordatorios de citas.** Se programan como tareas a futuro en Redis: si Redis se
   reinicia se pierden, pueden duplicarse, y al cambiar una cita de hora no se reprograman.
   Lo correcto es una revision periodica (cada hora) de las citas del dia siguiente.
5. **Reintentos de avisos.** Si un correo o push falla, el reintento no vuelve a enviarlo.
6. **Cierre de sesion real.** Cambiar la contrasena no invalida las sesiones abiertas (duran
   30 dias) y no existe "cerrar sesion en todos los dispositivos".
7. **Respaldo con llaves.** El archivo de respaldo incluye las llaves personales de las
   clientas, y no se distingue entre duena y empleada: cualquier usuaria del salon puede
   descargarlo.

### Mejoras de robustez

8. **Reenvio de cambios sin conexion.** La proteccion contra envios duplicados responde
   antes de comprobar la sesion y no cubre dos envios exactamente simultaneos. Riesgo bajo
   (hace falta conocer una clave larga al azar), pero puede contar dos veces un pago.
9. **Sesion en el almacenamiento del navegador** y sin politica de contenido (CSP): un fallo
   de inyeccion de codigo, si apareciera, daria acceso a la sesion. No se encontro ninguno.
10. **Sin paginacion.** Todas las listas llegan completas. Con cientos de clientas o
    solicitudes por salon se notara en telefonos lentos.
11. **Pantallas sin estado de error.** En inicio, caja y detalle de cita, si la carga falla y
    no hay copia guardada, queda el esqueleto para siempre. No hay tiempo maximo de espera en
    las peticiones.
12. **Chat de la clienta.** Con la conexion a medias un mensaje puede perderse sin aviso.
13. **Telefono ajeno (residual).** Una solicitud hecha con el telefono de otra clienta sigue
    quedando en su historial. Ya no revela ni cambia nada, pero la manicuri la vera a su
    nombre.

### Calidad y accesibilidad

14. **Contraste.** El texto blanco sobre el rosa principal y sobre los temas coral y
    turquesa queda por debajo de lo recomendado para leer bien al sol.
15. **Etiquetas de formulario.** Unas 30 etiquetas no estan enlazadas a su campo (afecta a
    lectores de pantalla), y los dialogos no atrapan el foco.
16. **Pruebas de la web.** El servidor tiene pruebas; la web solo los recorridos que corro a
    mano. La integracion continua no fija versiones exactas ni revisa estilo.
17. **Fotos del portafolio y de servicios editadas** no pasan por el mismo tratamiento que
    las subidas (podrian conservar la ubicacion de la foto). No lo verifique ejecutandolo.

### Decisiones tuyas, no fallos

- Si una suscripcion vencida debe bloquear el panel (hoy solo avisa).
- Si la cotizacion automatica debe venir activada por defecto (hoy viene apagada).
- Pasos 3 a 5 del plan de la app de la clienta: avisos push al telefono de la clienta, logo
  propio, dominio propio.

## 6. Lo que esta bien hecho

- **Aislamiento entre salones:** cada salon tiene su propio esquema de base de datos y toda
  pantalla del panel comprueba que la sesion pertenezca al salon de la direccion. Probado.
- **Llaves largas y al azar** para solicitudes, hilos de chat y "Mis citas"; la llave
  personal viaja tras el `#` del enlace (no llega a servidores ni registros) y se puede
  renovar si se pierde el telefono.
- **Contrasenas con Argon2**, recuperacion con enlace de un solo uso y una hora de validez.
- **Dinero como decimales exactos**; la suscripcion, los puntos y los pagos no se pueden
  modificar desde formularios.
- **Sin secretos en el repositorio.**
- **Modo sin conexion** con bandeja de salida ordenada y aviso al salir si quedan cambios sin
  enviar; el service worker no guarda respuestas privadas.
- **Fotos:** toda foto subida se vuelve a codificar en el servidor, lo que elimina la
  ubicacion y cualquier contenido oculto.

## 7. Lo que no se ha comprobado

- **Telefono real:** instalar la app, avisos push, camara, comportamiento con mala senal.
- **Servidor real:** nunca se desplego con nginx, HTTPS y los servicios de `deploy/`. Los
  ajustes de produccion cargan, pero no se han ejercitado.
- **Windows:** los cambios de esta ronda solo corrieron en Linux.
- **Correo y SMS reales:** en desarrollo los correos se imprimen en consola; el envio de SMS
  es un marcador.
- **Tareas programadas (Celery):** no corri un trabajador; los recordatorios no se vieron
  dispararse.
- **Paso del tiempo:** el vencimiento de cotizaciones a los 7 dias esta probado moviendo la
  fecha, no esperando.
- **Carga:** las cifras de `docs/CAPACITY.md` son una estimacion anterior a estos cambios; el
  candado de reservas es por salon y no deberia afectarlas, pero no se volvio a medir.

## 8. Pruebas

| Que | Cuantas | Que cubren |
|---|---|---|
| Recorrido de reservas (API real, 2 salones) | 22 | Horas libres, aceptar con y sin hora, misma hora, vencimiento, cotizacion automatica, la clienta gestiona su cita, aislamiento, y una por cada correccion grave. |
| Unidad | 10 | Telefonos cubanos, suscripcion, catalogo de avisos. |
| Simulacion (`server/scripts/simular.py`) | 40 clientas | Salon nuevo de principio a fin. Dos pasadas: 0 errores, 0 citas fuera de horario. |
| Navegador, tamano de telefono | 2 recorridos | Las 10 mejoras, y el flujo de reserva con tres clientas. |

Sin pruebas todavia: pagos y puntos, envios sin conexion, tareas programadas, y toda la web.

## 9. Proximos pasos recomendados

1. Probar en tu PC y en un telefono real (lista en el mensaje de entrega).
2. Decidir donde se va a alojar y hacer el primer despliegue real; ahi salen copias de
   seguridad y monitoreo (pendientes 2 y 3).
3. Rehacer los recordatorios como revision periodica (pendiente 4).
4. Verificacion de correo o aprobacion manual de salones (pendiente 1).
5. Piloto con dos o tres manicuris, y priorizar el resto con lo que ellas digan.

---

## Anexo A. Las 50 ideas y como se filtraron

**Filtro 1, ya existe o esta repetida (50 → 46).**
**Filtro 2, depende de algo que no esta en mis manos (46 → 32):** un servicio de pago, una
llave, un telefono real, un servidor, o una decision de negocio tuya.
**Filtro 3, mucho trabajo para poco efecto ahora (32 → 20).**
**Filtro 4, las 10 con mas efecto medido (20 → 10):** se priorizo lo que la simulacion mostro
como trabajo manual repetido (40 cotizaciones, 12 preguntas iguales), lo que ahorra datos
moviles, y los huecos que impedian usar la app sin ayuda.

| # | Idea | Resultado |
|---|---|---|
| 1 | Editar el horario y los dias libres desde el panel | **Aplicada.** No existia: el horario solo se podia cambiar por la API. |
| 2 | Cotizacion automatica para servicios de precio fijo | **Aplicada** (opcional, apagada por defecto). |
| 3 | Precio del servicio propuesto al cotizar | Unida a la 2. |
| 4 | Salon nuevo con servicios, plantillas y consejos | **Aplicada.** |
| 5 | Preguntas frecuentes del salon | **Aplicada.** |
| 6 | Respuestas automaticas en el chat | Filtro 2: necesita un servicio de IA de pago. |
| 7 | Crear una cita a mano desde la agenda | Filtro 1: ya existia. |
| 8 | Citas que se repiten (cada tres semanas) | Finalista. |
| 9 | Bloquear horas sueltas, no solo dias completos | Finalista (el servidor ya lo admite; falta la pantalla). |
| 10 | Plantillas que rellenan nombre y precio solas | Filtro 3. |
| 11 | Lista "por hacer hoy" en el inicio | Filtro 1: es "Para escribirles hoy". |
| 12 | Recordatorios por WhatsApp enviados solos | Filtro 2: requiere WhatsApp Business, de pago. |
| 13 | Ordenar y duplicar servicios | Filtro 3. |
| 14 | Reducir las fotos en el telefono antes de subirlas | **Aplicada.** Una foto de 12 MB salio en menos de 1 MB. |
| 15 | La clienta cambia o cancela su cita | **Aplicada.** |
| 16 | La clienta confirma que va; las no confirmadas de manana salen en recordatorios | **Aplicada.** |
| 17 | Anadir la cita al calendario del telefono | Finalista. |
| 18 | Resenas de clientas | Filtro 2: hay que decidir como se moderan. |
| 19 | Fotos en el chat de la clienta | Finalista. |
| 20 | Avisos push al telefono de la clienta | Filtro 2: necesita llaves y un telefono real. |
| 21 | "Repetir mi ultima cita" en un toque | Finalista. |
| 22 | Ver precios en otra moneda | Filtro 3. |
| 23 | Probarse las unas con la camara | Filtro 2: dijiste que era solo una idea. |
| 24 | Ideas de unas generadas con IA | Filtro 2: costo por imagen. |
| 25 | Regalar una cita | Filtro 2: implica cobros. |
| 26 | Version en ingles | Filtro 3. |
| 27 | Anticipo para reservar | Filtro 2: implica cobros. |
| 28 | Resumen del negocio | **Aplicada.** |
| 29 | Cartel con QR | **Aplicada.** |
| 30 | Logo propio del salon | Finalista. |
| 31 | Dominio propio por salon | Filtro 2: necesita servidor. |
| 32 | Exportar clientas a Excel | Finalista. |
| 33 | Varias manicuris con agenda propia | Filtro 3: cambia el modelo entero. |
| 34 | Inventario de materiales | Filtro 3. |
| 35 | Meta de ingresos del mes | Filtro 3. |
| 36 | Avisar a clientas que no vuelven | Filtro 1: es el recordatorio de retoque. |
| 37 | Cupones de descuento | Filtro 3. |
| 38 | Bloquear el panel con la suscripcion vencida | Filtro 2: decision tuya. |
| 39 | Cobrar la suscripcion en linea | Filtro 2: pasarela de pago en Cuba. |
| 40 | Panel para administrar la plataforma (salones, pagos) | Finalista. |
| 41 | Pruebas automaticas del recorrido de reservas | **Aplicada.** |
| 42 | Mas colores para la app del salon | Filtro 3. |
| 43 | Listas por paginas | Finalista (ahora pendiente 10). |
| 44 | Copias de seguridad programadas | Filtro 2: necesita servidor (pendiente 2). |
| 45 | Monitoreo de errores | Filtro 2: servicio externo (pendiente 3). |
| 46 | Modo ahorro de datos | Filtro 3: las fotos ligeras cubren lo principal. |
| 47 | Buscador general | Filtro 3. |
| 48 | App nativa para Android | Filtro 3: la app instalable cubre el caso. |
| 49 | Importar contactos del telefono | Filtro 2: pocos telefonos lo permiten desde la web. |
| 50 | Contraste y accesibilidad | Finalista (ahora pendientes 14 y 15). |
