Haz «Apuntes», un programa de Node sin dependencias que convierte una carpeta de apuntes en Markdown en una web estática bonita, con buscador. Textos en español. Módulos ES; el código, en `src/`.

Markdown, en `src/markdown.js`: `aHTML(texto)` devuelve `{ html, titulos: [{ nivel, texto, id }] }`.
- Admite títulos `#` a `######` con `id` (minúsculas, sin tildes, guiones; si se repite, `-2`, `-3`), párrafos, **negrita**, *cursiva*, `código`, bloques ``` con lenguaje (`<pre><code class="language-js">`), listas con viñetas y numeradas con anidamiento, citas, tablas con alineación, enlaces, imágenes, tareas `- [ ]` y `- [x]`, y líneas `---`.
- El HTML que venga en el texto se escapa. Los enlaces `javascript:` no funcionan. Dentro del código no se interpreta nada.

Cabecera, en `src/cabecera.js`: `leer(texto)` devuelve `{ datos, cuerpo }` a partir de un bloque inicial entre `---` con `clave: valor`. `etiquetas: [a, b]` es una lista, `borrador: true` es un booleano y `fecha: 2026-03-01` se queda como texto. Sin cabecera, `datos` es `{}`.

Buscador, en `src/buscar.js`, que sirve en Node y en el navegador: `indexar(paginas)`, con `{ url, titulo, texto }`, devuelve un índice que se puede pasar por JSON; `buscar(indice, consulta, limite = 10)` devuelve `[{ url, titulo, fragmento }]`. No distingue mayúsculas ni tildes, exige todas las palabras, acepta el principio de una palabra y pone antes lo que aparece en el título.

Canales, en `src/canales.js`: `rss({ titulo, url, paginas })` y `mapa({ url, paginas })`, con `paginas` como `[{ url, titulo, fecha, resumen }]`. Devuelven RSS 2.0 y sitemap válidos, con todo escapado, direcciones absolutas y lo más nuevo primero en el RSS.

Generador, en `src/generar.js`: `generar({ entrada, salida, titulo, url })` devuelve `{ paginas, avisos }`.
- Cada `a/b.md` sale en `a/b.html`. Copia las imágenes y los demás archivos. Cambia los enlaces entre apuntes de `.md` a `.html`, también con `#ancla`, y avisa de los que no llevan a ninguna parte, con archivo y línea. Los borradores no salen.
- Crea una portada con los apuntes por carpeta y fecha, una página por etiqueta en `etiquetas/`, `indice.json` para el buscador, `rss.xml` y `sitemap.xml`. Nunca escribe fuera de `salida` ni toca `entrada`, y se niega a generar si `salida` contiene a `entrada`.

Aspecto: plantilla y estilos propios, cómodos para leer, en claro y oscuro, en un móvil de 375 px y en el ordenador. Menú de carpetas, índice del apunte con los títulos, buscador que se abre con «/» y se maneja con el teclado, botón de copiar en los bloques de código y anterior y siguiente. Las páginas funcionan en subcarpetas y sin conexión.

Programa, en `bin/apuntes.js`: `node bin/apuntes.js <entrada> <salida> [--titulo T] [--url U] [--servir] [--puerto N]`. Con `--servir` abre un servidor local y vuelve a generar y a recargar la página cuando cambia un apunte. Errores claros, con código de salida distinto de 0. `--ayuda` explica todo.

Además: pruebas en `test/` que pasen con `npm test`; una carpeta `ejemplo/` con 8 apuntes creíbles en 3 carpetas, que usen todo lo anterior; y `docs/guia.md`, corta, para quien no programa.
