import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';

const exec = promisify(execFile);
// Carpetas sin git propio: su historial vive en la carpeta de datos de LinkAIs y en ellas no se crea nada.
const apart = new Map();
export const useApart = (dir, gitdir) => apart.set(dir, gitdir);
export const git = (cwd, ...args) => call(cwd, args);
async function call(cwd, args, input) {
  try {
    const at = apart.get(cwd);
    const job = exec('git', at ? ['--git-dir', at, '--work-tree', cwd, ...args] : args, { cwd, windowsHide: true, maxBuffer: 50e6 });
    if (input !== undefined) { job.child.stdin.on('error', () => {}); job.child.stdin.end(input); }
    const { stdout } = await job;
    return stdout.replace(/\s+$/, '');
  } catch (e) {
    if (e.code === 'ENOENT') throw new Error(fs.existsSync(cwd) ? 'No encuentro git en este ordenador.' : `La carpeta ya no existe: ${cwd}`);
    throw new Error(`git ${args.find((a) => !a.startsWith('-'))}: ${(e.stderr || e.stdout || e.message).trim()}`);
  }
}

export async function isRepoRoot(dir) {
  try { return path.relative(fs.realpathSync.native(await git(dir, 'rev-parse', '--show-toplevel')), fs.realpathSync.native(dir)) === ''; } catch { return false; }
}

const hasCommit = (dir) => git(dir, 'rev-parse', 'HEAD').then(() => true, () => false);

/** Deja la carpeta lista. Si tiene archivos pero no un repositorio con commits, usa `gitdir` y devuelve qué no se ha copiado. */
export async function prepareRepo(dir, gitdir) {
  fs.mkdirSync(dir, { recursive: true });
  const own = await isRepoRoot(dir);
  if (own ? !(await hasCommit(dir)) : fs.readdirSync(dir).length) return createApart(dir, gitdir);
  if (!own) {
    await git(dir, 'init', '-b', 'main');
    fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules/\n.env\n.env.*\n.venv/\n__pycache__/\ndist/\n');
    await git(dir, 'add', '.gitignore');
    await git(dir, 'commit', '-m', 'Inicio del proyecto');
  }
  return null;
}

const NEVER = 'node_modules/\n.venv/\nvenv/\n__pycache__/\n.env\n.env.*\n*.pem\n*.key\n';
const TEXT = /\.(m?[jt]sx?|cjs|json|py|ipynb|rb|go|rs|java|kt|swift|c|h|cc|hpp|cpp|cs|php|sql|vue|svelte|astro|html?|s?css|less|md|txt|csv|toml|ya?ml|xml|ini|cfg|sh|ps1|bat|cmd|lua|dart|r|tex|gradle|glsl|wgsl)$/i;
const TEXT_MAX = 2e6;
const BUDGET = 400e6;

async function createApart(dir, gitdir) {
  // Un intento anterior a medias no debe dejar restos.
  fs.rmSync(gitdir, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(gitdir), { recursive: true });
  try {
    await git(path.dirname(gitdir), 'init', '--bare', '-b', 'main', gitdir);
    for (const [k, v] of Object.entries({ 'core.bare': 'false', 'core.autocrlf': 'false', 'core.longpaths': 'true', 'core.compression': '1', 'commit.gpgsign': 'false', 'user.name': 'LinkAIs', 'user.email': 'linkais@localhost' })) await git(gitdir, 'config', k, v);
    fs.writeFileSync(path.join(gitdir, 'info', 'exclude'), NEVER);
    useApart(dir, gitdir);
    await snapshot(dir);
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
export async function snapshot(dir) {
  const gitdir = apart.get(dir);
  if (!gitdir) return;
  const file = path.join(gitdir, 'linkais.json');
  const first = !fs.existsSync(file);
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
  if (take.length) await call(dir, ['--literal-pathspecs', 'add', '--ignore-errors', '--pathspec-from-file=-', '--pathspec-file-nul'], take.map((x) => x.f).join('\0')).catch(tolerate);
  if (first || (await git(dir, 'diff', '--cached', '--name-only'))) await git(dir, 'commit', '--allow-empty', '--no-verify', '-q', '-m', first ? 'Estado inicial' : 'Cambios tuyos');
  const dirs = {};
  for (const x of rest) { const d = path.posix.dirname(x.f.replace(/\/$/, '')).split('/').slice(0, 3).join('/'); dirs[d] = (dirs[d] ?? 0) + 1; }
  fs.writeFileSync(file, JSON.stringify({ max, left: { count: rest.length, bytes: rest.reduce((a, x) => a + x.size, 0), dirs: Object.entries(dirs).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([d]) => d) } }));
}

export async function addWorktree(repo, dir, branch) {
  await snapshot(repo);
  const base = await git(repo, 'branch', '--show-current');
  if (!base) throw new Error('El proyecto no está en ninguna rama (detached HEAD).');
  const sha = await git(repo, 'rev-parse', 'HEAD');
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  await git(repo, 'worktree', 'add', '-b', branch, dir, sha);
  return { base, sha };
}

export async function commitAll(wt, message) {
  await git(wt, 'add', '-A');
  if (!(await git(wt, 'status', '--porcelain'))) return null;
  await git(wt, 'commit', '-m', message);
  return git(wt, 'rev-parse', 'HEAD');
}

// Solo se usa en copias creadas por la plataforma: descarta lo que dejó a medias un intento interrumpido.
export async function resetWorktree(wt) {
  await git(wt, 'reset', '--hard');
  await git(wt, 'clean', '-fd');
}

export async function mergeRun(repo, run) {
  await snapshot(repo);
  const cur = await git(repo, 'branch', '--show-current');
  if (cur !== run.base) throw new Error(`El proyecto está en la rama «${cur}» y este trabajo salió de «${run.base}». Cambia de rama y vuelve a intentarlo.`);
  if (await git(repo, 'status', '--porcelain', '--untracked-files=no')) throw new Error('Tienes cambios sin guardar en el proyecto. Haz commit o guárdalos antes de integrar.');
  try {
    await git(repo, 'merge', '--no-ff', '-m', `Integra: ${run.title}`, run.branch);
  } catch (e) {
    await git(repo, 'merge', '--abort').catch(() => {});
    throw new Error(`No se ha podido integrar y el proyecto queda como estaba. ${e.message}`);
  }
}

export async function removeWorktree(repo, run, { force = false } = {}) {
  if (run.worktree && fs.existsSync(run.worktree)) await git(repo, 'worktree', 'remove', '--force', run.worktree);
  await git(repo, 'branch', force ? '-D' : '-d', run.branch);
}
