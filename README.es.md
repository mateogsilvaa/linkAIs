<div align="center">

<img src="public/icon.svg" width="96" alt="Logo de LinkAIs">

# LinkAIs

**Claude y Codex, en el mismo equipo.**<br>
Se reparten el trabajo, escriben a la vez y se revisan. Tu carpeta no cambia hasta que tú lo dices.

[![Pruebas](https://github.com/mateogsilvaa/linkAIs/actions/workflows/tests.yml/badge.svg)](https://github.com/mateogsilvaa/linkAIs/actions/workflows/tests.yml)
[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-2bb673)](LICENSE)
![Mac · Linux](https://img.shields.io/badge/Mac%20%C2%B7%20Linux-terminal%20%2B%20web-4d7cff)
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
- 🔍 **Se revisan entre ellas.** Lo delicado y el resultado final los revisa quien no los ha escrito. Si solo queda una IA disponible, LinkAIs te avisa de que no ha habido revisión cruzada.
- 🧪 **Trabajan en una copia.** Ves cada línea que cambia, y la integras, la descartas o pides más.
- 🔋 **La cuota te dura.** Lee el uso real de los dos planes, da más trabajo a la IA con más margen y para en el tope que pongas. Las tareas pasan a la otra IA o el trabajo se pausa.
- 🛠️ **Trabajan de verdad.** Ejecutan pruebas y programas y consultan el historial de git, como en Claude Code y Codex.
- ⚡ **Un equipo a la vez.** Hasta cinco agentes de Claude y Codex escriben al mismo tiempo, cada uno en su copia, y LinkAIs junta lo que hacen. Si pides algo más a mitad, se suma.
- 📌 **Se hablan por un tablón.** Antes de empezar discuten el reparto. Mientras trabajan se avisan de lo que afecta a las demás, y tú lo ves y puedes escribir.
- 🪙 **Gastan menos.** Un plano del proyecto evita que cada una lo explore entero, las conversaciones largas se resumen, las pruebas las ejecuta LinkAIs sin gastar cuota y la IA local hace lo pequeño.
- 🎯 **Dales un objetivo y vete.** Planifican, trabajan, comprueban qué falta y vuelven a empezar hasta conseguirlo, llegar a tu tope de cuota o necesitarte. Tu carpeta te espera.
- ✅ **Sin aprobaciones, si quieres.** En cada proyecto: los planes empiezan solos y lo que pasa la revisión se integra. Viene apagado.
- 👥 **Varias cuentas de la misma IA.** La personal y la del trabajo, de Claude y de Codex. Eliges cuál usa cada proyecto.
- 🔌 **Tus conectores.** Los servidores MCP que tienes en Claude Code y Codex ya aparecen. Si es nuevo, pega su dirección o su comando.
- 🔀 **Integrar sin sustos.** Si un trabajo choca con tus cambios, LinkAIs te dice por qué, y un botón pide a las IAs que junten las dos versiones. También puedes escribir «intégralo» en el chat.
- 👋 **Te enseña cómo.** Una pantalla ilustrada reúne todo lo que puede hacer LinkAIs, lo que ya tienes conectado y el botón para lo demás.
- 🐣 **Una mascota.** A las 5 horas de uso sale un huevo, y de él una de siete criaturas. Le pones nombre y va por la pantalla a lo suyo.
- 📎 **Adjunta archivos.** Fotos, documentos, datos o un ZIP, desde el ordenador o el móvil. Elige, suelta o pega. Todas las IAs del trabajo pueden abrirlos.
- 🎙️ **Habla en vez de escribir.** En el ordenador y en el móvil. Tu voz se convierte en texto en tu propio ordenador y no sale de él.
- 📱 **Síguelo desde el móvil.** Tu ordenador es el servidor. Lo que escribas con él apagado se envía cuando vuelve.
- 📁 **Vale cualquier carpeta.** Repositorios de git y carpetas normales, también con archivos pesados.
- 🧠 **Aprende.** Recuerda lo que decides y qué IA acierta en cada tipo de tarea.
- 💻 **IAs locales, si quieres.** Abre [LM Studio](https://lmstudio.ai) u [Ollama](https://ollama.com) y LinkAIs encuentra tus modelos. Habla con ellos gratis, o pídeles un contexto en Markdown que leerán Claude y Codex. Claude y Codex les pasan las cosas pequeñas mientras trabajan, como resumir un registro largo, para no gastar cuota. También buscan en tu código y ordenan lo que pides.

<table>
<tr>
<td width="50%"><img src="web/img/plan-claro.webp" alt="Un plan que espera el visto bueno"><br><b>Aprueba el plan</b></td>
<td width="50%"><img src="web/img/cambios-claro.webp" alt="Las líneas cambiadas de un trabajo terminado"><br><b>Mira cada cambio</b></td>
</tr>
<tr>
<td><img src="web/img/consumo-claro.webp" alt="Cuota que queda en Claude y Codex"><br><b>Mira cuánto te queda de cada plan</b></td>
<td><img src="web/img/equipo-oscuro.webp" alt="Tres agentes de Claude y Codex trabajando a la vez, en modo oscuro"><br><b>Sigue al equipo, en claro o en oscuro</b></td>
</tr>
<tr>
<td colspan="2"><img src="web/img/tablon-claro.webp" alt="El tablón, con mensajes de Claude 1, Codex 1 y Codex 2 sobre las funciones que comparten"><br><b>Lee lo que se dicen en el tablón, y escríbeles</b></td>
</tr>
<tr>
<td colspan="2"><img src="web/img/guia-claro.webp" alt="Una tarjeta ilustrada para cada cosa que puede hacer LinkAIs"><br><b>Mira todo lo que puede hacer</b></td>
</tr>
</table>

## Instalar

**Windows** (PowerShell):

```powershell
irm https://mateogsilvaa.github.io/linkAIs/instalar.ps1 | iex
```

**Mac y Linux** (Terminal):

```sh
curl -fsSL https://mateogsilvaa.github.io/linkAIs/instalar.sh | sh
```

Necesitas además [git](https://git-scm.com), [Claude Code](https://claude.com/claude-code) y [Codex CLI](https://github.com/openai/codex) con tu sesión iniciada. No pide permisos de administrador. En Mac y Linux se abre como app en tu navegador.

### En la terminal

Escribe `linkais` en la carpeta de tu proyecto. Pides las cosas, apruebas el plan, ves trabajar a las IAs y su tablón, revisas los cambios e integras. `/ayuda` enseña todas las órdenes. Es el mismo motor: lo que hagas ahí se ve en la app y en el móvil.

### Desde el código

Necesitas [Node 24 o superior](https://nodejs.org).

```powershell
git clone https://github.com/mateogsilvaa/linkAIs.git
cd linkAIs
npm install
npm run claude:login
npm start
```

Abre **http://localhost:4317**. Un tutorial corto te enseña el resto, y **Qué puedes hacer**, en el lateral, está siempre a mano.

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
<summary><b>Añadir otra cuenta de la misma IA</b></summary>
<br>

1. Abre **Qué puedes hacer → Varias cuentas**, elige la IA y ponle un nombre a la cuenta.
2. Inicia sesión en la ventana del programa oficial. Si el navegador entra solo en tu cuenta de siempre, cámbiala ahí antes.
3. En **Ajustes**, elige qué cuenta usa cada proyecto.

LinkAIs nunca pasa un proyecto de una cuenta a otra por su cuenta.

</details>

<details>
<summary><b>Conectar tus herramientas (MCP)</b></summary>
<br>

Lo que ya usas en Claude Code o en Codex aparece en **Ajustes → Conexiones**. Actívalo en cada proyecto.

Si es nuevo, pulsa **Añadir conector** y pega lo que te dé el servicio: una dirección `https://`, un comando como `npx -y …` o un bloque JSON. LinkAIs lo guarda en Claude Code. Los que piden entrar con tu cuenta en una web puede que no funcionen; busca si ofrecen una clave.

El plan te dice qué tarea usará cada conector antes de que lo apruebes.

</details>

<details>
<summary><b>Que trabajen sin preguntarte</b></summary>
<br>

Pulsa el logo que hay junto a la caja de texto.

- **Aprobar todo solo.** Los planes empiezan solos y los trabajos se integran en tu carpeta cuando pasan la revisión. Si la revisión ve problemas, te esperan. También pueden usar los conectores activados en el proyecto, y lo que cambien fuera no se deshace.
- **No parar hasta el objetivo.** Escribe qué quieres y cómo se sabrá que está conseguido. Las IAs trabajan por vueltas, siempre en una copia. Paran cuando las dos lo dan por conseguido, al llegar a los topes que pusiste en **Consumo**, tras dos vueltas sin cambios o si necesitan algo de ti. La barra de encima de la caja de texto dice la vuelta y te deja parar.

Un objetivo puede gastar mucha cuota: mira antes tus topes. Si cierras LinkAIs, se queda en pausa hasta que pulses **Seguir**.

</details>

<details>
<summary><b>Si un trabajo no se puede integrar</b></summary>
<br>

No se pierde nada: tu carpeta sigue como estaba y el trabajo dice qué ha pasado.

- **Has cambiado las mismas líneas.** Pulsa **Que lo junten las IAs**. Unen las dos versiones en la copia y tú lo revisas antes de integrar.
- **Windows no deja leer un archivo.** Puede pasar con los que crea el sandbox de Codex. Pulsa **Arreglar permisos** y acepta el aviso de Windows. Solo los archivos afectados recuperan sus permisos normales.
- **Tienes tu propia versión de un archivo que git no conocía.** Cámbiale el nombre o muévela, y vuelve a integrar.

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
| **Qué ejecutas** | El código de este repositorio. La ventana la puedes compilar tú. La descarga de la web lleva el mismo código, ya compilado y con Node. El instalador no está firmado, así que Windows o tu antivirus pueden avisarte. |
| **Dependencias** | Una: el paquete oficial [`@anthropic-ai/claude-code`](https://www.npmjs.com/package/@anthropic-ai/claude-code). Si activas el dictado, descarga también whisper.cpp de GitHub y su modelo de Hugging Face. |
| **Tus contraseñas** | No se piden nunca. Inicias sesión en los programas oficiales de Claude y Codex, y LinkAIs los ejecuta. |
| **Quién recibe tu código** | Anthropic y OpenAI, igual que al usar Claude o Codex directamente. Eliges cuál puede ver cada proyecto. Las IAs locales y el dictado no envían nada fuera. |
| **Telemetría** | Ninguna en LinkAIs. No hay cuenta ni servidor de LinkAIs. |
| **Red** | Solo escucha en tu ordenador y rechaza peticiones de otras webs. El acceso desde el móvil está apagado hasta que lo activas. Aun así va por tu red privada de Tailscale, y solo entran los móviles que vinculas. |
| **Tus archivos** | Las IAs editan una copia aparte. Tu carpeta cambia cuando integras. |
| **Qué deja en tu PC** | Esta carpeta y `.aiplatform`, en tu carpeta de usuario. Solo arranca con Windows si lo activas. |

**El riesgo que sí existe:** en Windows, Claude no tiene sandbox. Ejecuta programas en tu PC con el modo automático de Claude Code, que corta lo que considera peligroso pero puede equivocarse. En los ajustes de cada proyecto puedes limitarlo a una lista corta de comandos; las pruebas y los scripts se seguirían ejecutando. Usa LinkAIs con proyectos en los que confíes. Si activas una conexión MCP, lo que cambie fuera del proyecto no se deshace al descartar un trabajo.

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
