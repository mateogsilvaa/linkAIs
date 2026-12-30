<div align="center">

<img src="public/icon.svg" width="96" alt="Logo de LinkAIs">

# LinkAIs

**Claude y Codex, en el mismo equipo.**<br>
Una IA escribe, la otra revisa, y tu carpeta no cambia hasta que tú lo dices.

[![Pruebas](https://github.com/mateogsilvaa/linkAIs/actions/workflows/tests.yml/badge.svg)](https://github.com/mateogsilvaa/linkAIs/actions/workflows/tests.yml)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-2bb673)](LICENSE)
![Windows 10 y 11](https://img.shields.io/badge/Windows-10%20%7C%2011-4d7cff)
![Node 24+](https://img.shields.io/badge/Node-24%2B-ec5a34)

[Instalar](#instalar) · [¿Es seguro?](#es-seguro) · [Cómo funciona](#cómo-funciona) · [English](README.md)

<img src="web/img/demo.webp" width="860" alt="Se pide una mejora, se aprueba el plan, Claude y Codex trabajan y se integra el resultado">

<sub>La app real con IAs simuladas, para que la espera sea más corta.</sub>

</div>

## Por qué

Pagas Claude y pagas ChatGPT. Cada una es buena en cosas distintas, cada una se queda sin cuota en un momento distinto y ninguna revisa lo que hace la otra. LinkAIs las pone a trabajar juntas con las suscripciones que ya tienes, sin claves de API.

## Lo mejor

- 🧭 **Tú apruebas el plan.** Cada tarea dice qué IA la hace, con qué modelo y por qué. Desliza una para pasarla a la otra.
- 🔍 **Se revisan entre ellas.** Revisa quien no ha escrito el cambio. Si solo queda una IA disponible, LinkAIs te avisa de que no ha habido revisión cruzada.
- 🧪 **Trabajan en una copia.** Ves cada línea que cambia, y la integras, la descartas o pides más.
- 🔋 **La cuota te dura.** Lee el uso real de los dos planes y para en el tope que pongas. Las tareas pasan a la otra IA o el trabajo se pausa.
- ⚡ **Trabaja en paralelo.** Las investigaciones van a la vez y las tareas grandes se reparten entre subagentes. Si pides algo más a mitad, se suma al trabajo en marcha.
- 👥 **Varias cuentas.** Añade la del trabajo junto a la personal y elige cuál usa cada proyecto.
- 🎙️ **Habla en vez de escribir.** En el ordenador y en el móvil. Tu voz se convierte en texto en tu propio ordenador y no sale de él.
- 📱 **Síguelo desde el móvil.** Tu ordenador es el servidor. Lo que escribas con él apagado se envía cuando vuelve.
- 📁 **Vale cualquier carpeta.** Repositorios de git y carpetas normales, también con archivos pesados.
- 🧠 **Aprende.** Recuerda lo que decides y qué IA acierta en cada tipo de tarea.
- 💻 **IAs locales, si quieres.** Abre [LM Studio](https://lmstudio.ai) u [Ollama](https://ollama.com) y LinkAIs encuentra tus modelos. Habla con ellos gratis, o pídeles un contexto en Markdown que leerán Claude y Codex. También buscan en tu código y ordenan lo que pides.

<table>
<tr>
<td width="50%"><img src="web/img/plan-claro.webp" alt="Un plan que espera el visto bueno"><br><b>Aprueba el plan</b></td>
<td width="50%"><img src="web/img/cambios-claro.webp" alt="Las líneas cambiadas de un trabajo terminado"><br><b>Mira cada cambio</b></td>
</tr>
<tr>
<td><img src="web/img/consumo-claro.webp" alt="Cuota que queda en Claude y Codex"><br><b>Mira cuánto te queda de cada plan</b></td>
<td><img src="web/img/equipo-oscuro.webp" alt="Cinco tareas repartidas entre Claude y Codex, en modo oscuro"><br><b>Sigue el trabajo, en claro o en oscuro</b></td>
</tr>
</table>

## Instalar

Necesitas Windows 10 u 11, [Node 24 o superior](https://nodejs.org), [git](https://git-scm.com) y [Codex CLI](https://github.com/openai/codex) con tu sesión iniciada.

```powershell
git clone https://github.com/mateogsilvaa/linkAIs.git
cd linkAIs
npm install
npm run claude:login
npm start
```

Abre **http://localhost:4317**. Un tutorial corto te enseña el resto.

<details>
<summary><b>Usarla como app de Windows, con su propia ventana</b></summary>
<br>

Instala [Rust](https://rustup.rs) y ejecuta:

```powershell
npm run app:build
```

Deja `LinkAIs.exe` en la carpeta del proyecto, y ahí tiene que quedarse. Sin Visual Studio también necesitas estos dos, una sola vez:

```powershell
rustup target add x86_64-pc-windows-gnullvm
winget install MartinStorsjo.LLVM-MinGW.UCRT
```

</details>

<details>
<summary><b>Conectar LM Studio u Ollama</b></summary>
<br>

Con Ollama no hay que hacer nada: si está abierto, LinkAIs lo usa. Con LM Studio:

1. Descarga un modelo. Con 16 GB de memoria va bien uno de 4 a 6 GB.
2. Abre la pestaña **Developer** y activa **Start server**.
3. En LinkAIs, pulsa **IA local**. Tus modelos aparecen solos y puedes elegir cuál hace cada cosa.

Para hablar con la IA local, pulsa el logo junto a la caja de texto y elige **IA local** o **Preparar contexto**.

</details>

<details>
<summary><b>Hablar en vez de escribir</b></summary>
<br>

Pulsa el micrófono en tu ordenador y acepta la descarga, una sola vez: 199 MB. Es [whisper.cpp](https://github.com/ggml-org/whisper.cpp) con su modelo pequeño, desde sus páginas oficiales, y LinkAIs comprueba los dos archivos antes de usarlos. Desde ese momento el micrófono funciona también en el móvil. Siempre ves el texto antes de enviarlo.

</details>

<details>
<summary><b>Conectar el móvil</b></summary>
<br>

1. Instala [Tailscale](https://tailscale.com/download) en el ordenador y en el móvil, con la misma cuenta. Es gratis para uso personal.
2. En LinkAIs, abre **Ajustes → Móvil → Conectar el móvil** y actívalo.
3. Escanea el código. Vale una vez, durante 10 minutos.
4. Añade LinkAIs a la pantalla de inicio cuando te lo proponga.

La dirección no cambia nunca. Con el ordenador apagado puedes leer las últimas conversaciones y escribir: los mensajes esperan en el móvil y se envían, una sola vez, cuando LinkAIs vuelve a estar abierto. Para aprobar e integrar, el ordenador tiene que estar encendido.

</details>

## ¿Es seguro?

Dejar que unas IAs toquen tu código merece una respuesta clara.

| | |
|---|---|
| **Qué ejecutas** | El código de este repositorio. La ventana la puedes compilar tú. La descarga de la web lleva el mismo código, ya compilado y con Node. No está firmada, así que Windows o tu antivirus pueden avisarte. |
| **Dependencias** | Una: el paquete oficial [`@anthropic-ai/claude-code`](https://www.npmjs.com/package/@anthropic-ai/claude-code). Si activas el dictado, descarga también whisper.cpp de GitHub y su modelo de Hugging Face. |
| **Tus contraseñas** | No se piden nunca. Inicias sesión en los programas oficiales de Claude y Codex, y LinkAIs los ejecuta. |
| **Quién recibe tu código** | Anthropic y OpenAI, igual que al usar Claude o Codex directamente. Eliges cuál puede ver cada proyecto. Las IAs locales y el dictado no envían nada fuera. |
| **Telemetría** | Ninguna en LinkAIs. No hay cuenta ni servidor de LinkAIs. |
| **Red** | Solo escucha en tu ordenador y rechaza peticiones de otras webs. El acceso desde el móvil está apagado hasta que lo activas. Aun así va por tu red privada de Tailscale, y solo entran los móviles que vinculas. |
| **Tus archivos** | Las IAs editan una copia aparte. Tu carpeta cambia cuando integras. |
| **Qué deja en tu PC** | Esta carpeta y `.aiplatform`, en tu carpeta de usuario. Solo arranca con Windows si lo activas. |

**El riesgo que sí existe:** en Windows, Claude no tiene sandbox. Solo puede usar una lista corta de comandos, pero las pruebas y los scripts del proyecto sí se ejecutan en tu PC. Usa LinkAIs con proyectos en los que confíes. Si activas una conexión MCP, lo que cambie fuera del proyecto no se deshace al descartar un trabajo.

**Para desinstalarla,** desactiva en LinkAIs el acceso desde el móvil y el arranque automático, si los usabas. Ciérrala y borra esta carpeta y `.aiplatform`. Con ella se borran también tu historial y lo que no hayas integrado.

Hay más en [SECURITY.md](SECURITY.md), en inglés.

## Cómo funciona

```mermaid
flowchart LR
  A[Lo pides] --> B[Una IA propone un plan]
  B --> C[La otra da su opinión]
  C --> D{Lo apruebas}
  D --> E[Escriben en una copia]
  E --> F[Revisa la otra IA]
  F -->|problemas| E
  F --> G{Lo integras}
  G --> H[Tu carpeta]
```

El motor es Node con SQLite. La interfaz es JavaScript sin compilar. La ventana es un programa pequeño en Rust. Los detalles están en [la guía de arquitectura](docs/arquitectura.md).

## Colaborar

Las ideas, los avisos de fallos y los cambios son bienvenidos. Empieza por [CONTRIBUTING.md](CONTRIBUTING.md). Las pruebas usan IAs simuladas y no gastan cuota:

```powershell
npm test
```

## Licencia

[MIT](LICENSE). La tipografía Archivo usa la [OFL](public/archivo-LICENSE.txt). LinkAIs no tiene relación con Anthropic ni con OpenAI.
