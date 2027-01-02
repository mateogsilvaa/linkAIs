<div align="center">

<a href="https://mateogsilvaa.github.io/linkAIs/">
<picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/img/hero-dark.webp">
<img src="docs/img/hero-light.webp" width="880" alt="LinkAIs. Claude y Codex, en el mismo equipo">
</picture>
</a>

<br>

[![Tests](https://img.shields.io/github/actions/workflow/status/mateogsilvaa/linkAIs/tests.yml?branch=main&style=flat-square&label=tests)](https://github.com/mateogsilvaa/linkAIs/actions/workflows/tests.yml)
[![Licencia](https://img.shields.io/badge/licencia-MIT-4d7cff?style=flat-square)](LICENSE)
![Sistemas](https://img.shields.io/badge/Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-4d7cff?style=flat-square)

**[Web](https://mateogsilvaa.github.io/linkAIs/)** · **[Guía](docs/guia.md)** · **[Seguridad](#seguridad)** · **[Colaborar](CONTRIBUTING.md)** · **[English](README.md)**

</div>

LinkAIs convierte las suscripciones de Claude y ChatGPT que ya pagas en un solo equipo. Pide lo que quieras: una programa y la otra revisa. Si es grande, acuerdan un reparto y trabajan a la vez. Tu carpeta no cambia hasta que tú lo dices.

## Instalar

```powershell
irm https://mateogsilvaa.github.io/linkAIs/instalar.ps1 | iex            # Windows
```
```sh
curl -fsSL https://mateogsilvaa.github.io/linkAIs/instalar.sh | sh       # macOS y Linux
```

Sin permisos de administrador y sin claves de API. Necesitas [git](https://git-scm.com), [Claude Code](https://claude.com/claude-code) y [Codex CLI](https://github.com/openai/codex) con tu sesión iniciada (`claude auth login` y `codex login`).

## Míralo trabajar

<div align="center">
<img src="web/img/demo.webp" width="880" alt="Se pide una función, se aprueba el plan, Claude y Codex trabajan y se integra el resultado">
<br><sub>La app de verdad, con IAs simuladas para acortar las esperas.</sub>
</div>

## Por qué LinkAIs

| A mano | Con LinkAIs |
|---|---|
| Dos ventanas, y tú copiando de una a otra | Una petición. Una programa y la otra revisa; si es grande, se la reparten y se hablan por un tablón |
| Una IA escribe y se corrige a sí misma | Revisa la que no lo ha escrito |
| Dos agentes se pisan los archivos | Cada uno tiene su copia, y LinkAIs junta el resultado |
| La cuota se acaba a la mitad | El trabajo pasa al plan con más margen y para en tu tope |
| Te quedas esperando delante | Te llega un aviso cuando te necesita o ha terminado |

## Lo mejor

<table>
<tr>
<td width="50%" valign="top"><img src="web/img/plan-claro.webp" alt="Un plan que espera el visto bueno"><h3>Tú apruebas el plan</h3>Cada tarea dice quién la hace, con qué modelo y por qué. Si no te convence, pásala a la otra IA.</td>
<td width="50%" valign="top"><img src="web/img/tablon-claro.webp" alt="El tablón, con mensajes entre Claude 1, Codex 1 y Codex 2"><h3>Se hablan entre ellas</h3>Discuten el reparto, se preguntan mientras trabajan y, si no están de acuerdo, buscan una solución. Puedes leerlo y participar.</td>
</tr>
<tr>
<td valign="top"><img src="web/img/cambios-claro.webp" alt="Las líneas cambiadas de un trabajo terminado"><h3>Tú decides qué entra</h3>Trabajan en una copia. Ves cada línea que cambia y la integras, la descartas o pides más.</td>
<td valign="top"><img src="web/img/consumo-claro.webp" alt="Cuota que queda en Claude y Codex"><h3>La cuota te dura</h3>Lee el uso real de los dos planes y respeta tu tope. Las IAs locales hacen lo pequeño gratis, y las salidas largas se recortan antes de que las lea una IA.</td>
</tr>
</table>

**Y además:** objetivos que persiguen hasta conseguirlos · tus conectores MCP · varias cuentas · fotos y archivos · dictado que no sale de tu ordenador · cualquier carpeta, con o sin git. [Todo lo que hace](docs/guia.md#todo-lo-que-hace).

**¿Es mejor que una IA sola?** Más rápido, no. Lo que ganas es una segunda opinión. En nuestra prueba más grande, una vuelta de cada:

| | Codex solo | LinkAIs: uno programa, otro revisa |
|---|---|---|
| Tiempo | **9,3 min** | 16,6 min |
| Tokens nuevos | **36.608** | 89.551 |
| Pruebas ocultas | 33 de 34 | **34 de 34** |
| ¿Publica tus archivos `.env` y `.git`? | Sí | **No** |

Para algo pequeño y rápido, una IA sola va mejor. [Cómo lo medimos](docs/benchmark.md), en inglés.

## También en la terminal

Escribe `linkais` en tu proyecto. Es el mismo motor: lo que hagas ahí se ve en la app y en el móvil.

<div align="center"><img src="docs/img/terminal.webp" width="760" alt="LinkAIs en la terminal, con tres agentes trabajando a la vez"></div>

## Y en el móvil

Tu ordenador hace de servidor y el móvil se conecta a él, cifrado, por tu propia red de Tailscale. Sigue el trabajo, apruébalo y recibe un aviso cuando te necesite. Lo que escribas con el ordenador apagado se envía cuando vuelve. [Conectar el móvil](docs/guia.md#conectar-el-móvil).

## Los inquilinos

A las cinco horas juntos aparece un huevo. De él sale una de estas siete, y se queda a vivir.

<div align="center"><img src="docs/img/pets.png" width="760" alt="Siete criaturas hechas con las dos gotas del logo"></div>

## Cómo funciona

```mermaid
flowchart LR
  A[Lo pides] --> B[Una IA propone un plan]
  B --> D{Lo apruebas}
  B -->|si es grande| C[Discuten el reparto]
  C --> D
  D --> E[Programan en una copia]
  E --> F[Revisa la otra IA]
  F -->|problemas| E
  F --> G{Lo integras}
  G --> H[Tu carpeta]
```

El motor es Node y SQLite, y la interfaz es JavaScript sin compilar. Una sola dependencia. Los detalles están en [la guía de arquitectura](docs/arquitectura.md).

## Seguridad

Dejar que unas IAs toquen tu código merece una respuesta clara.

| | |
|---|---|
| **Qué ejecutas** | El código de este repositorio. La ventana la puedes compilar tú. La descarga de la web lleva el mismo código, ya compilado y con Node. La línea de instalar solo trae este código y Node, firmado por su fundación. El instalador `.exe` no está firmado, así que Windows o tu antivirus pueden pararlo. |
| **Dependencias** | La app instalada usa el Claude Code y el Codex que ya tienes. Desde el código, una: el paquete oficial [`@anthropic-ai/claude-code`](https://www.npmjs.com/package/@anthropic-ai/claude-code). Si activas el dictado, descarga también whisper.cpp de GitHub y su modelo de Hugging Face. |
| **Tus contraseñas** | No se piden nunca. Inicias sesión en los programas oficiales de Claude y Codex, y LinkAIs los ejecuta. |
| **Quién recibe tu código** | Anthropic y OpenAI, igual que al usar Claude o Codex directamente. Eliges cuál puede ver cada proyecto. Las IAs locales y el dictado no envían nada fuera. |
| **Telemetría** | Ninguna en LinkAIs. No hay cuenta ni servidor de LinkAIs. |
| **Red** | Solo escucha en tu ordenador y rechaza peticiones de otras webs. El acceso desde el móvil está apagado hasta que lo activas. Aun así va por tu red privada de Tailscale, y solo entran los móviles que vinculas. Si activas los avisos del móvil, pasan por Apple o Google cifrados, y solo los lee tu móvil. |
| **Tus archivos** | Las IAs editan una copia aparte. Tu carpeta cambia cuando integras. |
| **Qué deja en tu PC** | La carpeta de la app y `.aiplatform`, en tu carpeta de usuario. El instalador añade también la orden `linkais`, un acceso directo y, en Windows, una entrada en Aplicaciones instaladas. Solo arranca con Windows si lo activas. |

<details>
<summary><b>El riesgo que sí existe, y cómo desinstalar</b></summary>
<br>

**El riesgo que sí existe:** en Windows, Claude no tiene sandbox. Ejecuta programas en tu PC con el modo automático de Claude Code, que corta lo que considera peligroso pero puede equivocarse. En los ajustes de cada proyecto puedes limitarlo a una lista corta de comandos; las pruebas y los scripts se seguirían ejecutando. Usa LinkAIs con proyectos en los que confíes. Si activas una conexión MCP, lo que cambie fuera del proyecto no se deshace al descartar un trabajo.

**Para desinstalarla,** desactiva en LinkAIs el acceso desde el móvil y el arranque automático, si los usabas. Ciérrala. En Windows, desinstálala desde **Configuración → Aplicaciones**. En Mac y Linux, escribe `curl -fsSL https://mateogsilvaa.github.io/linkAIs/instalar.sh | sh -s -- --quitar`. Si usaste el ZIP o el código, borra esa carpeta. Después borra `.aiplatform`, en tu carpeta de usuario: con ella se van también tu historial y lo que no hayas integrado.

Hay más en [SECURITY.md](SECURITY.md) y en el [modelo de amenazas](docs/threat-model.md), en inglés.

</details>

## Desde el código

```sh
git clone https://github.com/mateogsilvaa/linkAIs.git && cd linkAIs
npm install && npm start        # http://localhost:4317
npm test                        # IAs simuladas, sin gastar cuota
```

Necesitas [Node 24+](https://nodejs.org). Las ideas, los fallos y los cambios son bienvenidos, en español o en inglés: empieza por [CONTRIBUTING.md](CONTRIBUTING.md). En inglés están también las [decisiones de diseño](docs/decisions.md) y la [compatibilidad](docs/compatibility.md): versiones probadas y qué pasa si un programa cambia.

---

<div align="center">

Si LinkAIs te ahorra una tarde, una ⭐ ayuda a que otros la encuentren.

<sub>[MIT](LICENSE) · Tipografía Archivo con licencia [OFL](public/archivo-LICENSE.txt) · Sin relación con Anthropic ni OpenAI</sub>

</div>
