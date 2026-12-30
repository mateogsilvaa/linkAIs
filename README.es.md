<p align="center"><img src="public/icon.svg" width="88" alt=""></p>
<h1 align="center">LinkAIs</h1>
<p align="center">Claude y Codex en el mismo equipo. Tú apruebas el plan y el resultado.</p>
<p align="center"><a href="README.md">English</a> · <b>Español</b></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="web/img/equipo-oscuro.webp">
  <img src="web/img/equipo-claro.webp" alt="Un trabajo en marcha con cinco tareas repartidas entre Claude y Codex">
</picture>

LinkAIs es una app de Windows que reparte proyectos grandes entre Claude y Codex con las suscripciones que ya tienes. Una escribe, la otra revisa, y tu carpeta no cambia hasta que tú lo dices.

## Instalar

```powershell
git clone https://github.com/mateogsilvaa/linkAIs.git
cd linkAIs
npm install
npm start
```

Abre http://localhost:4317. Para tener la app con ventana propia, mira [Desarrollo](#desarrollo).

## Abrir

Doble clic en `LinkAIs.exe`. Es una ventana propia escrita en Rust que arranca el motor y lo cierra al salir. Si las IAs están trabajando, pregunta antes de cerrarse; lo que estaba en marcha queda en pausa y se puede reanudar.

También funciona en el navegador, con `Abrir plataforma.cmd` o `npm start` y http://localhost:4317.

Requisitos: Node 24 o superior, git, Codex con la sesión iniciada y Claude con la sesión iniciada (`npm run claude:login` si caduca).

## Cómo trabaja

1. Escribes lo que quieres en el chat del proyecto.
2. Una IA (Claude por defecto) lee el proyecto y propone tareas. Para cada una decide IA, modelo, esfuerzo y si usa subagentes. Si hay varias tareas, la otra IA da una segunda opinión.
3. Nada se modifica hasta que apruebas el plan.
4. Trabajan en una rama y una copia aparte, en `~/.aiplatform/worktrees`. Las tareas de lectura van en paralelo y las que escriben, de una en una.
5. La otra IA revisa cada cambio. Si ve problemas, el autor los corrige una vez y se vuelve a revisar. Si la otra IA no está disponible, revisa la misma que lo hizo y el panel te avisa de que no hay revisión cruzada.
6. Ves los cambios y decides: integrar, descartar o pedir más por el chat, que continúa sobre ese resultado.

## Proyectos con git y sin git

- **Repositorio git:** trabaja en una rama aparte y al integrar hace un merge en la tuya.
- **Carpeta normal:** no hace falta git ni se crea nada dentro. LinkAIs guarda el historial en `~/.aiplatform/local`. Si la carpeta pesa mucho, los archivos grandes o binarios no se copian; las IAs saben cuáles son y pueden leerlos en tu carpeta, pero no cambiarlos. `.env`, claves y `node_modules` no se copian nunca.

Al integrar, un archivo tuyo que no se copió nunca se sobrescribe: LinkAIs avisa y deja todo como estaba.

## Cómo decide el reparto

- **Resultados reales.** De cada tarea terminada se guarda si la otra IA la aprobó a la primera, cuánto tardó y cuántos tokens gastó. Quien coordina lo ve al planificar, y tú en Trabajos.
- **Memoria del proyecto.** Las decisiones que tomas en la conversación se apuntan y las reciben las dos IAs en cada tarea. Se ven, se añaden y se borran en Ajustes.
- **Tú mandas.** Puedes pasar una tarea a la otra IA antes de aprobar el plan.

## Conexiones

En Ajustes aparecen los servidores MCP que ya tienes en Claude (`~/.claude.json`), en Codex (`codex mcp list`) y en el `.mcp.json` del proyecto. Todos empiezan apagados. Al activar uno:

- lo pueden usar las dos IAs, aunque solo estuviera en una;
- cada tarea del plan dice qué conexiones usa, y ninguna IA las recibe hasta que apruebas. Quien planifica y quien revisa no las tienen;
- pueden cambiar datos fuera del proyecto, y eso no se deshace al descartar un trabajo.

La plataforma solo guarda los nombres. Las claves siguen en los archivos de cada programa y no llegan al panel. La búsqueda en internet se activa aparte.

## Topes

En Consumo eliges si ver la cuota como «Me queda» o «He gastado», y el botón de al lado la vuelve a leer al momento.

- **Por plan** (pestaña Consumo, arrastrando la marca): porcentaje de uso total a partir del cual no se usa esa IA. Se lee de tu cuenta, así que cuenta también lo que gastas fuera. Se vuelve a mirar cada 45 s y corta la tarea en marcha.
- **Por proyecto** (pestaña Ajustes): tokens por IA en los últimos 7 días, sin contar caché. Se comprueba antes de cada llamada, así que la que esté en marcha puede pasarse.

Si una IA llega a su tope, sus tareas pasan a la otra. Si llegan las dos, el trabajo se pausa y lo reanudas cuando quieras.

## Seguridad

- El servidor solo escucha en este ordenador y rechaza peticiones de otras webs.
- Codex escribe dentro de su sandbox. Claude no tiene sandbox en Windows: solo puede editar en la copia de trabajo y ejecutar una lista corta de comandos (`src/providers/claude.js`), además de los que Claude Code considera de solo lectura. Ojo: `npm run` y las pruebas ejecutan código del proyecto sin aislar.
- En cada proyecto eliges qué IAs pueden recibir sus archivos y mensajes (Ajustes, Privacidad).
- No se cargan servidores MCP que no hayas activado ni se usan claves de API del entorno.
- Se usan los programas oficiales de Claude y Codex con tu sesión, no se automatiza ninguna web.
- Es para uso personal: no compartas el panel ni tus sesiones con otras personas.

## IAs locales

Funcionan con [Ollama](https://ollama.com) en tu ordenador: no gastan cuota ni envían nada fuera. Si está abierto, se conectan solas.

| Papel | Modelo | Para qué |
|---|---|---|
| Analizar | `qwen3.5:9b` | Tareas de lectura y respuestas cuando Claude y Codex están en su tope |
| Redactar | `qwen3.5:4b` | Mejorar lo que escribes antes de enviarlo |
| Buscar | `qwen3-embedding:0.6b` | Encontrar los archivos relacionados con tu petición |

No modifican archivos. Si falta un modelo, `ollama pull <modelo>`. Para usar otros: `AIP_LOCAL_DEEP`, `AIP_LOCAL_FAST` y `AIP_LOCAL_EMBED`.

## Desarrollo

`npm run app:build` compila la ventana (`app/`) y deja `LinkAIs.exe` en esta carpeta, de donde no se debe mover: para tenerlo en el escritorio, crea un acceso directo. Hace falta Rust y, sin Visual Studio, `rustup target add x86_64-pc-windows-gnullvm` y LLVM-MinGW (`winget install MartinStorsjo.LLVM-MinGW.UCRT`).

`npm test` usa IAs simuladas y no gasta cuota. `AIP_HOME` y `AIP_PORT` cambian la carpeta de datos y el puerto.

La tipografía del panel es Archivo (licencia OFL, en `public/archivo-LICENSE.txt`).

Cómo está hecho por dentro: [docs/arquitectura.md](docs/arquitectura.md). Para colaborar: [CONTRIBUTING.md](CONTRIBUTING.md).

## Licencia

[MIT](LICENSE). LinkAIs no tiene relación con Anthropic ni con OpenAI.
