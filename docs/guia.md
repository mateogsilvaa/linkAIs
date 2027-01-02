# Guía de LinkAIs

Todo lo que no cabe en el [README](../README.es.md). [In English](guide.md).

- [La terminal](#la-terminal)
- [Conectar el móvil](#conectar-el-móvil)
- [Avisos](#avisos)
- [Que trabajen sin preguntarte](#que-trabajen-sin-preguntarte)
- [Añadir otra cuenta de la misma IA](#añadir-otra-cuenta-de-la-misma-ia)
- [Conectar tus herramientas (MCP)](#conectar-tus-herramientas-mcp)
- [Conectar LM Studio u Ollama](#conectar-lm-studio-u-ollama)
- [Hablar en vez de escribir](#hablar-en-vez-de-escribir)
- [Si un trabajo no se puede integrar](#si-un-trabajo-no-se-puede-integrar)
- [Usarla como app de Windows, con su propia ventana](#usarla-como-app-de-windows-con-su-propia-ventana)
- [Todo lo que hace](#todo-lo-que-hace)

## La terminal

Escribe `linkais` en la carpeta de tu proyecto. `linkais "añade cupones"` la abre y pide eso.

- Los planes, los cambios y la integración se eligen con las flechas y Enter. No hay que recordar nada.
- `/` enseña las órdenes que valen en ese momento. `/cambios todo` enseña cada línea, `/decir` escribe a los agentes que están trabajando y `/objetivo` les da un objetivo.
- Alt+Enter añade un renglón, Esc corta la respuesta y Ctrl+C dos veces sale. Si las IAs están trabajando, siguen.
- También vale en tuberías: `echo "/cuota" | linkais`.

## Conectar el móvil

1. Instala [Tailscale](https://tailscale.com/download) en el ordenador y en el móvil, con la misma cuenta. Es gratis para uso personal.
2. En LinkAIs, abre **Ajustes → Móvil → Conectar el móvil** y actívalo.
3. Escanea el código. Vale una vez, durante 10 minutos.
4. Añade LinkAIs a la pantalla de inicio cuando te lo proponga.

La dirección no cambia nunca. Con el ordenador apagado puedes leer las últimas conversaciones y escribir: los mensajes esperan en el móvil y se envían, una sola vez, cuando LinkAIs vuelve a estar abierto. Para aprobar e integrar, el ordenador tiene que estar encendido.

## Avisos

LinkAIs te avisa cuando hace falta tu visto bueno, cuando un trabajo termina y cuando algo se atasca. Si ya estás mirando ese proyecto, no dice nada.

- **En el ordenador** son avisos normales del sistema y llegan aunque la ventana esté cerrada. Se quitan en **Ajustes → Avisos**.
- **En el móvil**, abre la app instalada y actívalos en **Ajustes → Avisos**. En el iPhone solo funcionan con LinkAIs en la pantalla de inicio.

Los del móvil pasan por el servicio de avisos de Apple o de Google, como en cualquier app. Se cifran en tu ordenador para ese móvil, así que ninguno puede leerlos.

## Que trabajen sin preguntarte

Pulsa el logo que hay junto a la caja de texto.

- **Aprobar todo solo.** Los planes empiezan solos y los trabajos se integran en tu carpeta cuando pasan la revisión. Si la revisión ve problemas, te esperan. También pueden usar los conectores activados en el proyecto, y lo que cambien fuera no se deshace.
- **No parar hasta el objetivo.** Escribe qué quieres y cómo se sabrá que está conseguido. Las IAs trabajan por vueltas, siempre en una copia. Paran cuando las dos lo dan por conseguido, al llegar a los topes que pusiste en **Consumo**, tras dos vueltas sin cambios o si necesitan algo de ti. La barra de encima de la caja de texto dice la vuelta y te deja parar.

Un objetivo puede gastar mucha cuota: mira antes tus topes. Si cierras LinkAIs, se queda en pausa hasta que pulses **Seguir**.

## Añadir otra cuenta de la misma IA

1. Abre **Qué puedes hacer → Varias cuentas**, elige la IA y ponle un nombre a la cuenta.
2. Inicia sesión en la ventana del programa oficial. Si el navegador entra solo en tu cuenta de siempre, cámbiala ahí antes.
3. En **Ajustes**, elige qué cuenta usa cada proyecto.

LinkAIs nunca pasa un proyecto de una cuenta a otra por su cuenta.

## Conectar tus herramientas (MCP)

Lo que ya usas en Claude Code o en Codex aparece en **Ajustes → Conexiones**. Actívalo en cada proyecto.

Si es nuevo, pulsa **Añadir conector** y pega lo que te dé el servicio: una dirección `https://`, un comando como `npx -y …` o un bloque JSON. LinkAIs lo guarda en Claude Code. Los que piden entrar con tu cuenta en una web puede que no funcionen; busca si ofrecen una clave.

El plan te dice qué tarea usará cada conector antes de que lo apruebes.

## Conectar LM Studio u Ollama

Con Ollama no hay que hacer nada: si está abierto, LinkAIs lo usa. Con LM Studio:

1. Descarga un modelo. Con 16 GB de memoria va bien uno de 4 a 6 GB.
2. Abre la pestaña **Developer** y activa **Start server**.
3. En LinkAIs, pulsa **IA local**. Tus modelos aparecen solos y puedes elegir cuál hace cada cosa.

Para hablar con la IA local, pulsa el logo junto a la caja de texto y elige **IA local** o **Preparar contexto**.

## Hablar en vez de escribir

De momento, solo con el ordenador en Windows. Pulsa el micrófono en tu ordenador y acepta la descarga, una sola vez: 199 MB. Es [whisper.cpp](https://github.com/ggml-org/whisper.cpp) con su modelo pequeño, desde sus páginas oficiales, y LinkAIs comprueba los dos archivos antes de usarlos. Desde ese momento el micrófono funciona también en el móvil. Siempre ves el texto antes de enviarlo.

## Si un trabajo no se puede integrar

No se pierde nada: tu carpeta sigue como estaba y el trabajo dice qué ha pasado.

- **Has cambiado las mismas líneas.** Pulsa **Que lo junten las IAs**. Unen las dos versiones en la copia y tú lo revisas antes de integrar.
- **Windows no deja leer un archivo.** Puede pasar con los que crea el sandbox de Codex. Pulsa **Arreglar permisos** y acepta el aviso de Windows. Solo los archivos afectados recuperan sus permisos normales.
- **Tienes tu propia versión de un archivo que git no conocía.** Cámbiale el nombre o muévela, y vuelve a integrar.

## Usarla como app de Windows, con su propia ventana

Instala [Rust](https://rustup.rs) y ejecuta:

```powershell
npm run app:build
```

Deja `LinkAIs.exe` en la carpeta del proyecto, y ahí tiene que quedarse. Sin Visual Studio también necesitas estos dos, una sola vez:

```powershell
rustup target add x86_64-pc-windows-gnullvm
winget install MartinStorsjo.LLVM-MinGW.UCRT
```

## Todo lo que hace

- **Tú apruebas el plan.** Cada tarea dice qué IA la hace, con qué modelo y por qué. Desliza una para pasarla a la otra.
- **Se revisan entre ellas.** Lo delicado y el resultado final los revisa quien no los ha escrito. Si solo queda una IA disponible, LinkAIs te avisa de que no ha habido revisión cruzada.
- **Trabajan en una copia.** Ves cada línea que cambia, y la integras, la descartas o pides más.
- **La cuota te dura.** Lee el uso real de los dos planes, da más trabajo a la IA con más margen y para en el tope que pongas. Las tareas pasan a la otra IA o el trabajo se pausa.
- **Trabajan de verdad.** Ejecutan pruebas y programas y consultan el historial de git, como en Claude Code y Codex.
- **Equipo cuando compensa.** Lo normal es que una IA programe y la otra revise. Si el trabajo es grande y se puede separar, o si lo pides, se reparte entre varias.
- **Un equipo a la vez.** Hasta cinco agentes de Claude y Codex escriben al mismo tiempo, cada uno en su copia, y LinkAIs junta lo que hacen. Si pides algo más a mitad, se suma.
- **Se hablan por un tablón.** Antes de empezar discuten el reparto. Mientras trabajan se preguntan, se avisan y, si no están de acuerdo, proponen otra solución hasta cerrar un acuerdo. Ninguna acaba sin contestar. Tú lo ves y puedes escribir: les llega enseguida.
- **Gastan menos.** Un plano del proyecto evita que cada una lo explore entero, las conversaciones largas se resumen, las pruebas las ejecuta LinkAIs sin gastar cuota y la IA local hace lo pequeño.
- **Dales un objetivo y vete.** Planifican, trabajan, comprueban qué falta y vuelven a empezar hasta conseguirlo, llegar a tu tope de cuota o necesitarte. Tu carpeta te espera.
- **Sin aprobaciones, si quieres.** En cada proyecto: los planes empiezan solos y lo que pasa la revisión se integra. Viene apagado.
- **Varias cuentas de la misma IA.** La personal y la del trabajo, de Claude y de Codex. Eliges cuál usa cada proyecto.
- **Tus conectores.** Los servidores MCP que tienes en Claude Code y Codex ya aparecen. Si es nuevo, pega su dirección o su comando.
- **Integrar sin sustos.** Si un trabajo choca con tus cambios, LinkAIs te dice por qué, y un botón pide a las IAs que junten las dos versiones. También puedes escribir «intégralo» en el chat.
- **Te enseña cómo.** Una pantalla ilustrada reúne todo lo que puede hacer LinkAIs, lo que ya tienes conectado y el botón para lo demás.
- **Una mascota.** A las 5 horas de uso sale un huevo, y de él una de siete criaturas. Le pones nombre y va por la pantalla a lo suyo.
- **Adjunta archivos.** Fotos, documentos, datos o un ZIP, desde el ordenador o el móvil. Elige, suelta o pega. Todas las IAs del trabajo pueden abrirlos.
- **Habla en vez de escribir.** En el ordenador y en el móvil. Tu voz se convierte en texto en tu propio ordenador y no sale de él.
- **Síguelo desde el móvil.** Tu ordenador es el servidor. Lo que escribas con él apagado se envía cuando vuelve.
- **Vale cualquier carpeta.** Repositorios de git y carpetas normales, también con archivos pesados.
- **Aprende.** Recuerda lo que decides y qué IA acierta en cada tipo de tarea.
- **IAs locales, si quieres.** Abre [LM Studio](https://lmstudio.ai) u [Ollama](https://ollama.com) y LinkAIs encuentra tus modelos. Habla con ellos gratis, o pídeles un contexto en Markdown que leerán Claude y Codex. Claude y Codex les pasan las cosas pequeñas mientras trabajan, como resumir un registro largo, para no gastar cuota. También buscan en tu código y ordenan lo que pides.
