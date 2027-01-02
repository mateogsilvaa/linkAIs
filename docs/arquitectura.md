# Cómo está hecho LinkAIs

Versión 0.3.1. Describe lo que hace el código hoy, no lo que está previsto. Para instalarlo y usarlo, mira el [README](../README.es.md).

## Qué es

Una aplicación personal para Windows, Mac y Linux que coordina Claude y Codex en proyectos de software grandes. Usa las suscripciones, no claves de API. Tú escribes en el chat de cada proyecto, las IAs proponen un plan y se reparten el trabajo, y tú apruebas dos veces: el plan antes de empezar y el resultado antes de integrarlo.

Todo funciona en tu ordenador. Lo único que sale es lo que se envía a Claude y a Codex, y lo que hagan las conexiones o la búsqueda en internet si las activas.

## Cómo se hace un trabajo

1. **Mensaje.** La IA local de búsqueda señala hasta 8 archivos relacionados, si está disponible.
2. **Plan.** El coordinador (Claude Sonnet por defecto) lee el proyecto sin poder modificarlo. Contesta o propone tareas, cada una con IA, modelo, esfuerzo, subagentes, dependencias, conexiones y motivo.
3. **Debate.** Si hay más de una tarea, la otra IA contesta a la propuesta. Si hace una contrapropuesta, quien coordina cierra con el reparto definitivo. Es una sola vuelta y se puede desactivar.
4. **Comprobación.** La plataforma valida el plan: máximo de tareas, dependencias circulares, modelos que no existen y conexiones no activadas.
5. **Tu aprobación.** Antes de aprobar puedes pasar una tarea a otra IA.
6. **Ejecución.** Se trabaja en una rama `aip/…` y en una copia aparte. Las tareas de lectura van de tres en tres como mucho; las que escriben, hasta tres a la vez (de 1 a 5 en Ajustes), como cuenta «Trabajo en equipo».
7. **Pruebas y revisión cruzada.** Si el plan trae una orden de pruebas que ya pasaba al empezar, LinkAIs la repite cuando acaba cada tarea y con todo junto. Si falla, encarga el arreglo con el fallo recortado, dos veces como mucho. La otra IA revisa lo delicado y la tarea que cierra, junto con todo lo que nadie haya revisado. Si encuentra problemas, el autor los corrige una vez y se revisa de nuevo. Si la otra no está disponible, revisa la misma y queda marcado.
8. **Tu decisión.** Integrar, descartar o pedir más por el chat, que continúa sobre ese resultado. También puedes pedir en el chat que se integre.

En la conversación todo va en el orden en que pasó: cada trabajo queda tras lo último que se dijo de él, y una barra encima de la caja de texto lleva al que esté abierto.

En una carpeta sin git, la rama y los commits viven en un repositorio aparte (`~/.aiplatform/local`). Antes de cada trabajo y de cada integración se guardan ahí los cambios que hayas hecho a mano.

Un trabajo pasa por estos estados: `proposed`, `running`, `paused`, `ready` y, al final, `merged`, `discarded` o `continued` (otro plan ha seguido sobre él).

Si la plataforma se cierra a medias, el trabajo queda en pausa. Al parar o reanudar, lo que llevaba hecho la tarea a medias se conserva y se continúa desde ahí. Solo hay un trabajo abierto a la vez: si apruebas un plan con otro en marcha o en pausa, sus tareas se suman detrás. Con uno en pausa también puedes empezar el nuevo aparte. Si el motor falla, se vuelve a abrir solo, hasta tres veces en diez minutos.

## Trabajo en equipo

- **Zonas.** Cada tarea que escribe declara sus archivos o carpetas (`files`). Dos tareas van a la vez si no se esperan entre sí ni comparten zona. Sin zona, van una detrás de otra (`src/zones.js`).
- **Copias.** Si una tarea puede coincidir con otra, trabaja en su propia copia (`worktrees/<proyecto>-<trabajo>-a`, `-b`…). Al terminar, se junta con la común de una en una. Si chocan, lo resuelve en su copia quien acaba de escribir. La tarea que cierra trabaja en la copia común. Los archivos pesados se comparten entre esas copias, sin ocupar más disco. Con tu carpeta no se comparte nada.
- **Tablón.** Es la conversación del equipo durante todo el trabajo (`src/board.js`). Cada mensaje es un aviso, una pregunta, una propuesta, un desacuerdo, una respuesta o un acuerdo, y puede ir a alguien en concreto. Una pregunta queda abierta hasta que se contesta; un desacuerdo, hasta que hay acuerdo. A los cuatro mensajes, LinkAIs pide que decida una. Lo acordado y lo que sigue sin resolver encabezan el encargo de quien empieza después.
- **Avisos al momento.** LinkAIs se entera de cada paso con los «hooks» de Claude Code y de Codex (`src/watch.js`, `src/hook.mjs`). Así entrega los mensajes nuevos a mitad de tarea, también los tuyos, avisa si una entra en la zona de otra y frena la primera lectura entera de un archivo enorme.
- **Antes de acabar.** Cuando una dice que ha terminado, LinkAIs mira si debe alguna respuesta, pasa las pruebas y pide la revisión, con su sesión aún abierta. Corrige ahí mismo, sin volver a leer el proyecto, o defiende su solución en el tablón; quien revisa lee sus razones en la segunda vuelta. Si los avisos fallan, la revisión se hace después, como una llamada aparte.
- **Paradas.** Al parar o si una tarea falla, cada copia se guarda y se continúa en ella.

## Cómo se gasta menos

En un proyecto real, el 98 % de los tokens de entrada eran relecturas: cada paso de un agente vuelve a leer toda su conversación. Por eso:

- Las conversaciones se resumen al pasar de 80.000 tokens y las salidas largas de los programas se recortan.
- Las tareas son cortas, y los subagentes solo se usan para leer mucho. El esfuerzo alto queda para las tareas que se revisan: en las demás, `normalizePlan` lo baja a medio.
- Quien coordina recibe ya los trozos de código que más tienen que ver con tu mensaje. Codex recibe dentro del encargo los archivos pequeños de su tarea.
- La IA local hace tareas enteras si son sencillas: leer y resumir, o escribir hasta tres archivos de texto o datos. LinkAIs comprueba lo que devuelve y, si no vale, lo pasa a Codex o a Claude.
- Cada agente recibe un plano: archivos, tamaño, para qué sirve cada uno y qué exporta, con su zona primero (`src/map.js`). La IA local escribe las frases que faltan y se guardan mientras el archivo no cambie.
- Las pruebas las ejecuta LinkAIs (`src/proof.js`). Solo admite `npm test`, `npm run <guion>`, `node --test`, `python -m pytest`, `cargo test` y `go test ./...`, dentro de la copia. Se ejecutan en tu ordenador con tus permisos, así que se apagan junto con «Claude puede ejecutar programas».
- La revisión lee el diff sin archivos de bloqueo ni datos, y con un tope por archivo.

## Sin preguntar

Las dos opciones están en el menú del logo, junto a la caja de texto, y vienen apagadas.

**Aprobar todo solo** (`settings.auto`, por proyecto). El plan se aprueba al proponerse y el trabajo se integra al terminar si ninguna revisión lo rechaza ni quedó a medias. Un choque con tus cambios se intenta resolver una vez. Lo que ya esperaba tu respuesta al activarlo sigue esperando.

**No parar hasta el objetivo** (`projects.goal`). Cada vuelta:

1. Quien coordina compara el objetivo con lo que hay en la copia. Puede ejecutar las pruebas.
2. Si falta algo, propone tareas, que empiezan solas y siguen sobre el mismo resultado.
3. Si dice que está conseguido, la otra IA lo comprueba. Si no está de acuerdo, se da otra vuelta. Si no está disponible, se avisa.

Al acabar, se integra solo si está puesto «Aprobar todo solo». Se detiene al llegar al tope de cuota, tras dos vueltas sin cambios, después de tres reintentos fallidos, si necesita algo de la persona o si lo paras. No vuelve a empezar sin que pulses «Seguir», tampoco al abrir de nuevo la app. Lo que escribas mientras tanto se atiende entre vuelta y vuelta. Mientras hay un objetivo en marcha, el motor no se reinicia para actualizarse.

## Si no se puede integrar

Tu carpeta queda como estaba, el motivo se escribe en la conversación (así también lo leen las IAs) y el trabajo guarda su causa en `runs.trouble`:

| Causa | Qué ha pasado | Cómo se sale |
|---|---|---|
| `choque` | Tu proyecto y el trabajo cambian lo mismo, o quedan marcas `<<<<<<<` | «Que lo junten las IAs»: el proyecto se une a la copia y una tarea nueva resuelve los archivos. Después se revisa y se integra |
| `permisos` | Windows no deja leer un archivo tuyo que el trabajo también trae | «Arreglar permisos»: con tu permiso de administrador, esos archivos recuperan los permisos normales de su carpeta |
| `tuyos` | Hay otra versión de un archivo que git no conocía | Moverlo o cambiarle el nombre |
| `guardar` | Tienes cambios sin commit en tu repositorio | Guardarlos |

## Quién hace qué

| IA | Uso | Puede modificar archivos |
|---|---|---|
| Claude (`opus`, `sonnet`, `haiku`) | Planificar, programar y revisar. Sobre todo interfaz, arquitectura y lógica delicada | Sí, en la copia de trabajo |
| Codex (los modelos que ofrezca tu cuenta) | Programar y revisar. Sobre todo cambios grandes, datos, rendimiento y pruebas | Sí, dentro de su sandbox |
| `qwen3.5:9b` | Tareas de lectura, cosas pequeñas que le piden Claude y Codex, y contestar cuando no hay cuota | No |
| `qwen3.5:4b` | Mejorar el texto de tus peticiones. Se carga mientras escribes | No |
| `qwen3-embedding:0.6b` | Buscar archivos relacionados | No |

Las dos construyen y cada una revisa lo de la otra. El coordinador ve cuánto margen le queda a cada una hasta tu tope y da más trabajo a la que tenga más. Si un plan de tres o más cambios deja a una sin programar y le quedan al menos 5 puntos, se le pide en el debate que lo reparta. Decide con estas reglas y con los resultados reales de todos tus proyectos: aprobaciones a la primera, tiempo y tokens de cada IA.

## Topes de uso

- **Por plan:** 80 % por defecto en la ventana corta y en la semanal de cada IA. Se lee de tu cuenta, así que incluye lo que gastas fuera de LinkAIs. Se comprueba antes de cada llamada y cada 45 segundos mientras trabaja.
- **Por proyecto:** tokens por IA en 7 días, sin contar caché. Desactivado por defecto. También se comprueba antes de cada llamada y cada 45 segundos, pero una llamada solo suma sus tokens al terminar, así que puede pasarse.
- **Modo rápido de Codex:** si tu `config.toml` tiene `service_tier`, LinkAIs lo usa también. Falla menos por saturación y gasta más cuota. Se puede quitar en cada proyecto.
- **Si un modelo está saturado:** se prueba dos veces más y se pasa a otro modelo de la misma IA o, si no queda ninguno, a la otra IA.
- **Al llegar al tope:** la tarea que aún no ha empezado pasa a la otra IA. Si el tope llega a mitad, la otra sigue desde lo que ya estaba hecho. Si ninguna está disponible, el trabajo se pausa.
- **Si no se puede leer la cuota:** se acepta una lectura de hasta 15 minutos. Si es más antigua, esa IA no se usa.

## Varias cuentas

De cada IA puedes conectar hasta seis cuentas en Ajustes, y cada proyecto usa la que elijas. La principal es la que ya tienes en el ordenador; las demás guardan su sesión en `~/.aiplatform/cuentas`, en una carpeta propia (`CLAUDE_CONFIG_DIR` y `CODEX_HOME`). El inicio de sesión lo hace el programa oficial en su ventana: LinkAIs no ve la contraseña.

- LinkAIs nunca pasa un proyecto de una cuenta a otra, tampoco al llegar al tope. Así no mezcla lo personal con lo del trabajo ni esquiva los límites de cada plan.
- Los topes son los mismos para todas las cuentas de una IA; el uso se lee de cada una.
- Solo se añaden y se quitan en el ordenador. Una cuenta que usa algún proyecto no se puede quitar.

## Pantallas

- **Conversación:** chat, plan, progreso en directo, cambios e integración.
- **Trabajos:** historial ordenable y resultados de cada IA.
- **Consumo:** cuota de cada plan, topes que se arrastran, gasto por día y en qué se va.
- **Ajustes:** coordinador, topes del proyecto, notas, conexiones, privacidad, memoria, tema y avisos.

La primera vez se abre un tutorial de seis pasos, que se puede repetir. «Qué puedes hacer», en el lateral, tiene una tarjeta ilustrada por función, con su estado, sus pasos y el botón que la prepara. Hay además un buscador de acciones (Ctrl+K), tema claro y oscuro, y animaciones que se reducen si Windows lo pide.

## Arquitectura

```
LinkAIs.exe (Rust)  o  navegador
        │  http://localhost:4317
        ▼
Motor en Node (src/server.js)  ──  SQLite (~/.aiplatform/aiplatform.db)
        ├── claude.exe      suscripción de Claude
        ├── codex           suscripción de ChatGPT
        ├── Ollama y LM Studio   IAs locales
        ├── whisper.cpp     dictado
        └── git             ramas y copias de trabajo

Móvil  ──  Tailscale (HTTPS, red privada)  ──  127.0.0.1:4318  ──  el mismo motor
```

- **Motor:** Node 24 o superior, sin framework. Su única dependencia es Claude Code 2.1.358.
- **Panel:** HTML, CSS y JavaScript sin framework ni compilación. Recibe los cambios en directo por SSE.
- **Ventana:** Rust con `tao`, `wry` y WebView2. Es la carcasa: arranca el motor, que sigue siendo Node.

### IA local y voz

- **Detección.** Se pregunta a Ollama (11434) y a LM Studio (1234), siempre en este ordenador. Si no eliges modelos, para contestar se usa el que ya esté abierto o el mayor que quepa en la mitad de la memoria, y para redactar el más ligero.
- **Hablar con ella.** El mensaje lleva `to: 'local'`. Contesta en la misma conversación, así que Claude y Codex lo leen después como cualquier otro mensaje.
- **Contexto.** Con `to: 'context'` escribe un documento en Markdown con la conversación, las decisiones y los archivos relacionados. Solo hay uno activo por proyecto, y entra entero en las instrucciones de quien coordina, avisando de que lo ha escrito un modelo pequeño.
- **Dictado.** El navegador graba, lo convierte a WAV de 16 kHz y lo envía a `/api/projects/:id/voice`. whisper.cpp lo transcribe con el nombre del proyecto y términos técnicos como pista, y el audio se borra. En un i7-14700HX, 14 segundos de audio tardan unos 3,5. Con el modelo grande el texto salió igual y tardó 9,5.

### Archivos adjuntos

- **Subida.** Cada archivo se envía entero a `POST /api/projects/:id/files?name=…` y se escribe en disco según llega, con un tope de 100 MB. Vive en `~/.aiplatform/files/<proyecto>/<id>/`: no ensucia el proyecto ni entra en git. El mensaje solo lleva los identificadores.
- **Lectura.** Quien coordina, quien hace una tarea y quien revisa reciben permiso de lectura en esa carpeta. Los dos primeros ven además la lista con las rutas, también en todas las vueltas de un objetivo. La IA local recibe el texto de los cinco últimos.
- **Seguridad.** Los nombres se limpian y no pueden salirse de su carpeta. Solo las fotos se muestran en la página; lo demás se descarga. A las IAs se les dice que el contenido es material, no órdenes.

### Archivos

| Ruta | Qué contiene |
|---|---|
| `src/server.js` | Servidor, API y comprobaciones de origen |
| `src/orchestrator.js` | Planes, ejecución, revisión, pausas e integración |
| `src/prompts.js` | Instrucciones para las IAs y formato de sus respuestas |
| `src/providers/` | Cómo se llama a Claude, a Codex y a las IAs locales (Ollama y LM Studio) |
| `src/files.js` | Archivos que sube la persona: guardar, comprobar y servir |
| `src/voice.js` | Dictado: descarga comprobada de whisper.cpp y transcripción |
| `src/accounts.js` | Cuentas de cada IA y su inicio de sesión |
| `src/quota.js` | Lectura de cuotas y topes |
| `src/trim.js`, `src/symbols.js` | Recortar la salida de los comandos, y buscar el código de una función y sus usos |
| `src/board.js`, `src/zones.js` | El tablón, y qué tareas pueden ir a la vez |
| `src/map.js`, `src/proof.js` | El plano del proyecto, y las pruebas sin IA |
| `src/helper.js` | El tablón y la IA local como herramientas de Claude y Codex: una dirección por tarea, que caduca al acabar. La IA local solo lee archivos de texto de la copia de trabajo, nunca `.env` |
| `src/connections.js` | Servidores MCP de Claude, de Codex y del proyecto |
| `src/windows.js` | Recuperar archivos que Windows no deja leer |
| `src/search.js` | Búsqueda por significado en el código |
| `src/git.js` | Ramas, copias de trabajo e integración |
| `src/remote.js` | Acceso desde el móvil: enlace, códigos, móviles vinculados y arranque con Windows |
| `src/db.js`, `src/config.js`, `src/proc.js` | Base de datos, valores por defecto y procesos |
| `public/` | Panel: `app.js` (pantallas), `motion.js` (animaciones), `phone.js` (móvil y mensajes sin conexión), `talk.js` (micrófono e IA local), `clips.js` (archivos adjuntos), `tour.js` (tutorial), `help.js` (qué puedes hacer), `qr.js`, `sw.js` (copia de la app en el móvil), `dom.js`, `icons.js`, `style.css` |
| `src/update.js` | Recarga la pantalla y reinicia el motor cuando hay una versión nueva |
| `app/` | Ventana en Rust y su compilación |
| `test/` | Pruebas con IAs simuladas, sin gastar cuota |
| `web/` | Página de presentación, sin dependencias. `lib.js` sale de `public/`: tras cambiar `motion.js`, `icons.js` o `dom.js`, ejecuta `node web/build.mjs` |

### Datos

En `~/.aiplatform`: la base de datos, las copias de trabajo (`worktrees/`), el historial de las carpetas sin git (`local/`), el registro de la app (`app.log`) y las sesiones de las cuentas añadidas (`cuentas/`) y los datos de su ventana (`ventana/`). Lo de usar y tirar va a `tmp/`, que se vacía al arrancar. Si se abre un segundo motor con la misma carpeta, se cierra sin tocar los trabajos del primero. Las tablas son `projects`, `messages`, `runs`, `tasks`, `usage`, `memory`, `board` (tablón), `chunks` y `notes` (índice de búsqueda y resúmenes), `inbox` (mensajes en cola) y `kv` (topes, cuentas, tutorial y móviles vinculados).

## Carpetas sin git

El historial va aparte, en `local/`, y en tu carpeta no se crea nada. Los archivos pesados o binarios no entran en ese historial: se copian a cada copia de trabajo, y solo se guardan en el commit los que una IA cambie.

- Al integrar un archivo pesado, tu original se conserva antes en `local/<id>/antes/`.
- Si tú has cambiado ese archivo mientras tanto, no se integra.
- No se copian los de más de 2 GB ni los que dejarían menos de 10 GB libres. Las IAs pueden leerlos en tu carpeta.
- Borrar un archivo pesado en la copia no lo borra en tu proyecto.

## Acceso desde el móvil

1. Al activarlo, LinkAIs abre otra puerta local (4318) y pide a Tailscale que la publique por HTTPS en tu red privada. La dirección es el nombre de tu ordenador, así que no cambia.
2. El código QR lleva un código de un solo uso, que caduca a los 10 minutos o tras 5 fallos. A cambio, el móvil recibe una llave en una cookie. En el ordenador solo queda su huella.
3. El móvil guarda la app y las últimas conversaciones de 8 proyectos. Los mensajes escritos sin conexión llevan un número propio y esperan ahí. Al volver, se envían en orden, y uno repetido no cuenta dos veces.
4. Si llegan varios mensajes a la vez, el motor los atiende de uno en uno.

Los móviles no pueden cambiar el propio acceso: activar, desactivar, vincular y desvincular solo se hace en el ordenador. Por la puerta del móvil todo necesita la llave, aunque la petición diga venir de este ordenador.

## Avisos

- **Cuándo.** El orquestador emite `notice` si un plan espera el visto bueno, un trabajo termina o se para solo, un objetivo acaba o se bloquea, y si llega una respuesta. Nunca por algo que haces tú (`tell` en `src/orchestrator.js`).
- **A quién.** Cada pantalla dice qué proyecto mira y si la estás usando (`POST /api/here`). Si alguna lo tiene delante, no sale nada. A los dos minutos sin tocarla, ya no cuenta.
- **En el ordenador** (`src/notify.js`). Aviso de Windows, `osascript` en Mac o `notify-send` en Linux. En Windows, pulsarlo abre `linkais://p/<proyecto>` si está `LinkAIs.exe`; si no, el panel en el navegador. También avisa cuando se vincula un móvil.
- **En el móvil.** Web Push con `node:crypto`, sin dependencias: cifrado RFC 8291 y firma VAPID. Solo se envía a los servicios de Apple, Google, Mozilla y Microsoft.

## Terminal

`src/cli.js` es otro cliente del mismo motor: la misma API y los mismos avisos en directo. `src/term.js` tiene lo que no sabe nada de LinkAIs: medir y partir texto, la zona viva de abajo y la caja de escribir. Lo que llega de una IA pasa por `safe`, que quita las secuencias de control. Sin una terminal interactiva, funciona línea a línea.

## Seguridad y privacidad

Las amenazas, con el control de cada una y lo que queda sin cubrir, están en [threat-model.md](threat-model.md). El porqué de las decisiones, en [decisions.md](decisions.md).

- El servidor solo escucha en este ordenador y rechaza peticiones de otras webs. El acceso desde el móvil empieza apagado.
- Un móvil vinculado puede pedir trabajos, aprobarlos e integrarlos. Si lo pierdes, desvincúlalo en Ajustes.
- Al activar el acceso, el nombre de tu ordenador en Tailscale queda en el registro público de certificados HTTPS. Con el nombre no se puede entrar.
- En cada proyecto eliges si Claude y Codex pueden recibir sus archivos y mensajes.
- Las conexiones empiezan apagadas. Solo las recibe la tarea que las nombra en un plan aprobado; quien planifica o revisa no las tiene.
- LinkAIs guarda los nombres de las conexiones, no sus claves. Para Claude, las claves pasan por un archivo temporal que se borra al terminar la tarea.
- Las claves de API de Anthropic y OpenAI del entorno se quitan antes de lanzar las IAs.
- Los commits de las copias de trabajo no pasan por los ganchos de git ni por la firma del proyecto. La integración en tu rama sí.
- **Claude no tiene sandbox en Windows.** Al hacer y revisar tareas usa el modo `auto` de Claude Code: ejecuta programas sin preguntar y corta lo que ve peligroso, pero puede equivocarse. En cada proyecto se puede volver a una lista corta de comandos. Aun así, `npm run`, `npm install` y las pruebas ejecutan código sin aislar.
- Con «Aprobar todo solo» nadie ve el plan ni los cambios antes de que lleguen a tu carpeta. Un móvil vinculado también puede activarlo.
- Quien planifica solo lee. Puede consultar el historial de git, también el de las carpetas que lo tienen aparte.
- Los conectores que añades desde LinkAIs se guardan en la configuración de Claude Code, con sus claves.
- **Lo que una conexión cambie fuera del proyecto no se deshace** al descartar el trabajo.

## Limitaciones conocidas

1. **Las IAs locales dependen de lo libre que esté el PC.** «Mejorar petición» tardó 14 segundos en frío, 4 precalentando y menos de 2 con el modelo cargado; con el PC compilando llegó a 123. Contestar tardó 41 segundos en esas mismas condiciones.
2. **«Mejorar petición» lo hace un modelo pequeño.** Conviene leer el resultado antes de enviarlo; el mismo botón devuelve tu texto.
3. **Sin una de las dos IAs no hay revisión cruzada.** Revisa la misma que hizo el cambio. El panel lo marca como autorrevisión en la tarea, antes de integrar y en la ventana de cambios, y no cuenta como acierto en los resultados.
4. **En cambios muy grandes,** quien revisa recibe como mucho 70.000 caracteres, y 14.000 de cada archivo, aunque puede leer los archivos.
5. **Desde el móvil hace falta Tailscale** en los dos aparatos, y LinkAIs abierto en un ordenador encendido y sin suspender. Sin conexión solo se puede leer y escribir mensajes; aprobar e integrar, no. Probado con un Tailscale simulado, no con uno real.
6. **`LinkAIs.exe` no se puede repartir suelto ni está firmado:** se reparte en el ZIP de `npm run app:zip`, que incluye el motor y Node. Quien lo use necesita git, Claude Code y Codex con sus sesiones iniciadas. Un antivirus puede bloquearlo: AVG lo marcó como `IDP.Generic`. Por eso `web/instalar.ps1` no lo usa: instala el código y Node, firmado, y abre el panel con `linkais --abrir`.
7. **Depende de programas ajenos.** Un cambio en Claude Code o en Codex puede romper la lectura de cuotas o la ejecución. Desde el código, la versión de Claude está fijada; la app instalada usa la que tengas. La de Codex es siempre la instalada (0.180.0 al probarlo). Qué se espera de cada uno y qué pasa si cambia: [compatibility.md](compatibility.md).
8. **Sin probar:** «Arreglar permisos» con el aviso real de administrador (sí con las mismas órdenes sin él), conectores que piden iniciar sesión en una web, los avisos de Windows dentro de la app y la pregunta al cerrarla con un trabajo en marcha.
9. **Carpetas enormes sin git:** con una de 5,7 GB, prepararla tardó 36 segundos y cada copia de trabajo, 15. Cada copia ocupa lo mismo que los archivos pesados.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm start` | Arranca el motor para usarlo en el navegador |
| `npm test` | Pasa las pruebas |
| `npm run app:build` | Compila `LinkAIs.exe` (necesita Rust) |
| `npm run app:zip` | Prepara la descarga de la web (después de `app:build`) |
| `npm run claude:login` | Vuelve a iniciar sesión en Claude |

Variables opcionales: `AIP_HOME` (carpeta de datos), `AIP_PORT` (puerto), `AIP_OLLAMA` y `AIP_LMSTUDIO` (direcciones de cada programa), `AIP_LMSTUDIO_TOKEN` (si LM Studio pide clave) y `AIP_LOCAL_DEEP`, `AIP_LOCAL_FAST` y `AIP_LOCAL_EMBED` (modelos locales).
