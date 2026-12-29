# LinkAIs: cómo es el proyecto ahora

Estado a 30 de diciembre de 2026, versión 0.1.0. Describe lo que hace el código hoy, no lo que está previsto. Para instalarlo y usarlo, mira el [README](README.md).

## Qué es

Una aplicación personal para Windows que coordina Claude (plan Pro) y Codex (plan Business) en proyectos de software grandes. Usa las suscripciones, no claves de API. Tú escribes en el chat de cada proyecto, las IAs proponen un plan y se reparten el trabajo, y tú apruebas dos veces: el plan antes de empezar y el resultado antes de integrarlo.

Todo funciona en tu ordenador. Lo único que sale es lo que se envía a Claude y a Codex, y lo que hagan las conexiones o la búsqueda en internet si las activas.

## Situación actual

| Parte | Estado |
|---|---|
| Chat, planes, ejecución, revisión e integración | Funciona, probado con las IAs reales |
| Topes de uso por plan y por proyecto | Funciona. En la prueba real evitó usar Codex, que estaba al 97 % semanal |
| Conexiones MCP y búsqueda en internet | Funciona en las dos IAs, probado con un servidor de prueba. Tus servidores reales no se han probado |
| Memoria, privacidad y reparto según resultados | Funciona |
| IAs locales | Funcionan, pero son lentas (ver Limitaciones) |
| App de Windows | Funciona: abre, enseña el panel y cierra el motor al salir |
| Vista móvil | Diseñada y probada con pantalla simulada. No se puede abrir desde un teléfono |
| Pruebas automáticas | 21 de 21, en unos 20 segundos |
| Git | Repositorio privado en GitHub, rama `main` |

## Cómo se hace un trabajo

1. **Mensaje.** La IA local de búsqueda señala hasta 8 archivos relacionados, si está disponible.
2. **Plan.** El coordinador (Claude Sonnet por defecto) lee el proyecto sin poder modificarlo. Contesta o propone tareas, cada una con IA, modelo, esfuerzo, subagentes, dependencias, conexiones y motivo.
3. **Segunda opinión.** Si hay más de una tarea, la otra IA repasa el plan y puede corregirlo. Se puede desactivar.
4. **Comprobación.** La plataforma valida el plan: máximo de tareas, dependencias circulares, modelos que no existen y conexiones no activadas.
5. **Tu aprobación.** Antes de aprobar puedes pasar una tarea a otra IA.
6. **Ejecución.** Se trabaja en una rama `aip/…` y en una copia aparte. Las tareas de lectura van de tres en tres como mucho; las que escriben, de una en una, con un commit por tarea.
7. **Revisión cruzada.** La otra IA revisa los cambios. Si encuentra problemas, el autor los corrige una vez y se revisa de nuevo. Si la otra no está disponible, revisa la misma y queda marcado.
8. **Tu decisión.** Integrar, descartar o pedir más por el chat, que continúa sobre ese resultado.

Un trabajo pasa por estos estados: `proposed`, `running`, `paused`, `ready` y, al final, `merged`, `discarded` o `continued` (otro plan ha seguido sobre él).

Si la plataforma se cierra a medias, el trabajo queda en pausa. Al reanudar se repite la tarea que estaba a medias y se conservan las terminadas.

## Quién hace qué

| IA | Uso | Puede modificar archivos |
|---|---|---|
| Claude (`opus`, `sonnet`, `haiku`) | Planificar, decisiones delicadas, interfaz y revisión | Sí, en la copia de trabajo |
| Codex (los modelos que ofrezca tu cuenta) | La mayor parte de la programación | Sí, dentro de su sandbox |
| `qwen3.5:9b` | Tareas de lectura, y contestar cuando no hay cuota | No |
| `qwen3.5:4b` | Mejorar el texto de tus peticiones. Se carga mientras escribes | No |
| `qwen3-embedding:0.6b` | Buscar archivos relacionados | No |

El coordinador decide con estas reglas y con los resultados reales de todos tus proyectos: aprobaciones a la primera, tiempo y tokens de cada IA.

## Topes de uso

- **Por plan:** 80 % por defecto en la ventana corta y en la semanal de cada IA. Se lee de tu cuenta, así que incluye lo que gastas fuera de LinkAIs. Se comprueba antes de cada llamada y cada 45 segundos mientras trabaja.
- **Por proyecto:** tokens por IA en 7 días, sin contar caché. Desactivado por defecto. También se comprueba antes de cada llamada y cada 45 segundos, pero una llamada solo suma sus tokens al terminar, así que puede pasarse.
- **Al llegar al tope:** la tarea que aún no ha empezado pasa a la otra IA. Si el tope llega a mitad de una tarea, o ninguna está disponible, el trabajo se pausa.
- **Si no se puede leer la cuota:** se acepta una lectura de hasta 15 minutos. Si es más antigua, esa IA no se usa.

## Pantallas

- **Conversación:** chat, plan, progreso en directo, cambios e integración.
- **Trabajos:** historial ordenable y resultados de cada IA.
- **Consumo:** cuota de cada plan, topes que se arrastran, gasto por día y en qué se va.
- **Ajustes:** coordinador, topes del proyecto, notas, conexiones, privacidad, memoria, tema y avisos.

Hay además un buscador de acciones (Ctrl+K), tema claro y oscuro, y animaciones que se reducen si Windows lo pide.

## Arquitectura

```
LinkAIs.exe (Rust)  o  navegador
        │  http://localhost:4317
        ▼
Motor en Node (src/server.js)  ──  SQLite (~/.aiplatform/aiplatform.db)
        ├── claude.exe      suscripción de Claude
        ├── codex           suscripción de ChatGPT
        ├── Ollama          IAs locales
        └── git             ramas y copias de trabajo
```

- **Motor:** Node 24 o superior, sin framework. Su única dependencia es Claude Code 2.1.358.
- **Panel:** HTML, CSS y JavaScript sin framework ni compilación. Recibe los cambios en directo por SSE.
- **Ventana:** Rust con `tao`, `wry` y WebView2. Es la carcasa: arranca el motor, que sigue siendo Node.

### Archivos

| Ruta | Qué contiene |
|---|---|
| `src/server.js` | Servidor, API y comprobaciones de origen |
| `src/orchestrator.js` | Planes, ejecución, revisión, pausas e integración |
| `src/prompts.js` | Instrucciones para las IAs y formato de sus respuestas |
| `src/providers/` | Cómo se llama a Claude, a Codex y a Ollama |
| `src/quota.js` | Lectura de cuotas y topes |
| `src/connections.js` | Servidores MCP de Claude, de Codex y del proyecto |
| `src/search.js` | Búsqueda por significado en el código |
| `src/git.js` | Ramas, copias de trabajo e integración |
| `src/db.js`, `src/config.js`, `src/proc.js` | Base de datos, valores por defecto y procesos |
| `public/` | Panel: `app.js` (pantallas), `motion.js` (animaciones), `dom.js`, `icons.js`, `style.css` |
| `app/` | Ventana en Rust y su compilación |
| `test/` | Pruebas con IAs simuladas, sin gastar cuota |

### Datos

En `~/.aiplatform`: la base de datos, las copias de trabajo (`worktrees/`), el registro de la app (`app.log`) y los datos de su ventana (`ventana/`). Las tablas son `projects`, `messages`, `runs`, `tasks`, `usage`, `memory`, `chunks` (índice de búsqueda) y `kv` (topes).

## Seguridad y privacidad

- El servidor solo escucha en este ordenador y rechaza peticiones de otras webs.
- En cada proyecto eliges si Claude y Codex pueden recibir sus archivos y mensajes.
- Las conexiones empiezan apagadas. Solo las recibe la tarea que las nombra en un plan aprobado; quien planifica o revisa no las tiene.
- LinkAIs guarda los nombres de las conexiones, no sus claves. Para Claude, las claves pasan por un archivo temporal que se borra al terminar la tarea.
- Las claves de API de Anthropic y OpenAI del entorno se quitan antes de lanzar las IAs.
- **Claude no tiene sandbox en Windows.** Está limitado a una lista de comandos, pero `npm run`, `npm install` y las pruebas ejecutan código del proyecto sin aislar.
- **Lo que una conexión cambie fuera del proyecto no se deshace** al descartar el trabajo.

## Limitaciones conocidas

1. **Las IAs locales dependen de lo libre que esté el PC.** «Mejorar petición» tardó 14 segundos en frío, 4 precalentando y menos de 2 con el modelo cargado; con el PC compilando llegó a 123. Contestar tardó 41 segundos en esas mismas condiciones.
2. **«Mejorar petición» lo hace un modelo pequeño.** Conviene leer el resultado antes de enviarlo; el mismo botón devuelve tu texto.
3. **Sin una de las dos IAs no hay revisión cruzada.** Revisa la misma que hizo el cambio. El panel lo marca como autorrevisión en la tarea, antes de integrar y en la ventana de cambios, y no cuenta como acierto en los resultados.
4. **En cambios muy grandes,** quien revisa recibe solo los primeros 120.000 caracteres, aunque puede leer los archivos.
5. **Solo se usa en este PC.** Abrirlo desde el móvil exigiría añadir acceso por red con autenticación.
6. **`LinkAIs.exe` no se puede repartir suelto:** necesita estar en esta carpeta, y tener Node, git, Codex y las sesiones iniciadas.
7. **Depende de programas ajenos.** Un cambio en Claude Code o en Codex puede romper la lectura de cuotas o la ejecución. La versión de Claude está fijada; la de Codex es la instalada (0.180.0 al probarlo).
8. **Sin probar:** los avisos de Windows dentro de la app y la pregunta al cerrarla con un trabajo en marcha.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm start` | Arranca el motor para usarlo en el navegador |
| `npm test` | Pasa las pruebas |
| `npm run app:build` | Compila `LinkAIs.exe` (necesita Rust) |
| `npm run claude:login` | Vuelve a iniciar sesión en Claude |

Variables opcionales: `AIP_HOME` (carpeta de datos), `AIP_PORT` (puerto), `AIP_OLLAMA` (dirección de Ollama) y `AIP_LOCAL_DEEP`, `AIP_LOCAL_FAST` y `AIP_LOCAL_EMBED` (modelos locales).
