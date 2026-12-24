# Komodo

Esta integración lleva **[Komodo](https://komo.do)** — la herramienta libre que
gestiona sus servidores, stacks de Docker Compose y despliegues — a Gladys: un
dispositivo por servidor (en línea, procesador, memoria, disco) y uno por stack
(su estado, en marcha, actualización disponible), para las stacks y alertas que
usted elija. Las escenas pueden reaccionar cuando una stack falla o cuando
Komodo abre una alerta y — si usted lo permite — redesplegar, iniciar, detener
o reiniciar una stack; un widget del panel muestra todo el homelab de un
vistazo.

Se comunica con la **API de Komodo Core** en su red local, con una clave de
API; nada pasa por la nube.

Probada con un Komodo 2.4 real (Core, Periphery y MongoDB en contenedores, con
stacks de prueba): las listas, las cuatro operaciones, un contenedor matado a
espaldas de Komodo, un healthcheck que falla, un servidor cortado, una clave
errónea, una clave sin el permiso Execute, un despliegue que falla y Komodo
Core detenido. Desarrollada sin una instancia real de Gladys: sus comentarios
son bienvenidos en [las issues](https://github.com/guim31/gladys-komodo/issues).

## Lo que necesita

- Gladys Assistant 5.1.0 o posterior.
- Komodo 1.17 o posterior (2.x probado), con su Core accesible desde la máquina
  de Gladys (puerto 9120 por defecto, o detrás de su proxy inverso).
- Una clave de API de un usuario de Komodo. El permiso Read en los servidores
  y las stacks basta para seguirlos; controlar stacks requiere **Execute** en
  ellas.

## Primeros pasos

### 1. Crear una clave de API

En Komodo, abra su página de perfil (su nombre de usuario, arriba a la
derecha) y cree una **API key**. Komodo muestra una **clave** (empieza por
`K_`) y un **secreto** (empieza por `S_`) — el secreto una sola vez: copie
ambos.

Para una clave que solo pueda leer, cree un **service user** en Komodo
(Settings → Users), dele Read en los servidores y stacks que quiera seguir y
cree allí su clave; añada Execute en las stacks que Gladys pueda controlar.

### 2. Configurar la integración

En Gladys, **Integraciones → Komodo → Configuración**:

- **Dirección de Komodo Core**: la dirección con la que abre Komodo, p. ej.
  `192.168.1.20:9120` (puerto 9120 si se omite) o
  `https://komodo.example.com`;
- **Clave de API** y **Secreto de la API**;
- **Intervalo de actualización**: 30 segundos por defecto;
- **Permitir el control de stacks**: desactivado por defecto — Gladys entonces
  solo lee Komodo. Actívelo para que las escenas y el widget puedan
  redesplegar, iniciar, detener y reiniciar stacks;
- **Idioma de los nombres**: el idioma de los nombres de las funciones, de los
  estados de las stacks y de los mensajes.

**Probar la conexión** lee Komodo y dice lo que ha encontrado.

### 3. Añadir los dispositivos

En la pestaña **Descubrimiento**, añada los servidores y las stacks que quiera
seguir. Se identifican por su id de Komodo: renombrados en Komodo, conservan su
dispositivo y su historial. Una stack eliminada y creada de nuevo es un
dispositivo nuevo.

## Los dispositivos

### Servidores

- **En línea**: 1 mientras Komodo alcanza la Periphery del servidor;
- **Procesador**, **Memoria**, **Disco**: el uso en porcentaje, tal como lo
  mide Komodo (todos los discos que vigila Periphery juntos).

### Stacks

- **Estado**: el estado que da Komodo — En marcha, Detenida, Con mala salud
  (un healthcheck que falla, o sus contenedores en estados mezclados), Muerta,
  Reiniciando, No desplegada, Desconocido (su servidor inaccesible)…
- **En marcha**: 1 cuando todos los contenedores de la stack funcionan;
- **Actualización disponible**: 1 cuando Komodo encontró una imagen más
  reciente para uno de sus servicios (solo si «Poll for updates» está activado
  para la stack en Komodo).

Una stack cuyo servidor Komodo no alcanza, o que fue eliminada, aparece como
inaccesible.

## Panel

El widget **Komodo** muestra los servidores en línea, las stacks en marcha y
las alertas abiertas, y luego las stacks — las añadidas, todas si no hay
ninguna — con los problemas primero. Una vez activado **Permitir el control de
stacks**, elija una stack en sus ajustes para tener los botones
**Redesplegar**, **Iniciar** o **Detener**, y **Reiniciar** (Gladys pide
confirmación antes); **Actualizar** vuelve a leer Komodo. La lista y cada botón
se pueden ocultar.

## Escenas

### Disparadores

- **Stack con fallo**: una stack pasa a mala salud, muerta o reiniciando, o una
  stack en marcha se detiene sola (su único contenedor falló). Una operación pedida por Gladys, o lanzada en el propio Komodo (su interfaz, un procedimiento, una programación), no dispara nada. Se puede limitar a un dispositivo stack.
  Variables: stack, estado (la palabra de Komodo: unhealthy, dead, restarting, stopped), servidor.
- **Nueva alerta de Komodo**: Komodo lanza una alerta — servidor inaccesible, procesador, memoria o disco por encima de sus umbrales, Docker no disponible, stack con mala salud o que cambia de estado, actualización disponible, build, procedimiento o acción fallidos… — o una alerta abierta pasa de advertencia a crítica. Se puede
  limitar a un tipo y a un nivel (advertencia o crítico). Variables: tipo de
  alerta, nivel, recurso y una descripción lista para enviar.

Las alertas son las que registra Komodo, en su página Alerts: sus umbrales y los recursos que las
envían se configuran en Komodo. Las stacks y las alertas se siguen tanto si
sus dispositivos están añadidos como si no.

### Acciones

Disponibles una vez activado **Permitir el control de stacks**:

- **Redesplegar una stack**: la vuelve a desplegar (descarga sus imágenes si
  la stack está configurada así en Komodo);
- **Iniciar una stack**, **Detener una stack**, **Reiniciar una stack**.

La acción espera a que Komodo la termine (100 segundos como máximo; más allá,
sigue en Komodo). Las salidas son el nombre de la stack y su estado después.
Un fallo (Komodo indica un error, falta el permiso Execute…) termina en rojo
con el motivo.

### Ideas de escenas

- Avisarme con el nombre de la stack cuando una stack falle.
- Enviarme la descripción de cada alerta crítica de Komodo.
- Redesplegar la stack multimedia cada domingo por la noche, para aplicar las
  nuevas imágenes.
- Reiniciar la stack del puente domótico cuando se abra su alerta de Komodo.

## Solución de problemas

- **Komodo Core no responde**: compruebe la dirección desde la máquina de
  Gladys (el puerto 9120 debe estar abierto para ella, o use la dirección de
  su proxy inverso).
- **Clave de API o secreto rechazado**: la clave fue eliminada, ha caducado o
  el secreto es erróneo. Komodo bloquea una dirección unos segundos tras cinco
  intentos rechazados: la integración no vuelve a intentarlo antes de la
  siguiente actualización.
- **Ninguna stack o ningún servidor**: el usuario de la clave no tiene Read en
  ellos.
- **El usuario de la clave de API no tiene el permiso**: dele Execute en la
  stack, en Komodo.
- **Komodo indica un fallo**: la ejecución se realizó y falló; su registro
  está en los Updates de la stack en Komodo.
- **Registros**: configure `LOG_LEVEL=debug` en la integración para ver cada
  lectura.

## Límites

- Un solo Komodo Core por integración.
- Los deployments (contenedores sueltos), builds, repos y procedimientos no
  son dispositivos; sus alertas llegan igualmente al disparador **Nueva alerta de Komodo**.
- Las stacks Swarm aparecen en la lista, sin detalle por nodo.
- Cada actualización envía cinco pequeñas peticiones a Komodo Core.
- Sin relación con el proyecto Komodo ni con sus autores.
