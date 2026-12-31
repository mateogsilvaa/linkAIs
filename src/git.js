import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';

const exec = promisify(execFile);
// Carpetas sin git propio: su historial vive en la carpeta de datos de LinkAIs y en ellas no se crea nada.
const apart = new Map();
export const useApart = (dir, gitdir) => apart.set(dir, gitdir);
export const git = (cwd, ...args) => call(cwd, args);
// Tus ajustes de git no deben cambiar lo que LinkAIs lee: colores, prefijos de los cambios o nombres con tildes escritos en clave.
const PLAIN = ['core.quotepath=off', 'color.ui=false', 'diff.noprefix=false', 'diff.mnemonicPrefix=false'].flatMap((x) => ['-c', x]);
const ENV = { LANGUAGE: 'en', GIT_TERMINAL_PROMPT: '0' }; // los avisos se reconocen en inglés, y nadie puede contestar a una pregunta
// En las copias de trabajo no se firma ni se ejecuta ningún gancho del proyecto: no están preparados para ellas y las pararían.
const QUIET = ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false'];
async function call(cwd, args, input, onOut) {
  try {
    const at = apart.get(cwd);
    const job = exec('git', [...PLAIN, ...(at ? ['--git-dir', at, '--work-tree', cwd] : []), ...args], { cwd, env: { ...process.env, ...ENV }, windowsHide: true, maxBuffer: 50e6 });
    if (input !== undefined) { job.child.stdin.on('error', () => {}); job.child.stdin.end(input); }
    if (onOut) job.child.stdout.on('data', onOut);
    const { stdout } = await job;
    return stdout.replace(/\s+$/, '');
  } catch (e) {
    if (e.code === 'ENOENT') throw new Error(fs.existsSync(cwd) ? 'No encuentro git en este ordenador. Instálalo desde git-scm.com y vuelve a abrir LinkAIs.' : `La carpeta ya no existe: ${cwd}`);
    throw new Error(`git ${args.find((a, i) => !a.startsWith('-') && args[i - 1] !== '-c')}: ${(e.stderr || e.stdout || e.message).trim()}`);
  }
}

/** Las líneas cambiadas. Si son una barbaridad, valen las primeras: peor es no poder ver nada. */
export async function patch(cwd, from) {
  try { return (await exec('git', [...PLAIN, 'diff', '--no-ext-diff', from, 'HEAD'], { cwd, windowsHide: true, maxBuffer: 30e6, env: { ...process.env, ...ENV } })).stdout.trimEnd(); } catch (e) {
    if (e.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return e.stdout;
    throw new Error(`git diff: ${(e.stderr || e.message).trim()}`);
  }
}

/** Cuánto cambia cada archivo, estén o no sus líneas en `patch`. */
export async function counts(cwd, from) {
  const out = [], parts = (await git(cwd, 'diff', '--numstat', '-z', from, 'HEAD')).split('\0');
  for (let i = 0; i < parts.length; i++) {
    const m = parts[i].match(/^(\d+|-)\t(\d+|-)\t([^]*)$/);
    if (!m) continue;
    // Si ha cambiado de nombre, el viejo y el nuevo van aparte.
    out.push({ name: m[3] || parts[i += 2], add: Number(m[1]) || 0, del: Number(m[2]) || 0 });
  }
  return out;
}

export async function isRepoRoot(dir) {
  try { return path.relative(fs.realpathSync.native(await git(dir, 'rev-parse', '--show-toplevel')), fs.realpathSync.native(dir)) === ''; } catch { return false; }
}

const hasCommit = (dir) => git(dir, 'rev-parse', 'HEAD').then(() => true, () => false);

/** Deja la carpeta lista. Si tiene archivos pero no un repositorio con commits, usa `gitdir` y devuelve qué no se ha copiado. `onStep({ phase, done, total })` cuenta cómo va. */
export async function prepareRepo(dir, gitdir, onStep) {
  fs.mkdirSync(dir, { recursive: true });
  const own = await isRepoRoot(dir);
  if (own ? !(await hasCommit(dir)) : fs.readdirSync(dir).length) return createApart(dir, gitdir, onStep);
  if (!own) {
    await git(dir, 'init', '-b', 'main');
    fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules/\n.env\n.env.*\n.venv/\n__pycache__/\ndist/\n');
    await git(dir, 'add', '.gitignore');
    await git(dir, ...(await author(dir)), 'commit', '-m', 'Inicio del proyecto');
  }
  return null;
}

const NEVER = 'node_modules/\n.venv/\nvenv/\n__pycache__/\n.env\n.env.*\n*.pem\n*.key\n';
const TEXT = /\.(m?[jt]sx?|cjs|json|py|ipynb|rb|go|rs|java|kt|swift|c|h|cc|hpp|cpp|cs|php|sql|vue|svelte|astro|html?|s?css|less|md|txt|csv|toml|ya?ml|xml|ini|cfg|sh|ps1|bat|cmd|lua|dart|r|tex|gradle|glsl|wgsl)$/i;
const TEXT_MAX = 2e6;
const BUDGET = 400e6;

async function createApart(dir, gitdir, onStep) {
  // Un intento anterior a medias no debe dejar restos.
  fs.rmSync(gitdir, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(gitdir), { recursive: true });
  try {
    await git(path.dirname(gitdir), 'init', '--bare', '-b', 'main', gitdir);
    for (const [k, v] of Object.entries({ 'core.bare': 'false', 'core.autocrlf': 'false', 'core.longpaths': 'true', 'core.compression': '1', 'commit.gpgsign': 'false', 'user.name': 'LinkAIs', 'user.email': 'linkais@localhost' })) await git(gitdir, 'config', k, v);
    fs.writeFileSync(path.join(gitdir, 'info', 'exclude'), NEVER);
    useApart(dir, gitdir);
    await snapshot(dir, onStep);
    return left(dir);
  } catch (e) {
    apart.delete(dir);
    fs.rmSync(gitdir, { recursive: true, force: true });
    throw e;
  }
}

/** Lo que hay en la carpeta y no se ha copiado: `{ count, bytes, dirs }`. */
export function left(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(apart.get(dir), 'linkais.json'), 'utf8')).left; } catch { return null; }
}

/**
 * Guarda el estado actual de una carpeta sin git, con lo que hayas cambiado tú. No hace nada en las demás.
 * Entra todo el texto y, de lo demás, los archivos más pequeños hasta un total razonable: cada trabajo usa una copia.
 */
export async function snapshot(dir, onStep = () => {}) {
  const gitdir = apart.get(dir);
  if (!gitdir) return;
  const file = path.join(gitdir, 'linkais.json');
  const first = !fs.existsSync(file);
  onStep({ phase: 'scan' });
  const found = (await git(dir, 'ls-files', '-o', '--exclude-standard', '-z')).split('\0').filter(Boolean).flatMap((f) => {
    // Los repositorios que haya dentro salen como carpeta: no se copian.
    if (f.endsWith('/')) return [{ f, size: 0, skip: true }];
    try { return [{ f, size: fs.lstatSync(path.join(dir, f)).size, skip: fs.lstatSync(path.join(dir, f)).isSymbolicLink() }]; } catch { return []; }
  });
  const text = (x) => TEXT.test(x.f) && x.size <= TEXT_MAX;
  let max;
  if (first) {
    let room = BUDGET - found.filter(text).reduce((a, x) => a + x.size, 0);
    if (room < 0) throw new Error('Esa carpeta tiene demasiado contenido para trabajar con ella entera. Añade la subcarpeta del proyecto que quieras cambiar.');
    max = 0;
    for (const x of found.filter((y) => !y.skip && !text(y)).sort((a, b) => a.size - b.size)) { room -= x.size; if (room < 0 || x.size > 20e6) break; max = x.size; }
  } else max = JSON.parse(fs.readFileSync(file, 'utf8')).max;
  const take = found.filter((x) => !x.skip && (text(x) || x.size <= max));
  const taken = new Set(take);
  const rest = found.filter((x) => !taken.has(x));
  const tolerate = (e) => { if (!/permission denied|unable to index|failed to open|open\(/i.test(e.message)) throw e; };
  await git(dir, 'add', '-u', '--ignore-errors').catch(tolerate);
  // git avisa de cada archivo que guarda; el avance mezcla archivos y tamaño, porque uno grande tarda más.
  const bytes = take.reduce((a, x) => a + x.size, 0) || 1, size = new Map(take.map((x) => [x.f, x.size]));
  let done = 0, sum = 0, tail = '', told = 0;
  const count = (out) => {
    const lines = (tail + out).split('\n'); tail = lines.pop();
    for (const l of lines) { const f = l.match(/^add '(.*)'\r?$/)?.[1]; if (f !== undefined) { done++; sum += size.get(f) ?? 0; } }
    if (Date.now() - told > 120) { told = Date.now(); onStep({ phase: 'copy', done, total: take.length, part: (done / take.length + sum / bytes) / 2 }); }
  };
  if (take.length) onStep({ phase: 'copy', done: 0, total: take.length, part: 0 });
  if (take.length) await call(dir, ['--literal-pathspecs', 'add', '--verbose', '--ignore-errors', '--pathspec-from-file=-', '--pathspec-file-nul'], take.map((x) => x.f).join('\0'), count).catch(tolerate);
  onStep({ phase: 'save' });
  if (first || (await git(dir, 'diff', '--cached', '--name-only'))) await git(dir, 'commit', '--allow-empty', '--no-verify', '-q', '-m', first ? 'Estado inicial' : 'Cambios tuyos');
  const heavy = rest.filter((x) => !x.skip && x.size <= HEAVY_MAX);
  fs.writeFileSync(file, JSON.stringify({ max, heavy: heavy.map((x) => [x.f, x.size]), left: summary(rest.filter((x) => x.skip || x.size > HEAVY_MAX)) }));
}
// Git en Windows no guarda bien archivos de más de 4 GB, y a partir de 2 ya no compensa copiarlos.
const HEAVY_MAX = 2e9;
function summary(list) {
  const dirs = {};
  for (const x of list) { const d = path.posix.dirname(x.f.replace(/\/$/, '')).split('/').slice(0, 3).join('/'); dirs[d] = (dirs[d] ?? 0) + 1; }
  return { count: list.length, big: list.filter((x) => !x.skip).length, bytes: list.reduce((a, x) => a + x.size, 0), dirs: Object.entries(dirs).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([d]) => d) };
}

/*
 * Archivos pesados de una carpeta sin git. No entran en su historial, pero cada copia de trabajo los lleva.
 * La copia recuerda cómo eran; si una IA cambia uno, ese sí se guarda en el commit de su tarea.
 */
const stat = (f) => { try { const s = fs.lstatSync(f); return s.isFile() ? [s.size, s.mtimeMs] : null; } catch { return null; } };
const same = (a, b) => !!a && !!b && a[0] === b[0] && Math.abs(a[1] - b[1]) < 2;
const listed = async (wt) => { try { return path.join(await git(wt, 'rev-parse', '--absolute-git-dir'), 'pesados.json'); } catch { return ''; } };
const readHeavy = async (wt) => { try { return JSON.parse(fs.readFileSync(await listed(wt), 'utf8')); } catch { return null; } };
const quoted = (f) => `"/${f.replace(/[\\*?[\]]/g, '\\$&').replace(/["\\]/g, '\\$&')}"`;

/** Con `near`, los toma de esa otra copia del mismo trabajo. Si no caben otra vez, los comparte con ella; con tu carpeta, nunca. */
async function bring(repo, wt, onStep, near) {
  const gitdir = apart.get(repo);
  if (!gitdir) return;
  const there = near && await readHeavy(near);
  if (near && !Object.keys(there?.files ?? {}).length) { if (there) fs.writeFileSync(await listed(wt), JSON.stringify(there)); return; }
  const { heavy = [], left: out } = JSON.parse(fs.readFileSync(path.join(gitdir, 'linkais.json'), 'utf8'));
  const total = heavy.reduce((a, [, n]) => a + n, 0), disk = await fs.promises.statfs(wt);
  const room = disk.bavail * disk.bsize - total > 10e9, fits = !!near || room;
  const files = {};
  if (fits && heavy.length) {
    // Fuera de git en esta copia, también si es una IA quien lo ejecuta. Y su contenido no se compara línea a línea.
    const skip = path.join(path.dirname(await listed(wt)), 'pesados-excluidos');
    fs.writeFileSync(skip, heavy.map(([f]) => `/${f.replace(/[\\*?[\]]/g, '\\$&').replace(/ $/, '\\ ')}`).join('\n'));
    fs.writeFileSync(path.join(gitdir, 'info', 'attributes'), heavy.map(([f]) => `${quoted(f)} -diff`).join('\n'));
    await git(repo, 'config', 'extensions.worktreeConfig', 'true');
    await git(wt, 'config', '--worktree', 'core.excludesFile', skip.replaceAll('\\', '/'));
    let done = 0, sum = 0, told = 0;
    const queue = [...heavy];
    onStep({ phase: 'heavy', done, total: heavy.length, part: 0 });
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let x; (x = queue.shift());) {
        files[x[0]] = near ? await linkHeavy(near, wt, x[0], there.files[x[0]], room) : await copyHeavy(repo, wt, x[0]);
        done++; sum += x[1];
        if (Date.now() - told > 120) { told = Date.now(); onStep({ phase: 'heavy', done, total: heavy.length, part: sum / (total || 1) }); }
      }
    }));
  }
  const missing = Object.keys(files).filter((f) => !files[f]).map((f) => ({ f, size: 0 }));
  const left = !fits && heavy.length ? summary([...heavy.map(([f, size]) => ({ f, size }))]) : missing.length ? summary(missing) : out;
  fs.writeFileSync(await listed(wt), JSON.stringify({ files: Object.fromEntries(Object.entries(files).filter(([, v]) => v)), left, noRoom: !fits && heavy.length > 0 }));
}
/** Copia un archivo y devuelve cómo es el original y cómo queda la copia; `null` si no se puede leer. */
async function copyHeavy(repo, wt, f) {
  const from = path.join(repo, f), to = path.join(wt, f), was = stat(from);
  if (!was) return null;
  try {
    await fs.promises.mkdir(path.dirname(to), { recursive: true });
    await fs.promises.copyFile(from, to);
    return { from: was, to: stat(to) };
  } catch (e) { if (['EACCES', 'EPERM', 'EBUSY', 'ENOENT'].includes(e.code)) return null; throw e; }
}
async function linkHeavy(near, wt, f, was, room) {
  if (!was) return null;
  const from = path.join(near, f), to = path.join(wt, f);
  // Si el trabajo ya lo había cambiado, git acaba de ponerlo aquí.
  if (!stat(to)) {
    try {
      await fs.promises.mkdir(path.dirname(to), { recursive: true });
      // Compartido, lo que una IA escriba encima lo verían las demás. Donde el disco sabe, la copia no ocupa hasta que cambia.
      const copy = () => fs.promises.copyFile(from, to, fs.constants.COPYFILE_FICLONE);
      await (room ? copy() : fs.promises.link(from, to).catch(copy));
    } catch (e) { if (['EACCES', 'EPERM', 'EBUSY', 'ENOENT'].includes(e.code)) return null; throw e; }
  }
  return { from: was.from, to: stat(to) };
}
const pathspec = (dir, args, files) => call(dir, ['--literal-pathspecs', ...args, '--pathspec-from-file=-', '--pathspec-file-nul'], files.join('\0'));

/** Lo que a una copia le falta y si lleva archivos pesados. `null` en los repositorios normales. */
export async function extras(repo, wt) {
  if (!apart.get(repo)) return null;
  const h = await readHeavy(wt);
  return h ? { ...h.left, heavy: Object.keys(h.files).length, noRoom: h.noRoom } : { ...left(repo), heavy: 0 };
}

export async function addWorktree(repo, dir, branch, onStep = () => {}) {
  await snapshot(repo, onStep);
  const base = await git(repo, 'branch', '--show-current');
  if (!base) throw new Error('El proyecto no está en ninguna rama (detached HEAD).');
  const sha = await git(repo, 'rev-parse', 'HEAD');
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  onStep({ phase: 'tree' });
  // La rama lleva el número y la hora del trabajo: si ya está, es de un intento que se quedó a medias. Una carpeta de otra rama no se borra: se aparta.
  if (fs.existsSync(dir) && await (fs.existsSync(path.join(dir, '.git')) ? git(dir, 'symbolic-ref', '--short', 'HEAD').catch(() => '') : '') !== branch) {
    const aside = `${dir}-antes-${Date.now()}`;
    try { fs.renameSync(dir, aside); } catch (e) { throw new Error(`No he podido preparar la copia de trabajo: hay otra en ${dir} y no se deja apartar. ${e.message}`); }
    await git(repo, 'worktree', 'repair', aside).catch(() => {});
    await git(repo, 'worktree', 'prune');
  }
  if (fs.existsSync(dir) || await git(repo, 'rev-parse', '-q', '--verify', `refs/heads/${branch}`).then(() => true, () => false)) await removeWorktree(repo, { worktree: dir, branch }, { force: true }).catch(() => {});
  try { await git(repo, ...QUIET, 'worktree', 'add', '-b', branch, dir, sha); await bring(repo, dir, onStep); } catch (e) {
    await removeWorktree(repo, { worktree: dir, branch }, { force: true }).catch(() => {});
    throw new Error(`No he podido preparar la copia de trabajo. ${e.message}`);
  }
  return { base, sha };
}

/** Una copia más para que otra IA escriba a la vez. Sale de lo que ya lleva hecho el trabajo. */
export async function addSlot(repo, dir, branch, sha, near) {
  if (!fs.existsSync(path.join(dir, '.git'))) {
    await git(repo, 'worktree', 'prune');
    await git(repo, ...QUIET, 'worktree', 'add', '-B', branch, dir, sha);
    try { await bring(repo, dir, () => {}, near); } catch (e) { await removeWorktree(repo, { worktree: dir, branch }, { force: true }).catch(() => {}); throw new Error(`No he podido preparar otra copia de trabajo. ${e.message}`); }
  }
  await unlock(dir);
  await git(dir, 'merge', '--abort').catch(() => {});
  await git(dir, 'reset', '--hard', sha);
  await resetWorktree(dir, repo);
}
/** Lleva lo hecho en una copia al trabajo común. Si choca, lo deja marcado en la copia de quien lo hizo y devuelve los archivos. */
export async function fold(main, slot, branch, title, from) {
  const half = await marked(slot, from, 'HEAD');
  if (half.length) return half;
  const sha = await git(main, 'rev-parse', 'HEAD');
  try {
    await git(slot, ...(await author(slot)), ...QUIET, 'merge', '--no-ff', '--no-verify', '-m', 'Trae lo de las demás IAs', sha);
  } catch (e) {
    const files = (await git(slot, 'diff', '--name-only', '--diff-filter=U', '-z')).split('\0').filter(Boolean);
    if (!files.length) { await git(slot, 'merge', '--abort').catch(() => {}); throw e; }
    return files;
  }
  await unlock(main);
  await git(main, 'reset', '--hard');
  await git(main, ...(await author(main)), ...QUIET, 'merge', '--no-ff', '--no-verify', '-m', `Junta: ${title}`, branch);
  return [];
}

/** El cambio, sin lo que no hace falta leer para juzgarlo: bloqueos, datos y archivos enormes van solo contados. */
export async function reviewDiff(wt, from, max = 70_000) {
  const stat = await git(wt, 'diff', '--stat=160', from, 'HEAD');
  const parts = (await patch(wt, from)).split(/^(?=diff --git )/m).filter(Boolean);
  const dull = /^diff --git .*(lock\.(json|yaml)|\.lock|\.min\.\w+|\.(svg|csv|geojson|map|snap))$/m, out = [], cut = [];
  for (const p of parts) {
    const name = p.match(/^diff --git a\/(.+?) b\//)?.[1] ?? '', each = dull.test(p.split('\n')[0]) ? 0 : /\.json$/.test(name) ? 2000 : 14_000;
    const body = p.slice(0, Math.min(each, max));
    if (body.length < p.length) cut.push(name);
    max -= body.length; if (body) out.push(body);
  }
  return `${stat}\n\n${out.join('\n')}${cut.length ? `\n[Recortados; ábrelos si hace falta: ${cut.join(', ')}]` : ''}`;
}

/** Sin nombre y correo git no guarda nada: en un ordenador nuevo firma LinkAIs. */
const author = async (dir) => ((await git(dir, 'config', 'user.email').catch(() => '')) ? [] : ['-c', 'user.name=LinkAIs', '-c', 'user.email=linkais@localhost']);

/** Un repositorio que una IA haya creado dentro de la copia. Git guardaría solo una referencia y sus archivos se perderían: entran como los demás. */
const flat = (p) => p.normalize('NFC').toLowerCase(), real = (p) => flat(fs.realpathSync.native(p)), store = async (dir) => real(await git(dir, 'rev-parse', '--path-format=absolute', '--git-common-dir'));
/** Devuelve lo que no debe entrar: accesos a carpetas de fuera, que pueden ser repositorios tuyos, y otras copias de este mismo proyecto. De esas no se toca nada. */
async function flatten(wt) {
  const out = new Set(), root = real(wt);
  for (let n = 0; n < 5; n++) {
    const inner = (await git(wt, 'ls-files', '-o', '--exclude-standard', '-z')).split('\0').filter((f) => f.endsWith('/') && !out.has(f) && fs.existsSync(path.join(wt, f, '.git')));
    if (!inner.length) break;
    for (const f of inner) {
      const at = path.join(wt, f), dot = path.join(at, '.git');
      // Sin pasar por ningún acceso directo: si su sitio de verdad es otro, no es de esta copia.
      const mine = real(at) === path.join(root, flat(f)).replace(/[\\/]+$/, '') && !fs.lstatSync(dot).isSymbolicLink();
      const twin = mine && fs.lstatSync(dot).isFile() && await store(at).then(async (x) => x === await store(wt), () => false);
      if (!mine || twin) out.add(f); else fs.rmSync(dot, { recursive: true, force: true, maxRetries: 3 });
    }
  }
  return [...out];
}

export async function commitAll(wt, message) {
  const not = await flatten(wt);
  const h = await readHeavy(wt);
  const changed = h ? Object.keys(h.files).filter((f) => { const now = stat(path.join(wt, f)); return now && !same(now, h.files[f].to); }) : [];
  if (changed.length) await pathspec(wt, ['add', '-f'], changed);
  await git(wt, 'add', '-A', ...(not.length ? ['--', '.', ...not.map((f) => `:(exclude,literal)${f.slice(0, -1)}`)] : []));
  // Una unión a medias se cierra aunque el resultado sea igual que antes: si no, git olvidaría que se hizo.
  const joining = await git(wt, 'rev-parse', '-q', '--verify', 'MERGE_HEAD').then(() => true, () => false);
  if (!joining && !(await git(wt, 'diff', '--cached', '--name-only'))) return null;
  await git(wt, ...(await author(wt)), ...QUIET, 'commit', '--no-verify', '-m', message);
  return git(wt, 'rev-parse', 'HEAD');
}

/** Tras un cierre brusco git puede dejar su cerrojo puesto. En una copia de trabajo no lo usa nadie más. */
export const unlock = async (wt) => fs.rmSync(path.join(await git(wt, 'rev-parse', '--absolute-git-dir'), 'index.lock'), { force: true });

// Solo se usa en copias creadas por la plataforma: descarta lo que dejó a medias un intento interrumpido.
export async function resetWorktree(wt, repo) {
  await git(wt, 'reset', '--hard');
  await git(wt, 'clean', '-fd');
  const h = await readHeavy(wt);
  if (!h) return;
  const off = Object.keys(h.files).filter((f) => !same(stat(path.join(wt, f)), h.files[f].to));
  if (!off.length) return;
  const saved = new Set((await git(wt, 'ls-files', '-z')).split('\0'));
  // Antes se quita: si el disco obligó a compartirlo con otra copia, copiar encima cambiaría también la suya.
  for (const f of off) if (!saved.has(f)) fs.rmSync(path.join(wt, f), { force: true });
  for (const f of off) if (!saved.has(f)) h.files[f] = (await copyHeavy(repo, wt, f)) ?? h.files[f];
  fs.writeFileSync(await listed(wt), JSON.stringify(h));
}

const move = (a, b) => {
  fs.mkdirSync(path.dirname(b), { recursive: true });
  try { fs.renameSync(a, b); } catch (e) { if (e.code !== 'EXDEV') throw e; fs.copyFileSync(a, b); fs.rmSync(a); }
};

/** Se sabe qué ha pasado: `kind` dice cómo se arregla desde la pantalla. */
const trouble = (kind, message) => Object.assign(new Error(message), { kind });
const some = (list, n = 3) => list.slice(0, n).map((f) => `«${f}»`).join(', ') + (list.length > n ? ` y ${list.length - n} más` : '');
const unreadable = (e) => ['EPERM', 'EACCES'].includes(e.code);

/** Archivos y carpetas del proyecto que Windows no deja leer: suelen ser de la cuenta aislada con la que trabaja Codex. */
export async function locked(dir, max = 200) {
  const found = [], queue = [''];
  while (queue.length && found.length < max) {
    await Promise.all(queue.splice(0, 16).map(async (at) => {
      const full = path.join(dir, at);
      try {
        for (const e of await fs.promises.readdir(full, { withFileTypes: true })) {
          const f = path.join(at, e.name);
          if (e.isDirectory() && !['.git', 'node_modules'].includes(e.name)) queue.push(f);
          else if (e.isFile()) try { await (await fs.promises.open(path.join(dir, f), 'r')).close(); } catch (x) { if (unreadable(x)) found.push(f); }
        }
      } catch (e) { if (unreadable(e)) found.push(at); }
    }));
  }
  return found;
}

/** Archivos del trabajo donde han quedado marcas de un choque. */
async function marked(wt, from, to) {
  const line = '^(<<<<<<<|>>>>>>>) ';
  const touched = (await git(wt, 'diff', '--name-only', '-z', '-G', line, from, to)).split('\0').filter(Boolean);
  if (!touched.length) return [];
  const has = new Set((await git(wt, 'grep', '-lzE', line, to).catch(() => '')).split('\0').map((f) => f.slice(to.length + 1)));
  return touched.filter((f) => has.has(f));
}

/** Trae a la copia lo que haya cambiado en el proyecto. Devuelve los archivos que chocan, que quedan marcados para resolverlos. */
export async function bringBase(repo, run) {
  await snapshot(repo);
  await unlock(run.worktree);
  await commitAll(run.worktree, `A medias: ${run.title}`);
  const sha = await git(repo, 'rev-parse', run.base);
  try {
    await git(run.worktree, ...(await author(run.worktree)), ...QUIET, 'merge', '--no-ff', '--no-verify', '-m', 'Trae los cambios del proyecto', sha);
    return { sha, files: await marked(run.worktree, sha, 'HEAD') };
  } catch (e) {
    const files = (await git(run.worktree, 'diff', '--name-only', '--diff-filter=U', '-z')).split('\0').filter(Boolean);
    if (!files.length) { await git(run.worktree, 'merge', '--abort').catch(() => {}); throw e; }
    return { sha, files };
  }
}

export async function mergeRun(repo, run) {
  await snapshot(repo);
  const cur = await git(repo, 'branch', '--show-current');
  if (cur !== run.base) throw new Error(`El proyecto está en la rama «${cur}» y este trabajo salió de «${run.base}». Cambia de rama y vuelve a intentarlo.`);
  const mess = (await git(repo, 'status', '--porcelain', '--untracked-files=no')).split('\n').filter(Boolean).map((l) => l.trim().replace(/^\S+\s+/, ''));
  if (mess.length) throw trouble('guardar', `Has cambiado ${some(mess)} y git aún no lo tiene guardado. Guarda tus cambios y vuelve a integrar: así no se pierde nada.`);
  const half = await marked(run.worktree, run.base_sha, run.branch);
  if (half.length) throw trouble('choque', `Quedan marcas de un choque sin resolver en ${some(half)}.`);
  // Un archivo pesado tuyo solo se cambia si sigue como estaba al empezar, y antes se guarda el original.
  const h = apart.get(repo) && await readHeavy(run.worktree), moved = [];
  const safe = path.join(apart.get(repo) ?? await git(repo, 'rev-parse', '--absolute-git-dir'), 'antes', String(run.id ?? run.branch.replace(/\W/g, '-')));
  const back = () => { for (const [a, b] of moved.splice(0).reverse()) { fs.rmSync(a, { force: true }); move(b, a); } };
  try {
    {
      const tracked = new Set((await git(repo, 'ls-files', '-z')).split('\0'));
      const news = (await git(repo, 'diff', '--name-only', '-z', '--no-renames', '--diff-filter=A', run.base_sha, run.branch)).split('\0').filter((f) => f && !tracked.has(f) && stat(path.join(repo, f)));
      const mine = news.filter((f) => h?.files[f] && !same(stat(path.join(repo, f)), h.files[f].from));
      if (mine.length) throw new Error(`Has cambiado ${mine.map((f) => `«${f}»`).slice(0, 5).join(', ')} mientras las IAs trabajaban en ${mine.length === 1 ? 'él' : 'ellos'}.`);
      // Los que git no conocía: iguales, se cambian sin más; distintos, son tuyos y no se tocan.
      const shut = [], yours = [];
      for (const f of news) {
        if (h?.files[f]) continue;
        try { if (!fs.readFileSync(path.join(repo, f)).equals(fs.readFileSync(path.join(run.worktree, f)))) yours.push(f); } catch (e) { if (!unreadable(e)) throw e; shut.push(f); }
      }
      if (shut.length) throw trouble('permisos', `Windows no deja leer ni cambiar ${some(shut)} en tu carpeta, y este trabajo ${shut.length === 1 ? 'lo trae' : 'los trae'} también. Suele pasar con archivos que creó Codex por su cuenta.`);
      if (yours.length) throw trouble('tuyos', `En tu carpeta ya hay otra versión de ${some(yours)}, y git no la tenía guardada. Cámbiale el nombre o muévela, y vuelve a integrar.`);
      for (const f of news) { const a = path.join(repo, f), b = path.join(safe, f); move(a, b); moved.push([a, b, !!h?.files[f]]); }
    }
    await git(repo, ...(await author(repo)), 'merge', '--no-ff', '-m', `Integra: ${run.title}`, run.branch);
  } catch (e) {
    const clash = (await git(repo, 'diff', '--name-only', '--diff-filter=U').catch(() => '')).split('\n').filter(Boolean);
    await git(repo, 'merge', '--abort').catch(() => {});
    back();
    if (clash.length) throw trouble('choque', `Tu proyecto ha cambiado mientras tanto en los mismos sitios: ${some(clash)}. Hay que juntar las dos versiones.`);
    throw Object.assign(new Error(`No se ha podido integrar y el proyecto queda como estaba. ${e.message}`), { kind: e.kind });
  }
  const kept = moved.filter((m) => m[2]).length;
  return kept ? { count: kept, dir: safe } : null;
}

/** Qué clase de archivos han cambiado, para contarlo sin adornos. */
export async function tally(run) {
  const list = (await git(run.worktree, 'diff', '--name-only', '-z', run.base_sha, 'HEAD')).split('\0').filter(Boolean);
  const test = (f) => /(^|\/)(tests?|__tests__|spec|qa)\/|\.(test|spec)\.\w+$/i.test(f), code = (f) => /\.(m?[jt]sx?|cjs|py|rb|go|rs|java|kt|swift|c|h|cc|hpp|cpp|cs|php|sql|vue|svelte|astro|html?|s?css|less|sh|ps1|lua|dart|glsl|wgsl)$/i.test(f);
  const tests = list.filter((f) => test(f) && code(f)).length, real = list.filter((f) => !test(f) && code(f)).length;
  return { all: list.length, code: real, tests, rest: list.length - real - tests };
}
/** Para que una IA pueda mirar con git una carpeta cuyo historial está aparte. Solo sirve para leer. */
export const viewEnv = (dir) => ({ GIT_OPTIONAL_LOCKS: '0', ...(apart.get(dir) ? { GIT_DIR: apart.get(dir), GIT_WORK_TREE: dir } : {}) });

export async function removeWorktree(repo, run, { force = false } = {}) {
  const wt = run.worktree, drop = () => git(repo, 'worktree', 'remove', '--force', wt);
  if (wt) try { await drop(); } catch (e) {
    // En Windows, un programa con la carpeta abierta la deja a medio borrar, y git ya no la reconoce.
    try { fs.rmSync(wt, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* puede quedar la carpeta, vacía */ }
    if (fs.existsSync(path.join(wt, '.git'))) throw e;
    await (fs.existsSync(wt) ? git(repo, 'worktree', 'prune') : drop().catch(() => {}));
  }
  await git(repo, 'branch', force ? '-D' : '-d', run.branch);
}
