// node web/build.mjs — junta el movimiento, los iconos y el DOM del panel en lib.js.
// La web no usa módulos para que también funcione al abrir index.html con doble clic.
import fs from 'node:fs';
const read = (f) => fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
export const lib = `// Generado con «node web/build.mjs» a partir de public/. No lo edites aquí.\n${['motion.js', 'icons.js', 'dom.js'].map((f) => read(f).replace(/^import .*\n/gm, '').replace(/^export /gm, '')).join('\n')}`;
if (process.argv[1]?.endsWith('build.mjs')) fs.writeFileSync(new URL('lib.js', import.meta.url), lib);
